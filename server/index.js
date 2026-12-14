import express from 'express';
import { fileURLToPath } from 'node:url';
import { startBot } from './bot.js';
import { midTime } from './mid.js';
import { openDota } from './opendota.js';
import { createPlayerWards } from './playerWards.js';
import { guessPositions } from './positions.js';
import * as replays from './replays.js';

const PORT = 3000;
const TOKEN = 'dotawardtracker-local'; // must match the token in the GSI .cfg
const dist = fileURLToPath(new URL('../dist', import.meta.url));

const bot = startBot({ whitelist: process.env.BOT_WHITELIST, apiKey: process.env.STEAM_API_KEY });

let state = null;

function readGsi(data) {
  const { map = {}, player = {}, hero = {} } = data;
  return {
    steamId: player.steamid ?? null,
    accountId: player.accountid ?? null,
    matchId: map.matchid ?? null,
    gameState: map.game_state ?? null,
    clockTime: map.clock_time ?? null,
    team: player.team_name ?? null,
    hero: hero.name?.replace('npc_dota_hero_', '') ?? null,
    receivedAt: Date.now(),
  };
}

const app = express();

app.post('/gsi', express.json({ limit: '1mb', type: () => true }), (req, res) => {
  if (req.body?.auth?.token !== TOKEN) return res.sendStatus(401);
  state = readGsi(req.body);
  res.sendStatus(200);
});

app.get('/state', (req, res) => {
  res.set('Cache-Control', 'no-store').json(state);
});

// Only whitelisted players are ever looked up by the bot, so there is nothing here for anyone else.
app.get('/api/lineup', async (req, res) => {
  const lineup = bot?.lineup(state?.accountId) ?? null;
  res.set('Cache-Control', 'no-store').json({ enabled: bot !== null, lineup: lineup && (await withPositions(lineup)) });
});

const guesses = new WeakMap(); // the client asks every few seconds, so each lineup is guessed once

function withPositions(lineup) {
  if (!guesses.has(lineup)) {
    guesses.set(
      lineup,
      guess(lineup).catch((error) => {
        console.error('positions:', error.message);
        guesses.delete(lineup);
        return lineup;
      }),
    );
  }
  return guesses.get(lineup);
}

async function guess({ side, enemies, allies }) {
  const [heroes, laneRoles, ...lists] = await Promise.all([
    openDota.heroes(),
    openDota.laneRoles(),
    ...enemies.map(({ accountId }) =>
      accountId ? openDota.playerMatches(accountId, { urgent: true }).catch(() => []) : [],
    ),
  ]);
  const assign = (team) => guessPositions(team, { heroes, laneRoles });
  const enemyGuess = assign(enemies.map((p, i) => ({ heroId: p.heroId, matches: lists[i] })));
  const allyGuess = assign(allies);
  return {
    side,
    enemies: enemies.map((p, i) => ({ ...p, ...enemyGuess[i] })),
    allies: allies.map((p, i) => ({ ...p, ...allyGuess[i] })),
  };
}

async function replayResult(matchId, accountId, job) {
  if (job.status !== 'ready') return job;
  const windows = midTime(await replays.positions(matchId), accountId);
  return windows ? { status: 'ready', windows } : { status: 'failed', error: 'Player not found in the replay.' };
}

const isId = (value) => /^[1-9]\d{0,11}$/.test(String(value));

// Valve does not want bans based on match history, so enemies stay hidden during the draft.
const DRAFT = ['WAIT_FOR_PLAYERS_TO_LOAD', 'CUSTOM_GAME_SETUP', 'PLAYER_DRAFT', 'HERO_SELECTION'];
const drafting = () =>
  state !== null &&
  Date.now() - state.receivedAt < 60_000 &&
  DRAFT.some((name) => state.gameState === `DOTA_GAMERULES_STATE_${name}`);

const playerWards = createPlayerWards(openDota);

app.get('/api/wards', (req, res) => {
  const { accountId, side, position, opponent } = req.query;
  const valid =
    isId(accountId) && ['radiant', 'dire'].includes(side) && /^[1-5]$/.test(position) && (!opponent || isId(opponent));
  if (!valid) return res.sendStatus(400);
  if (drafting()) return res.status(409).json({ error: 'Hidden until all heroes are picked.' });
  const query = { side, position: Number(position), opponent: opponent ? Number(opponent) : null };
  res.set('Cache-Control', 'no-store').json(playerWards(Number(accountId), query));
});

app.get('/api/heroes', async (req, res) => res.json(await openDota.heroes()));

app.get('/api/players/:accountId/matches', async (req, res) => {
  if (!isId(req.params.accountId)) return res.sendStatus(400);
  res.json(await openDota.playerMatches(req.params.accountId));
});

app.get('/api/matches/:matchId', async (req, res) => {
  if (!isId(req.params.matchId)) return res.sendStatus(400);
  res.json(await openDota.match(req.params.matchId));
});

// The JSON body makes browsers preflight this, so other websites cannot start downloads.
app.post('/api/replays', express.json(), async (req, res) => {
  const { matchId, accountId } = req.body ?? {};
  if (!isId(matchId) || !isId(accountId)) return res.sendStatus(400);
  res.json(await replayResult(String(matchId), String(accountId), replays.request(String(matchId))));
});

app.get('/api/replays/:matchId', async (req, res) => {
  const { matchId } = req.params;
  const { accountId } = req.query;
  if (!isId(matchId) || !isId(accountId)) return res.sendStatus(400);
  res.json(await replayResult(matchId, accountId, replays.status(matchId)));
});

app.post('/api/parse-requests', express.json(), async (req, res) => {
  const { matchId } = req.body ?? {};
  if (!isId(matchId)) return res.sendStatus(400);
  await openDota.requestParse(matchId);
  res.sendStatus(202);
});

app.use(express.static(dist));

app.use((error, req, res, next) => {
  if (!error.userMessage) console.error(error);
  res.status(error.status ?? 500).json({ error: error.userMessage ?? 'Something went wrong on the server.' });
});

app.listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}`));
