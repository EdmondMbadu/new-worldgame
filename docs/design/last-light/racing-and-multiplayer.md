# Racing and multiplayer

Race to the light is a lazily loaded part of Let There Be Light (`games/last-light/src/race/`). It shares the physics, world and art with the deliveries and changes none of their rules, scores or saves.

## Playing

| Mode | Who | Starts |
| --- | --- | --- |
| Race online | Up to 6; computer drivers fill the empty places | 14 s after the room opens, then again after each race on the next road |
| Race friends | Up to 8 by code or `?race=CODE` link | When the host starts it |
| Race rivals | One player, five computer drivers | At once |
| Time trial | One player, the clock and a ghost of their best run | At once |

Best times, the ghost, name, colour and road are kept in `localStorage` under `last-light.race.v1`. They are not leaderboard scores and nothing is sent to an account.

Medal times (seconds, gold / silver / bronze) are in `garage.ts`: Savanna 52 / 55.5 / 62, Mayombe 56 / 60 / 69, Escarpment 71.5 / 76 / 86. The test pilot, which never drifts, laps in about 52.6, 57.1 and 72.4 at its bravest.

## Rooms

Rooms live in the Realtime Database under `lightRace`. There is no game server and no direct connection between players, so nobody learns anyone's IP address and it works behind school firewalls.

- `rooms/{CODE}/pub` is readable by anyone with the code: host, settings, state, players, finish times, and one short live line per truck.
- `rooms/{CODE}/sec` is readable by no one. Each tab makes a public id and a secret key. Every write carries the key and a counter that must climb, and the rules compare it with the key claimed on joining. A player cannot move another truck, start someone else's race, change its settings or replay an old write.
- `open/{CODE}` lists rooms still lining up for a quick match.

Each device simulates its own truck and reports position, heading, speed and lamps ten times a second. Others draw it 130 ms or more in the past along a smooth curve, adapting to how late and uneven that line is. The host also drives the computer drivers and sends them in the same line. If the host leaves, the next player in line takes over the room and the computer drivers from where they were.

Positions are trusted: a modified client could report a false finish time in its own room. That is acceptable for casual races with no prizes or leaderboard. Do not feed these times into one without a server check.

There is no text chat. Names are limited to 16 characters and filtered; hosts can remove players from a private room.

## Before online play works

`database.rules.json` must be deployed (`games/last-light/scripts/race-rules.mjs` generates the `lightRace` block; run it with `--check` to confirm the file is current). Until then the game reports that online racing is not switched on.

A race between two people and four computer drivers downloads roughly 0.4 MB from the database; eight people roughly 7 MB in total. Finished rooms stay until their code is reused after four hours; they hold only the names, colours and times typed into them.

## Checks

- `tests/race.test.ts`: every road raced start to finish on ordinary controls; rivals finish in order of skill; drifting; recovery.
- `tests/race-room.test.ts`: two to three clients through lobby, race, results, quick match, host loss and refusals, plus impersonation attempts. With `targaryen` installed (`npm i --no-save targaryen@3.1.0`) every read and write also runs through the real rules.
- `tests/race-language.test.ts`: every sentence has a French line.
- `?race&mock` in development connects tabs of one browser without Firebase.
- `qa/bench.html` races each road with the test pilot and reports frame times on the device it is opened on (`npx vite build -c vite.bench.config.ts`).

Measured on an Apple M4 in Chrome at 1962 × 994, High, six trucks: 12,357 frames over the three roads, median 16.7 ms, none over 20 ms, scene ready in 1.3 to 1.5 s. The previous build ran deliveries at 30 frames a second on the same machine.

Not yet checked: play between real devices over the internet, which needs the deployed rules; physical phones; and controllers.
