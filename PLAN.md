# Dota Ward Tracker: build plan

This plan is for the model that implements the next features. Read `FEATURES.md` for the product and this file for the work. Build one module at a time, in the order below.

## What exists

| Part | Files | Notes |
|---|---|---|
| Game State Integration | `server/index.js`, `server/games.js` | Own data only: clock, match ID, side, hero, account ID. One state per user |
| Users (M7) | `server/users.js`, `scripts/add-user.mjs`, `src/lib/api.ts` | `npm run user:add` saves a key per user in `data/users.json`. The GSI config and the browser both use it. Without that file the app has one local user and needs no key |
| Friend bot | `server/bot.js`, `server/turns.js`, `server/lineup.js`, `bot/login.js` | `GET /api/lineup` gives the enemies' side, the five enemies (account ID, hero, name) and your team's heroes, about 3 minutes into a match. Valve gives no roles, so the server adds guessed positions. Not yet run in a match inside the app |
| Data layer (M0) | `server/opendota.js` | The only place that calls OpenDota. Queue, retries, parsed matches cached in `data/matches/`. Lane ward calls pass `urgent` |
| Positions (M1) | `server/positions.js` | Exact for a finished match, a guess with confidence for a live lineup. Right for 8 of 10 players in the one match tried; the miss was a swapped 4 and 5 |
| Wards (M3 step 1, M4) | `server/wards.js`, `server/gameWards.js`, `server/playerWards.js`, `src/lib/wardHabits.ts` | `GET /api/wards` gives a player's wards per game, for the whole game. It answers at once and fills in while matches load. The browser groups them into spots, so the time slider needs no requests. Up to 20 games per player (the first 10 go first) from their last 200, at most 120 days old. The lane opponent only matters before 10:00. Also counts who places the team's first mid observer |
| Ward map (M6) | `src/Wards.tsx`, `src/TimeRange.tsx`, `src/lib/period.ts`, `src/WardMap.tsx`, `scripts/make-map.mjs` | The background is drawn from saved replay positions, so no outside image is used |
| Winrates (M2) | `server/winrates.js`, `src/Winrates.tsx` | `GET /api/winrates`. The last 10 games come from the match list that is loaded anyway, so only the hero record costs a request (`/players/{id}/wl?hero_id=`, all time), and the last 10 games on the hero a second one if they are not among the last 200. Shown as plain text for now: the user wants the logic first and the design later. Like the rest of the match list, OpenDota leaves out modes such as Turbo |
| Pos 4 check | `src/lib/pos4.ts`, `src/lib/opendota.ts` | Position is guessed from last hits at minute 10 and `lane_role` |
| Lane wards from replays (M3 step 2) | `parser/LaneWards.java`, `server/laneReplays.js`, `server/laneMatch.js` | For unparsed matches of the last 13 days, when a mid or support has fewer than 10 parsed games. Reads up to 10:00 only, one replay at a time and at low priority. Saved in `data/lane-wards/` in the shape of a parsed match, so the same code reads both. Not used for the carry or for periods after the lane |
| Replay positions | `parser/Positions.java`, `server/replays.js` | One match at a time. Saves `second,slot,steamId,hero,x,y` to `data/positions/` |
| UI | `src/App.tsx`, `src/Pos4Check.tsx` | React, TanStack Query, shadcn button |

Commands: `npm run dev`, `npm test`, `npm run build`, `npm run setup:parser`. The `wardtracker-no-bot` entry in `.claude/launch.json` runs the built app without logging the bot in.

## Rules

- Show nothing about enemies until all ten heroes are picked.
- Look up only whitelisted players with the bot.
- Always show the sample size ("3 of 6 games").
- Keep Radiant and Dire separate. Never average them.
- Fetch and parse each match once, then use the cache.
- Never print or commit `.env` or `data/bot-token`. Do not log the bot in without the user's go-ahead.
- Put calculations in pure functions with tests in `tests/`. Keep fetching outside them.
- Do not add a database until files stop being enough.

## Shared contracts

Agree these first, so modules can be built separately. Map coordinates run from about 64 to 192, centre 128,128. Time is game seconds, 0 at the horn.

