# Dota Ward Tracker: features

A web app that shows, during a live game, what the enemy players tend to do.

## Built

- **Game State Integration:** live game clock, match ID, your side and hero (your own data only).
- **Pos 4 check:** paste a Friend ID, see mid involvement at minutes 4 and 6 over up to 10 recent pos 4 games.
- **Replay check:** real time spent in mid, from replay positions. Positions for all 10 heroes, every second, are saved.
- **Parse more matches:** asks OpenDota to parse recent unparsed games.

## Planned

| Feature | What you see | Data | Recommendation |
|---|---|---|---|
| Enemy lineup input | Paste all 5 Friend IDs once and tag each with a position | Manual | **v1.** Tagging is more reliable than guessing roles |
| Ward map | Likely observer and sentry spots on a minimap, for supports and mid | OpenDota ward logs | **v1.** The core idea, and needs no replays |
| Ward spots by game time | The map follows your live clock | GSI + ward logs | **v1** |
| Player cards | Overall winrate and stats on their heroes | OpenDota | **v1.** Easy |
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

- A GSI token and game state per user.
- Limits on replay downloads per visitor.
- A queue and storage that survive a restart.
- HTTPS, and a GSI config that points to the server.

## Not possible or not known

- Other players' IDs are not available automatically while you play.
- Players with match data hidden show nothing.
- The mid circle and the pos 4 detection are estimates.

## Friend bot (experiment): player IDs without copy-paste

Only for you and a whitelist of users. A separate Steam account is added as a friend, asks Dota to spectate that friend's match, and reads all ten account IDs and heroes.

**Status:** probe script written (`bot/probe.js`), not yet run against Steam. No app feature until it works.

**To try it**

1. Create a separate Steam account for the bot, with mobile app sign-in.
2. Get a Web API key: https://steamcommunity.com/dev/apikey
3. Create `.env` with `BOT_WHITELIST=your Friend ID` and `STEAM_API_KEY=your key`.
4. `npm install steam-user steam-session qrcode-terminal`
5. `npm run bot:probe`, scan the QR code while signed in to the bot account, then add the bot as a friend from your main.
6. Play a match and keep the console output.

**What the output means**

| Output | Meaning |
|---|---|
| A table of 10 players | It works, build the feature |
| `NO_PLUS` | It may need Dota Plus |
| `NOT_FRIENDS` or `LOBBY_NOT_FOUND` during a match | Check privacy settings and rich presence |
| Endless `Waiting for the Dota Game Coordinator` | The greeting to Dota is probably wrong in the script |

**Risks and unknowns**

- Grey area under Steam's rules, so never use your main account for the bot.
- `data/bot-token` gives access to the bot account. Do not share it.
- Unknown whether IDs arrive during the draft or only after the game starts.

**Fallback if it fails:** paste a screenshot of the Tab scoreboard and match players by name, using avatars to tell repeated names apart.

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
