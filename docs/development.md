# Development and checks

[Run the game locally](../README.md#run-the-game-locally) first. All commands run from the root of this repository, with `EXACT` set to the checkout of the engine.

On the Mac with the Exact drive, source `/Volumes/Exact/env.sh` instead. It selects the engine, its tools and the caches on the drive.

## Change a circuit

[Track stations](../tools/courses.js) are worked out from the surveys, and scenery and physics share them. After changing the geometry of a circuit, run `uv run tools/apex.py` to renew the paths. After any geometry or path change, run `bun tools/track.mjs` to write the [road files](../logic/roads) and the [cards](../deck/cards.js), which describe the circuit outlines and distances. The same step stages the [in-game photos](circuits/) for the track picker. The simulation and the picture read the road of the chosen circuit from the same file, so a visitor loads only the road that they drive. After a circuit has got another module or picture, run `bun tools/needs.mjs` while the game runs, so that the page asks for [all files of a chosen circuit](../deck/needs.js) at once. Costa Aurelia is built in. [Three.js](../deck/drive.js) draws the circuit, vehicles, cameras and braking panels from the published Exact frame. [One last pass](../deck/picture.js) adds up the frames, spreads bright light and turns linear light into display colours. The world is drawn with fewer samples when frame intervals stay high. The native SDK hosts do not include this web presentation layer.

## Commands

| Command | What it checks or runs |
| --- | --- |
| `bun run dev` | Build the local Three.js bundle and start Exact's web development loop |
| `bun run release` | Build the game and shared multiplayer physics with production settings |
| `bun run test:accounts` | Check guest saves, email sign-in, reserved usernames, replay transfer and revocation on the paired local Workers |
| `bun run test:rooms` | Check public matching across cars and circuits, joining by code, touch, delayed packets, reconnect and retirement on the paired local Workers |
| `bun run test:webgl` | Disable WebGPU, drive both car classes and verify that results, ghosts and replays still work with WebGL 2 |
| `bun tools/verify-site.mjs` | Compare the staged Workers with the production build and check guest identity and login routing. Append `https://race.opencitystreets.com/` to verify the public release. |
| `MEMBER=1 bun run test:multiplayer` | Drive a full private race with a signed-in driver and a guest, then verify the rematch and replays. Omit `MEMBER=1` to race two guests |
| `bun run build` | Check the geometry, bundle Three.js and package the web game |
| `bun run test` | Track consistency, ghost timing and playback, Rust gameplay, determinism and Contract diagnostics |
| `bun run test:history` | On the running game, check saved results, filters, export, replay, touch layouts and faster and slower two-lap retries against a ghost |
| `bun run test:laps` | On the running game, drive and open the telemetry screen, then check every view, corner zoom, comparison, playback, CSV export and four screen sizes |
| `bun run test:garage` | Check track selection, race setup, all teams and Road cars, steering-wheel and road visibility, retries and small screens in the running game |
| `bun run test:rewind` | On the running game, crash the car and rewind with a key, a click, a gamepad and a finger, then restart, switch Rewind off and check the note on five touch sizes |
| `bun run test:circuits` | On the running game, select every circuit and check deep links, the grid, both classes, steering, camera, pause and restart |
| `FULL=1 bun run test:circuits` | Also complete two laps in both car classes on every Grand Prix circuit and check timing, results and frame intervals |
| `FULL=cockpit bun run test:circuits` | Measure the same full runs from the driver’s seat with the live mirrors active |
| `bun exact.mjs test web` | The web host exposes the Exact world and telemetry |
| `bun exact.mjs prove --hosts linux,web --compare-saves` | After `bun run vendor`, compare the development build across hosts, reload modes and save continuations |
| `bun tools/manual.mjs` | With the local game running, check two-car contact, steering response, braking, reverse and driving with the guide hidden |
| `bun run test:handling` | Ten first-corner runs on keys, simulated gamepad and touch, ten brake-first turns, four mid-corner brake applications and four brake-to-throttle transitions |
| `bun run test:braking` | After `bun run test`, check 134,400 mid-corner brake applications across all six chassis for sudden straightening, slides and inconsistent stopping power |
| `bun run test:pad` | Two simulated gamepad races with partial trigger inputs and the guide hidden |
| `bun run test:controls` | Simulate PlayStation, Xbox, gestures and motion permissions in the local game. Append the paired Worker URL to test that build |
| `DUEL=1 bun run test:phone` | Pair two browser pages through the local racing Worker, exercise manual approval and QR, and race a guest on a simulated Xbox controller. Use `BROWSER=webkit` or `BROWSER=firefox` for the phone browser |
| `bun run test:rivals` | After `bun run test`, measure the four levels of the [rivals](rivals.md) with the six racing cars on all circuits, alone and in races |
| `RIVALS=rookie PACED=1 bun tools/driver.mjs` | On the running game, drive whole races against one level of rivals, then go on to the level that the finish screen offers |
| `bun run test:limit` | Four time trials at a 97% speed target on keyboard and simulated gamepad. No contact and each car's centre must stay on asphalt |
| `bun run test:guide` | After `bun run test`, brake at the first panel of the guide and up to 24 m after it, in [every braking zone](handling.md#where-the-guide-brakes) with all cars |
| `bun run test:traffic` | After `bun run test`, run 3,072 two-lap races of the six racing cars in the simulation with varied timing of steering and pedal inputs |
| `bun run test:drive` | With the local game running, check touch, manual inputs, cameras, one demonstration race, four keyboard races and both gamepad races through the results and record screens |
| `bun tools/telemetry.mjs` | Optional analysis of braking and acceleration from public OpenF1 qualifying data |
| `uv run tools/corners.py` | After `bun run test`, replay public F1 25 telemetry through the Rust car. The [GT7 check](handling.md#replaying-player-telemetry) uses a separate dataset |

The browser checks use the SDK's Playwright Chromium installation by default. Set `SHOTS` to an existing directory to keep screenshots and turn telemetry. The [test driver](../tools/driver.mjs) reads the circuit and published state, then sends key presses or gamepad samples from outside the game. The coastal test samples six seconds of animation callbacks at 1440 by 900. `FULL=1 bun run test:circuits` measures those intervals and the minimum canvas width through both laps of each Grand Prix run. Physical pairing, vibration, motion sensor quality, input latency and sustained performance need checks on the target hardware.

The [SDK baseline](../pins.json) covers the garage and save checks in [proof.mjs](../proof.mjs) on Linux and web in development and release builds. The proof includes the local Three.js bundle and the racing physics and verifies a rendered frame on web.

The track, cars and HUD use WebGL 2, and they cover the picture that Exact draws of its own world with WebGPU. So the game asks for a plain one, and [the page](../deck/unseen.js) lets the engine build a shader only when it draws with it. A new player would wait two seconds for all of them. When a browser cannot start the Exact WebGPU world, [the local driver](../deck/solo.js) runs the same Rust game from [the grid module](../grid/solo.rs). The opponents, vehicle model, timing and recordings stay the same. Multiplayer always runs the official race in the room.

## What the public site counts

On the public site, [a small counter](../deck/activity.js) sends fixed words to the server: the game has loaded, it was visible for 1, 2, 5, 10, 20, 30 or 60 minutes, or a race has started, finished, retired or restarted, with its circuit and type. A pause or a rewind belongs to the same race. The server adds these words to hourly totals and stores nothing about the driver. The [hosting guide](https://github.com/rami-maalouf/open-city-streets/blob/main/hosting/README.md#play-time-and-races) explains the report.

The local game, the phone app and automated browsers send nothing. The counter loads after the game, so a browser that blocks it still plays.

## On a phone

The page reaches under the camera and the round corners of a phone. The scene lies there, and each section keeps what a player reads or presses between the ends of the screen. The engine writes this rule into the page too, but only once it runs, and Safari then finds each finger 62 points beside the place that it touches, on iOS 26 and 27. So [the head of the page](../tools/preload.mjs) says it before anything is laid out. `bun tools/touch.mjs` checks it with the ends of an iPhone's screen.

To see a build on an iPhone or an iPad, run `bun exact.mjs serve target/web-dist --port 8794` and open the address in the Safari of a simulator. An [Expo Simulator](https://docs.expo.dev/eas/simulators/introduction/) reaches the Mac when its session starts with `--egress local --egress-allow localhost:8794`. No simulator of iOS has WebGPU, so races run there from [the local driver](../deck/solo.js), and their speed says nothing about a real phone.

## Personal development sync

Use this only with your own browser profile. The helper merges the **guest history at http://localhost:8794** with one real driver account. Races played at 127.0.0.1 or another port have separate storage. Use a separate browser profile for test laps.

Build with `bun run build`. With port 8794 free, run `bun tools/personal/start.mjs USERNAME DRIVER_NUMBER` on the development host. Sign in through the game window it opens. In the browser with your local saves, open the private URL from `~/.exact-racing-private/pair.txt` on that host. Anyone with that link and access to the server can read and add races for this session. Keep it private.

The first connection saves a dated `.races` backup on the host in the same private directory. Leave the paired tab and sign-in window open. Sync runs once a minute and when the tab regains focus. Refresh the game to see incoming results. Closing the tab pauses transfers. Restart the helper and pair again after signing out or when the session expires.

The helper adds missing results and replays in both directions, verifies uploads, and stops on conflicting results. It never deletes races. The live catalog distinguishes only Formula and Vector GT, so other car models stay local. The standard server and release builds omit this helper.

Run `bun tools/personal/check.mjs` after building to test both directions in an isolated browser with an in-memory account.
