# Dota Ward Tracker: features

A web app that shows, during a live game, what the enemy players tend to do.

## Built

- **Game State Integration:** live game clock, match ID, your side and hero (your own data only).
- **Several users:** each player has a personal link and GSI config, and sees only their own match.
- **Likely wards:** a map with the usual observer and sentry spots of the enemy mid, both supports and, from 10:00, the carry, for their side, position and lane opponent. It follows the game clock, or you choose the minutes with buttons and a slider. After 10:00 a support's games as a 4 and as a 5 count together. Shows who places the first mid observer, since a support sometimes does it for the mid. Positions are guessed and can be corrected. Works with the friend bot or with pasted Friend IDs.
- **Pos 4 check:** paste a Friend ID, see mid involvement at minutes 4 and 6 over up to 10 recent pos 4 games.
- **Winrates:** for each enemy, wins in the last 10 games, in the last 10 on the picked hero and in all games on it. Hidden profiles say so.
- **Wards from replays:** when a mid or support has fewer than 10 parsed games, recent unparsed matches are read from their replays up to 10:00. The map fills in as each one finishes. Needs `npm run setup:parser` once, and again after an update of the parser.
- **Replay check:** real time spent in mid, from replay positions. Positions for all 10 heroes, every second, are saved.
- **Parse more matches:** asks OpenDota to parse recent unparsed games.

## Planned

| Feature | What you see | Data | Recommendation |
|---|---|---|---|
| Player cards | More stats on their heroes, next to the winrates | OpenDota | **v1.** Easy |
| Pos 4 movement | Minute 4 and 6 rune visits to mid | Replays | **v1.** Extend what exists |
| Pos 1 farm route | Heatmap of where the carry is, by time range | Replays | **v2.** The data is already saved by the parser |
| Friend ID drag and drop from `server_log.txt` | IDs filled in automatically | Log file | **Later.** Only if a real match shows the file has them |

## Recommendations

- **Split everything by side.** Radiant and Dire habits differ, so never mix them.
- **Always show the sample size** ("3 of 6 games"), so a thin sample is not mistaken for a habit.
- **Filter by hero** when the enemy's pick has enough games, otherwise use all games in that position.
- **Show nothing about enemies before the draft ends.** Valve wants to prevent bans based on match history.
- **Parse each match once** and keep only positions. Replays are about 57 MB for ranked games and expire after about two weeks.
- **Design:** dark theme, the minimap in the centre, player cards around it, readable at a glance on a second monitor. Keep animation light during a game.
- **Stack:** React, Vite, TypeScript, Tailwind, shadcn/ui, Motion, TanStack Query, Express. Java + Clarity for replays.
- **Hosting:** Cloudflare Tunnel for friends first, then Oracle Cloud Always Free.

## Needed before going public

- Limits on replay downloads per visitor.
- A queue and storage that survive a restart.
- HTTPS, and a GSI config that points to the server.

## Adding users

Until someone is added, the app works for one player on this computer without a key.

1. To let friends on other computers in, set `PUBLIC_URL=https://your address` in `.env`. It must lead to port 3000.
2. `npm run user:add -- name FriendID` prints a personal link and writes a GSI config. Add yourself too: once there is a list, everyone needs a key.
3. Send each friend their link and config. Both work like a password.
4. For the bot, also add the Friend ID to `BOT_WHITELIST` and restart the app.

Adding someone again gives them a new key. To remove someone, delete their entry in `data/users.json`.

## Not possible or not known

- Other players' IDs are not available from your own game client. The friend bot below gets them.
- Players with match data hidden show nothing.
- The mid circle and the pos 4 detection are estimates.

## Friend bot (premium): the enemy team without copy-paste

A bot account that whitelisted players add as a friend. About 3 minutes into a match (the DotaTV delay), the app shows the five enemies with their heroes, and each one can be checked with one click. Nothing is shown until all ten heroes are picked. Only whitelisted players are looked up.

**Status:** the lookup worked in a Turbo match. It is now built into the server and the app, but that version has not been run in a match yet.

**Setup**

1. Use a separate Steam account for the bot, never your main. A VAC-banned one gets stuck in Dota's logon queue.
2. Get a Web API key: https://steamcommunity.com/dev/apikey
3. Create `.env` with `BOT_WHITELIST=Friend IDs, comma separated` and `STEAM_API_KEY=your key`.
4. `npm install`, then `npm run bot:login` and scan the QR code while signed in to the bot account.
5. `npm run dev`, then add the bot as a friend.

**Risks and limits**

- Grey area under Steam's rules. Selling it as premium raises the risk.
- `data/bot-token` gives access to the bot account. Do not share it.
- Before hosting it for others, players must sign in with Steam, so that nobody can read another player's lineup.

**Fallback:** paste a screenshot of the Tab scoreboard and match players by name, using avatars to tell repeated names apart.

## Ward efficiency

Score what each ward achieved, not only where it was placed. Show the parts separately, not as one number.

| Part | Question | How to detect it | Trust |
|---|---|---|---|
| Spotting | How long did it see enemy heroes, especially cores? | Enemy in range and visible to your team | Good |
| Kill | Did a spotted enemy die soon after? | Death within about 30s of being seen nearby | Good |
| Objective | Did it cover a Roshan or tower fight, and who got it? | Ward near the fight, then the aegis or tower | Good for what happened, weak for why |
| Warning | Did your team see a threat and get away? | Smoke or group seen, heroes leave, nobody dies | Weak |
| Lifetime | Did it last, or get dewarded fast? | Placement and death times | Exact |

- Wards do not see smoked heroes. They can only see the smoke being used.
- A kill after a sighting may have happened anyway, so compare spots across many games against the average spot.
- The replay parser saves only hero positions now. It would also need wards, visibility, deaths, smokes and Roshan.
- Trees and high ground block vision, so range alone overcounts.

## Direction: a stats app (proposal, not decided)

An app like Stratz or D2PT, with ward efficiency as what sets it apart.

1. Start with pro matches: a limited set, interesting to everyone, and no Friend IDs needed.
2. Parse replays in bulk and store the results in a database.
3. Build the live helper on the same parser afterwards.

This would change which features come first in the table above.

New ideas are collected in the "My ideas" section of the online doc:
https://claude.ai/artifact/HAcwLLFfbRPjnsMF7UkdK6

## Decide before planning

1. Is v1 the right set, or should the farm route be in it?
2. Ward map for mid too, or supports only?
3. Public from the start, or you and friends first?
4. App name.
