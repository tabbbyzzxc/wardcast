// A bot account that whitelisted players add as a friend. It asks Dota to spectate their match,
// which gives the game server's ID, and the Web API then lists the players.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import SteamUser from 'steam-user';
import { decode, fixed64Field, uintField } from '../bot/protobuf.js';
import { lineupOf, matchIdOf, parseWhitelist, toAccountId } from './lineup.js';
import { isCurrent, nextToAsk } from './turns.js';

const DOTA = 570;
const GC = { welcome: 4004, hello: 4006, connectionStatus: 4009, spectate: 7073, spectateResponse: 7074 };
const IN_LOGON_QUEUE = 3;
const HELLO_MS = 5000;
const ASK_MS = 15_000;
const LINEUP_TTL = 90 * 60_000;
const tokenFile = fileURLToPath(new URL('../data/bot-token', import.meta.url));

/** `gameOf(accountId)` says what that player's own game reports. Returns null if the bot is not set up. */
export function startBot({ whitelist: list, apiKey, gameOf }) {
  const whitelist = parseWhitelist(list);
  if (whitelist.size === 0 || !apiKey) return null;
  let refreshToken;
  try {
    refreshToken = readFileSync(tokenFile, 'utf8').trim();
  } catch {
    console.log('Bot is off: run "npm run bot:login" first.');
    return null;
  }

  const client = new SteamUser();
  const lineups = new Map(); // steamId -> { serverId, matchId, lineup, at }
  const askedAt = new Map(); // steamId -> time
  let ready = false;
  let queued = false;
  let pending = null; // the friend whose spectate answer we are waiting for

  const sendGc = (type, ...fields) => client.sendToGC(DOTA, type, {}, Buffer.concat(fields));

  function accept(steamId, relationship) {
    if (relationship !== SteamUser.EFriendRelationship.RequestRecipient) return;
    const id = steamId.toString();
    if (!whitelist.has(id)) return console.log(`Bot ignored a friend request from ${id} (not whitelisted).`);
    client.addFriend(steamId, (error) => console.log(error ? `Bot could not add ${id}: ${error.message}` : `Bot added ${id}.`));
  }

  async function readLineup(steamId, serverId) {
    const url = `https://api.steampowered.com/IDOTA2MatchStats_570/GetRealtimeStats/v1/?key=${apiKey}&server_steam_id=${serverId}`;
    const res = await fetch(url);
    if (!res.ok) return; // Valve often answers 400 for a while; the next tick asks again
    const stats = await res.json();
    const lineup = lineupOf(stats, toAccountId(steamId));
    if (lineup) lineups.set(steamId, { serverId, matchId: matchIdOf(stats), lineup, at: Date.now() });
  }

  client.on('friendRelationship', accept);
  client.on('friendsList', () => {
    for (const [id, relationship] of Object.entries(client.myFriends)) accept(id, relationship);
  });
  client.on('loggedOn', () => {
    console.log(`Bot logged in as ${client.steamID}.`);
    client.setPersona(SteamUser.EPersonaState.Online);
    client.requestFreeLicense([DOTA], (error) => {
      if (error) console.warn(`Bot licence request: ${error.message}`);
      client.gamesPlayed([DOTA]);
    });
  });
  client.on('disconnected', () => {
    ready = false;
  });
  client.on('playingState', (blocked) => {
    if (blocked) console.log('The bot account is in a game somewhere else. Close it there.');
  });
  client.on('error', (error) => console.error(`Bot stopped: ${error.message}. Try "npm run bot:login".`));

  client.on('receivedFromGC', (appId, type, payload) => {
    if (appId !== DOTA) return;
    if (type === GC.welcome || type === GC.connectionStatus) {
      const status = type === GC.welcome ? 0 : Number(decode(payload)[1] ?? 0n);
      if (status === 0 && !ready) console.log('Bot is ready.');
      if (status === IN_LOGON_QUEUE && !queued) console.log('Bot is in the Dota logon queue.');
      ready = status === 0;
      queued = status === IN_LOGON_QUEUE;
    }
    if (type !== GC.spectateResponse || !pending) return;

    const answer = decode(payload);
    const steamId = pending;
    pending = null;
    if (Number(answer[5] ?? 0n) !== 0 || !answer[4]) return lineups.delete(steamId); // not in a watchable match
    const serverId = String(answer[4]);
    if (lineups.get(steamId)?.serverId === serverId) return;
    lineups.delete(steamId); // a new match: drop the old enemies straight away
    readLineup(steamId, serverId).catch((error) => console.error(`Bot: ${error.message}`));
  });

  let tick = 0;
  setInterval(() => {
    if (ready || !client.steamID) return;
    if (queued && ++tick % 6 !== 0) return; // ask every 30 s while queued
    sendGc(GC.hello, uintField(7, 1)); // engine = Source 2
  }, HELLO_MS).unref();

  // One whitelisted friend per tick, so each answer can be matched to its request.
  setInterval(() => {
    if (!ready) return;
    const friends = [...whitelist].filter((id) => client.myFriends[id] === SteamUser.EFriendRelationship.Friend);
    const now = Date.now();
    pending = nextToAsk(
      friends.map((id) => ({
        id,
        game: gameOf(toAccountId(id)),
        inDota: String(client.users[id]?.gameid) === String(DOTA),
        lineup: lineups.get(id) ?? null,
        askedAt: askedAt.get(id) ?? 0,
      })),
      now,
    );
    if (!pending) return;
    askedAt.set(pending, now);
    sendGc(GC.spectate, fixed64Field(1, pending), uintField(2, 0)); // live = false
  }, ASK_MS).unref();

  client.logOn({ refreshToken });

  return {
    /** Whether this player is looked up. True if the player is not known yet. */
    watches: (accountId) => !accountId || [...whitelist].some((id) => String(toAccountId(id)) === String(accountId)),

    /** The lineup of this player, or else the newest one of any whitelisted player. */
    lineup(accountId) {
      const fresh = [...lineups].filter(
        ([id, l]) => Date.now() - l.at < LINEUP_TTL && isCurrent(l, gameOf(toAccountId(id))),
      );
      const [, found] =
        fresh.find(([id]) => String(toAccountId(id)) === String(accountId)) ??
        (accountId ? [] : (fresh.sort((a, b) => b[1].at - a[1].at)[0] ?? []));
      return found ? found.lineup : null;
    },
  };
}
