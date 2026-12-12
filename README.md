# JBlock Games

Party games and a small casino for the [JBlock](https://jblock.gg) Counter-Strike community. People sign in with Steam, share a four letter room code on Discord and play in the browser.

One Node process, two dependencies (`ws` and `mysql2`), no framework and no build step. It runs behind nginx at https://jblock.gg/games/.

## Run it locally

```bash
npm install
DEV_AUTH=1 PUBLIC_ORIGIN=http://127.0.0.1:3050 BASE_PATH=/ node server.js
```

Open http://127.0.0.1:3050/ and sign in at `/auth/dev?n=1` (use `n=2`, `n=3` in other browsers for more players). With `DEV_AUTH` on, the casino runs on fake in-memory balances.

## Games
Snitch, Sketchy, Punchline, Bluff, Imposter, Liar's Dice, The Lineup, Split Decision, Two Truths and a Lie, Lockdown Trivia, High Low, Greedy Dice, Aim Duel, Quickdraw, Keyboard Warrior, Four in a Row, Never Have I Ever, Rat or Loyal, Ballpark, Quick Math, Scramble, Codebreaker, Blackjack, Showdown, Roulette (3D wheel; three.js r128 is served locally from public/vendor, MIT licence).

## Layout
- `server.js`      HTTP, Steam OpenID sign-in, sessions, rooms, stats
- `lib/room.js`    shared room: lobby, host, scores, timers
- `lib/steam.js`   Steam OpenID check and profile lookup (retries, HTML fallback)
- `lib/race.js`    shared rules for first-answer-wins games
- `games/*.js`     server rules for each game
- `public/`        hub page, client kit and one browser module per game (`public/g/`)
- `snitch/`        Snitch client and engine (its own page at /games/snitch/)
- `data/`          created at runtime: session signing secret and `stats.json` (wins per SteamID). Never committed.

## Sign-in
Steam OpenID 2.0. The server only learns the SteamID, then reads the public profile name and avatar.
The session is an HMAC-signed, HttpOnly cookie scoped to /games/, valid 30 days. No Steam API key is needed.

## Deploy
`sudo bash deploy.sh` from this folder. It installs to /opt/jblock-games, runs the `jblock-games` service on
127.0.0.1:3050 (the port the old `snitch` service used, which it stops and disables), adds /games/ to nginx
and redirects /snitch/ to /games/snitch/. nginx files are backed up to /root/jblock-games-nginx-backup-* first.

## Environment
`PORT` (3050), `HOST` (127.0.0.1), `PUBLIC_ORIGIN` (https://jblock.gg), `BASE_PATH` (/games/).
`DEV_AUTH=1` enables /auth/dev fake sign-in for local testing only. Never set it on the server.

## Adding a game
1. `games/<id>.js` exporting `{ name, tag, min, max, how, start(room), act(room, player, action), view(room, viewerId) }`.
2. `public/g/<id>.js` registering `Games.<id> = { mount(el, kit), update(view, kit) }`.
3. Add the id to the list near the top of `server.js`, and an icon in `public/kit.js`.

## Tests
`npm test` starts the server on a spare port and checks that it answers. The longer suites (every game played to the end by scripted players, casino odds and money safety) are being brought up to date with the newer games and are not in the repo yet.

## Casino (/games/casino/)
Real JBC. Ten games: Roulette, Blackjack, Baccarat, Slots, Plinko, Crash, Mines, Dice, High Low (Sic Bo), Coin Flip.
- `lib/casino/games.js` rules and odds (pure functions), `lib/casino/fair.js` provably fair random source,
  `lib/casino/bank.js` money flow (one transaction per bet, row locks, house vault), `lib/casino/http.js` API.
- `casino-setup.sh` creates the `jbcasino` database, a narrowly scoped database user, the vault, and `data/casino.json`.
  Without that file the casino stays off and nothing touches JBC.
- Limits live in `jbcasino.settings`: `enabled`, `max_bet` (5), `max_profit` (100). Admins (in casino.json) get a panel on the page.
- Every bet and win is written to `jbcoin.transactions` as `casino_bet` / `casino_win` with reference `casino:<round id>`,
  and every round is kept in `jbcasino.rounds` with its seed fingerprint, nonce and result.

## License
Copyright (c) 2026 Abdel Djellal. All rights reserved. The code is here to read and learn from. three.js in `public/vendor` is MIT licensed, see `public/vendor/three.LICENSE`.
