// Experiment: can a bot friend get the ten account IDs of your current match?
// Log in with a SEPARATE Steam account. Only whitelisted players are accepted as friends.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import qrcode from 'qrcode-terminal';
import { EAuthTokenPlatformType, LoginSession } from 'steam-session';
import SteamUser from 'steam-user';
import { decode, fixed64Field, uintField } from './protobuf.js';

const DOTA = 570;
const STEAM_ID_BASE = 76561197960265728n;
// Hello and Welcome ids and the engine field are not verified against a source. If no Welcome arrives, check these first.
const GC = { welcome: 4004, hello: 4006, spectate: 7073, spectateResponse: 7074 };
const RESULTS = [
  'SUCCESS', 'GENERIC', 'NO_PLUS', 'NOT_FRIENDS', 'LOBBY_NOT_FOUND', 'SPECTATOR_IN_A_LOBBY', 'LOBBY_IS_LAN',
  'WRONG_LOBBY_TYPE', 'WRONG_LOBBY_STATE', 'PLAYER_NOT_PLAYER', 'TOO_MANY_SPECTATORS', 'SPECTATOR_SWITCHED_TEAMS',
  'FRIENDS_ON_BOTH_SIDES', 'SPECTATOR_IN_THIS_LOBBY', 'LOBBY_IS_LEAGUE',
];

const tokenFile = fileURLToPath(new URL('../data/bot-token', import.meta.url));
const apiKey = process.env.STEAM_API_KEY;
const whitelist = new Set(
  (process.env.BOT_WHITELIST ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)
    .map((id) => String(BigInt(id) > STEAM_ID_BASE ? BigInt(id) : STEAM_ID_BASE + BigInt(id))),
);

if (whitelist.size === 0) throw new Error('Set BOT_WHITELIST in .env to your Friend ID (comma separated for more).');
if (!apiKey) console.warn('No STEAM_API_KEY: the server ID will be found, but not the player list.');

async function refreshToken() {
  const saved = await readFile(tokenFile, 'utf8').catch(() => null);
  if (saved) return saved.trim();

  const session = new LoginSession(EAuthTokenPlatformType.SteamClient);
  const done = new Promise((resolve, reject) => {
    session.on('authenticated', () => resolve(session.refreshToken));
    session.on('timeout', () => reject(new Error('QR code expired. Run the script again.')));
    session.on('error', reject);
  });
  const { qrChallengeUrl } = await session.startWithQR();
  console.log('Scan with the Steam mobile app, signed in to the BOT account:');
  qrcode.generate(qrChallengeUrl, { small: true });
  const token = await done;
  await mkdir(new URL('../data/', import.meta.url), { recursive: true });
  await writeFile(tokenFile, token); // this grants access to the bot account: do not share the file
  return token;
}

const client = new SteamUser();
const sendGc = (type, ...fields) => client.sendToGC(DOTA, type, {}, Buffer.concat(fields));
let ready = false;
let pending = null; // the friend whose spectate answer we are waiting for

function accept(steamId, relationship) {
  if (relationship !== SteamUser.EFriendRelationship.RequestRecipient) return;
  const id = steamId.toString();
  if (!whitelist.has(id)) return console.log(`Ignored a friend request from ${id} (not whitelisted).`);
  client.addFriend(steamId, (error) => console.log(error ? `Could not add ${id}: ${error.message}` : `Added ${id}.`));
}

client.on('friendRelationship', accept);
client.on('friendsList', () => {
  for (const [id, relationship] of Object.entries(client.myFriends)) accept(id, relationship);
});
client.on('error', (error) => {
  console.error(`Steam: ${error.message}`);
  process.exit(1);
});
client.on('loggedOn', () => {
  console.log(`Logged in. Bot Steam ID: ${client.steamID}. Add this account as a friend.`);
  client.setPersona(SteamUser.EPersonaState.Online);
  client.requestFreeLicense([DOTA], (error) => {
    if (error) console.warn(`Free licence request: ${error.message}`);
    client.gamesPlayed([DOTA]);
    const hello = setInterval(() => {
      if (ready) return clearInterval(hello);
      console.log('Waiting for the Dota Game Coordinator…');
      sendGc(GC.hello, uintField(7, 1)); // engine = Source 2
    }, 5000);
  });
});

async function printPlayers(serverId) {
  const url = `https://api.steampowered.com/IDOTA2MatchStats_570/GetRealtimeStats/v1/?key=${apiKey}&server_steam_id=${serverId}`;
  const res = await fetch(url);
  if (!res.ok) return console.log(`GetRealtimeStats failed (${res.status}).`);
  const stats = await res.json();
  const players = (stats.teams ?? []).flatMap((team) => team.players ?? []);
  if (players.length === 0) return console.log('GetRealtimeStats returned no players yet:', JSON.stringify(stats).slice(0, 500));
  console.table(players.map((p) => ({ team: p.team, accountid: p.accountid, heroid: p.heroid, name: p.name })));
}

client.on('receivedFromGC', (appId, type, payload) => {
  if (appId !== DOTA) return;
  if (type === GC.welcome && !ready) {
    ready = true;
    console.log('Game Coordinator ready. Start a match.');
  }
  if (type !== GC.spectateResponse) return;

  const answer = decode(payload);
  const result = RESULTS[Number(answer[5] ?? 0n)] ?? String(answer[5]);
  console.log(`Spectate ${pending}: ${result}, server ${answer[4] ?? 'none'}`);
  if (answer[4] && apiKey) printPlayers(answer[4]).catch((error) => console.error(error.message));
});

// One whitelisted friend per tick, so each answer can be matched to its request.
let turn = 0;
setInterval(() => {
  if (!ready) return;
  const friends = [...whitelist].filter((id) => client.myFriends[id] === SteamUser.EFriendRelationship.Friend);
  if (friends.length === 0) return console.log('No whitelisted friend yet.');
  pending = friends[turn++ % friends.length];

  client.requestRichPresence(DOTA, [pending], (error, response) => {
    if (error) return console.log(`Rich presence: ${error.message}`);
    console.log('Rich presence:', response.users[pending]?.richPresence ?? 'none');
  });
  sendGc(GC.spectate, fixed64Field(1, pending), uintField(2, 0)); // live = false
}, 15000);

client.logOn({ refreshToken: await refreshToken() });
