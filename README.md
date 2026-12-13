# Amber Current — A Day on Willowmere

[![make.fun](https://make.fun/badge/best-fishing-game-20261213-1200.svg)](https://make.fun/c/best-fishing-game-20261213-1200)
[![rank](https://make.fun/badge/best-fishing-game-20261213-1200/yhb1688168-beep/amber-current-fishing/rank.svg)](https://make.fun/c/best-fishing-game-20261213-1200)
[![reward](https://make.fun/badge/best-fishing-game-20261213-1200/yhb1688168-beep/amber-current-fishing/reward.svg)](https://make.fun/c/best-fishing-game-20261213-1200)

One long day of fishing on a mountain lake, dawn to dusk: aim and charge
your cast, watch the bobber through the nibbles, strike on the red **!**,
then fight the fish on a tension line — reel hard, ease off when it surges,
lean against its pull. Ten species haunt the shallows, midwater and the
deep, from the humble Reed Minnow to the glowing Old Lanternfish. Sell the
creel, upgrade rod, line, reel and bait at Old Marta's tackle shop, fill
the collection log, and earn your grade before the sun goes down.

## Play

Open `game/index.html` in a desktop browser (or `node serve.ts` and visit
http://localhost:8080). No network, no build step.

- **Mouse** aims · **hold Space / mouse** to charge, release to cast
- **A / D** row the boat · **1–4** bait · **Z / X** hook depth
- **Space / click** strikes on the bite; **hold** to reel
- **A / D** lean against the fish's pull · let go when it surges
- **B** tackle shop · **H** help · **P** pause · **M** mute

## Layout

- `game/` — the playable game (static files, canvas, synthesised sound)
- `main.ts` — hands the entry in: copies `game/` + `screenshots/` to the
  output directory and writes `dossier.json` via `vendor/makefun-game.ts`
- `screenshots/` — real renders of the game (`?shot=cover|rare|shop|tally`)

Entered in [Make the best fishing game](https://make.fun/c/best-fishing-game-20261213-1200) on make.fun.
MIT licensed.