```ts
type Side = 'radiant' | 'dire';
type Position = 1 | 2 | 3 | 4 | 5;

type Ward = {
  matchId: number;
  accountId: number;
  side: Side;
  heroId: number;
  position: Position | null;
  kind: 'observer' | 'sentry';
  x: number;
  y: number;
  z: number | null;          // height, only from replays
  placedAt: number;
  removedAt: number | null;
  dewarded: boolean | null;  // null when unknown
};

type Matchup = {
  heroId: number;
  attack: 'melee' | 'ranged'; // OpenDota /heroes, attack_type
};
```

## Modules

### M0. Data layer (do first)

- **Goal:** one place on the server that fetches and caches OpenDota data.
- **Why:** five enemies with 10 games each is about 60 requests, which is the whole free limit for one minute.
- **Work:** `server/opendota.js` with a request queue, retry on 429 and a disk cache of matches under `data/matches/`. Move the browser's OpenDota calls behind server endpoints.
- **Done when:** a second lookup of the same player makes no request for matches already cached.

### M1. Position detection

- **Goal:** tell which enemy is mid and which are supports.
- **Input:** each enemy's recent matches and the hero they picked now.
- **Work:** `server/positions.js`. Generalise `isPos4` to all five positions. For the current match, combine how often the player plays each position with how often the hero is played there, and give each position to exactly one player.
- **Output:** `{ accountId, position, confidence }` for the five enemies.
- **UI:** let the user correct a wrong guess. Everything below depends on it.
- **Done when:** tests cover a clear lineup and one where two players usually play the same position.

### M2. Winrates

- **Goal:** for each enemy, winrate over the last 10 games and winrate on the picked hero.
- **Input:** `/players/{id}/matches?limit=10`, `/players/{id}/wl?hero_id={hero}`.
- **Work:** `server/winrates.js` and a player card in the UI. Show games won out of games played, not only a percentage.
- **Hidden profiles:** say "match data hidden", never 0%.
- **Depends on:** M0. Can be built alongside M1.

### M3. Ward extraction

- **Goal:** a list of `Ward` for a match.
- **Step 1, OpenDota:** `obs_log`, `sen_log`, `obs_left_log`, `sen_left_log` of parsed matches. No download. Check on one real match that the coordinates match the replay parser's.
- **Step 2, replays (done):** the entities are `CDOTA_NPC_Observer_Ward` and `CDOTA_NPC_Observer_Ward_TrueSight`. The owner is `m_nPlayerOwnerID / 2`, the time is `m_flCreateTime` minus the game start time.
- **Checked:** 12 parsed matches read from replays agree with OpenDota on lane, position and lane opponent for all 120 players, and on the number of lane wards (231). In one match all 19 wards were also compared one by one: same places, times within a second.
- **Limit:** the match list does not say who was the 4 and who the 5 in an unparsed match, so some replays are read for nothing. After 4 without a fitting game it stops.
- **Depends on:** M0.

### M4. Lane ward habits, 0 to 10 minutes

The most important module.

