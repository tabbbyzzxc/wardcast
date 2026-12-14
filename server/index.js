import express from 'express';
import { fileURLToPath } from 'node:url';
import { startBot } from './bot.js';
import { midTime } from './mid.js';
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
app.get('/api/lineup', (req, res) => {
  res.set('Cache-Control', 'no-store').json({ enabled: bot !== null, enemies: bot?.lineup(state?.accountId) ?? null });
});

async function replayResult(matchId, accountId, job) {
  if (job.status !== 'ready') return job;
  const windows = midTime(await replays.positions(matchId), accountId);
  return windows ? { status: 'ready', windows } : { status: 'failed', error: 'Player not found in the replay.' };
}

const isId = (value) => /^[1-9]\d{0,11}$/.test(String(value));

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

app.use(express.static(dist));

app.listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}`));