- **Goal:** where this player wards in the lane, given their position and who they lane against.
- **Who:** both supports and the mid. The carry is shown from 10:00 only: in 204 cached games carries placed observers in 12 before 10:00 and in 22 after.
- **Filters, from strict to loose:** same side and position and same enemy hero, then same enemy attack type, then same side and position only. Use the strictest filter that has at least 3 games, and say which one was used.
- **After the lane (user's rule, 2026-12-21):** a support is the same person as a 4 and as a 5, so wards from 10:00 on use games in both positions. Lane wards keep them apart. Checked on 37 cached games of 2 players: the share of a game's observers with one nearby in 3 other games was 48% for the same position, 16% for the other one and 9% for strangers in the lane, and 35%, 30% and 21% after 10:00.
- **Lane opponent:** the enemy with the same lane in that match. For mid, the enemy mid.
- **Work:** `server/wardHabits.js`. Keep wards placed before 10:00, cluster spots that are a few units apart, and return each cluster with its games count, median time and kind.
- **Output:** `{ spots: [{ x, y, kind, games, of, medianTime }], filter }`
- **Done when:** tests show the fallback between filters and that two nearby wards form one spot.

### M5. Mid high ground rule

- **The idea, from the user:** against a melee mid, the observer should not reveal the enemy's high ground, so that the enemy cannot re-aggro creeps. Against ranged the spots differ.
- **Before coding:** confirm with the user what exactly must not be visible, and why, with one example spot of each kind.
- **Suggested approach:** do not simulate vision. Keep a small hand-made list of known mid ward spots per side, each marked "shows enemy high ground: yes or no". Match the clusters from M4 to it.
- **Check against data:** compare mid spots used against melee and against ranged opponents. If they do not differ, tell the user.
- **Depends on:** M4.

### M6. Ward map in the app

- **Goal:** a minimap with the likely spots, readable at a glance on a second monitor.
- **Work:** `src/WardMap.tsx`. Observers and sentries look different. Size or opacity shows how often. Follow the game clock from `/state`. Toggle per enemy.
- **Needs:** a minimap image the project may use. Ask the user where it comes from.
- **Depends on:** M4.

### M7. Several users at once

- **Goal:** friends can use the app at the same time, each seeing their own match.
- **Built:** a key and a game state per user. A user only gets the lineup of the account ID they were added with, whatever their game data claims.
- **Who the bot asks:** `server/turns.js` picks one friend every 15 s. Friends whose GSI says they are not in a match are skipped, and so are those whose lineup is known, until the match ID changes. Without GSI, a friend shown in Dota is asked until the lineup is found, then every 2 minutes. Anyone else is asked every 5 minutes, since they may be invisible.
- **Not verified:** the bot has not run with this yet. Check in a real match that `GetRealtimeStats` gives the match ID (`match.matchid`), otherwise the bot falls back to asking every 2 minutes, and that Steam reports a friend's `gameid`.
- **Unknown:** how often Valve allows spectate requests. The rate was not raised. Steam's friend list limit also caps users per bot (about 250 for a new account, to be confirmed).
- **Still needed for friends on other computers:** an HTTPS address that reaches this server, set as `PUBLIC_URL` in `.env`.

## Later

In rough order. Do not start these without the user's go-ahead.

1. Ward efficiency (see `FEATURES.md`). Needs deaths, smokes and visibility from replays.
2. Pos 1 farm route heatmap. The positions are already saved.
3. Screenshot of the Tab scoreboard as a fallback without the bot.
4. Going public: Steam sign-in, limits on replay downloads, a queue that survives a restart, HTTPS.
5. Stats app direction with pro matches (not decided).

## Order

Lane ward habits come first and must show as fast as possible. They matter more than everything else.

Steps 1 to 7 and M7 are done. Next is step 8, which needs the user's answer to the first open question.

1. M0, the data layer.
2. M1, only as far as finding the enemy mid and both supports, with manual correction.
3. M3 step 1, wards from OpenDota logs.
4. M4, lane ward habits.
5. M6, the map.
6. M3 step 2, replays in the background for unparsed matches. Update the map as each one finishes.
7. M2, winrates.
8. M5, the high ground rule.

M6 comes before M5 so there is something to look at while the high ground rule is being defined.

### Replay speed

Measured on one 38.9 minute match (45 MB compressed, about 90 Mbit/s, 12 logical CPUs): download 4.1 s, unpack 0.6 s, parse 4.1 to 4.5 s. For lane wards the parser reads the download as it arrives and stops at 10:00: 1.4 to 1.9 s and 11 to 13 MB of 36 to 65 MB, in 12 matches. In the app each replay took 2 to 3 s, since the match is also asked from OpenDota first. OpenDota's limit of 60 calls a minute slows it down more when many matches are not cached yet.

## Open questions for the user

1. The high ground rule: what must the observer not show, and against which heroes?
2. Ward habits: only the current enemy's games, or also what strong players do in the same matchup?
3. Is the minimap drawn from replay positions good enough, or should it be a real image?
4. Ward habits use up to 20 games from the last 200 matches and 120 days. Is that the right range?
