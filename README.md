# Exact Racing

[Race online](https://race.opencitystreets.com/) on desktop or phone. Choose your circuit and car, then open **Multiplayer**. **Quick race** finds a grid running that combination. **Create private room** gives you a link and seven-character code. Friends can use either, even if they picked a different track. When two to four drivers have marked themselves ready, the lights start for everyone.

Guests get a random name that stays in this browser. Open the driver icon to use your Play the 6ix / Open City Streets account, reserve a username or back up your races. After signing in you can add this device's guest races from **Driver profile**. Each account has its own local copy and private backup. Sign in on another device to see results and load recordings on demand.

[Play on this Mac](http://127.0.0.1:8794/) or run `./play` with the Exact drive mounted. The launcher builds the game when needed and opens the local circuit. Use `./play --no-open` to keep it in the terminal. The game runs in a desktop or touch browser with WebGL 2 and the Exact web runtime.

![Formula arriving too fast for the first corner, with red markers falling away to yellow](docs/first-corner.jpg)

Choose a circuit in the [garage](docs/garage.jpg) from the row of track maps or with the left and right arrow keys. Start with the **Porsche 911 GT3**, or use the [arrow beside its name](docs/road-cars.jpg) to choose the **911 GT3 Touring**, **BMW M3 Competition** or **Mercedes-AMG G 63**. **Formula** switches to the open-wheel car. Drag the car or press **A** and **D** to [inspect the model](docs/vehicles.md) from different angles. Race three opponents from the back of the grid or run two solo laps in **Time trial**. Both sessions use a standing start and time three sectors per lap.

| Open on this Mac | Lap | What to try |
| --- | ---: | --- |
| [Costa Aurelia](http://127.0.0.1:8794/?track=aurelia) | 2.402 km | Practise steering under braking on the original coastal circuit. |
| [Spa-Francorchamps](http://127.0.0.1:8794/?track=spa) | 7.004 km | Try the nose camera through the compression at Eau Rouge and the blind crest at Raidillon. |
| [Red Bull Ring](http://127.0.0.1:8794/?track=spielberg) | 4.326 km | Brake uphill for Turn 3 and compare the downhill stop into Turn 4. |
| [Las Vegas](http://127.0.0.1:8794/?track=vegas) | 6.201 km | Hold the throttle at night down the long straight to Turn 14, then brake hard between the walls. |
| [Monaco](http://127.0.0.1:8794/?track=monaco) | 3.337 km | Hold the throttle in the tunnel, then brake for the chicane in the bright light of the harbour. |
| [Silverstone](http://127.0.0.1:8794/?track=silverstone) | 5.891 km | Lift for Copse, then keep the car in balance through the quick bends from Maggotts to Chapel. |
| [Suzuka](http://127.0.0.1:8794/?track=suzuka) | 5.807 km | Find one rhythm for the S curves, then dive below your own lap behind Turn 9. |
| [Interlagos](http://127.0.0.1:8794/?track=interlagos) | 4.309 km | Brake downhill for Turn 1, then hold the throttle from Junção up the long climb to the line. |
| [Austin](http://127.0.0.1:8794/?track=austin) | 5.513 km | Climb to Turn 1, which you cannot see before you brake, and use the whole width of the road. |
| [Montreal](http://127.0.0.1:8794/?track=montreal) | 4.361 km | Brake late from the long straight into the last chicane and leave room for the wall at its exit. |

The Grand Prix layouts use surveyed terrain, measured road edges and original scenery. See the [circuit notes](docs/circuits.md) for data sources, accuracy and the limits of the reconstruction. The sprint races use the main course, with the pits closed.

## Driving the first corner

**You steer and operate both pedals.** Hold your starting lane while the cars beside you accelerate. When there is space, move left for the first right turn and use the distance boards to judge your braking point. You can start steering right while you slow down. Ease off the brakes to tighten the turn, then build throttle as you unwind the wheel. Allow more braking distance in the road cars, especially the G 63. If you enter too fast, the front tyres can run out of grip and carry you wide.

Each panel pivots around its own trailing edge. A steep red panel calls for heavy braking. Ease off through yellow. Flat green means the guide sees no immediate need to brake. The dash shows the target speed just ahead on the planned path. If you run wide or arrive sideways, you may need to slow down further. Press G twice to hide both the markers and the target. The controls stay the same.

| Action | Input |
| --- | --- |
| Accelerate, brake, steer | W, S, A, D or arrow keys. Space also brakes |
| Open Controls | K or the gamepad icon in the garage or pause menu |
| Controller | Left stick to steer, right stick to look, analogue triggers for the pedals |
| Touch | Steer with one thumb and slide the other between gas and brake. Brake takes priority |
| Select reverse or drive | Stop, press V or tap the direction button, then use the accelerator |
| Start or resume | Enter |
| Pause, change settings or recover the car | Escape |
| Restart | R |
| Cycle through chase, nose and cockpit views | C |
| Rear view | Hold Q |
| Full line, corners, off | G |
| Show or hide your ghost | H, or the Ghost button in the garage or pause menu |
| Gear up, gear down | E, F with **Gears** set to Manual. Touch screens show two paddles |
| Show or hide live tyres | T |
| Open telemetry on the finish screen | T, or the Telemetry button |

**Aids** in the garage has three levels. Standard gives full ABS, traction and stability control, and it is the best choice for a keyboard. Sport lets the wheels slip more before it helps. Off lets them lock and spin. **Gears** selects an automatic or a manual gearbox. Your choices stay in this browser. Online races use Standard and Automatic for every driver. See [how the car works](docs/handling.md#the-current-car).

**Watch a run** starts the demonstration driver. Press a driving key or tap **Take control** to drive from that point. Only a fresh manual attempt without recovery counts toward a personal best. Each combination of circuit, car and session has its own two-lap record in this browser. A change to the car model starts new records. Runs from an earlier car stay in Race history with their replays, marked **Earlier car**. Green sector times on the finish screen identify the quicker lap through each section.

Chase view sits low behind the car. The car turns first and the camera follows with a level horizon. The lens widens with speed, and a little less from the driver's seat. With reduced motion the lens stays fixed. **Motion blur** in the pause menu can be off, low or full. It starts low on a computer and off on a phone or with reduced motion. Press **C** twice to enter the [Formula cockpit](docs/formula-cockpit.jpg) or the road car's cabin. The shift lights follow engine speed, and the mirrors show the cars behind you. Hold **Q** for a full rear view. On touch screens use the camera button at the top right.

## PlayStation, Xbox and touch controls

Pair your controller in your device's Bluetooth settings or connect it by USB. With the game in front, press a button to wake the controller. Open **Controls > Gamepad** to check steering and trigger movement. The browser needs to expose the standard gamepad layout. Where vibration is available you can turn feedback on or off. It follows the wheels that you see: a kerb on the left shakes the left hand, first for the front wheel and then for the rear one. Gravel, impacts, gear changes and sliding tyres have their own feel. A controller with motors in its triggers also pulses the brake when a wheel locks and the throttle when one spins.

## Sound

The browser computes the sound while you drive, in its audio thread. Each engine has its own firing order, pipes, intake and gears. Each tyre has its own voice: it sings before it slides, rattles over the teeth of a kerb at their true rate and throws stones against the floor. The front axle meets a kerb first and the rear axle follows a wheelbase later. A compression makes the road roar through the shell of the car, a crest makes it quiet, and the brakes growl and knock when the electronics hold them at the limit. Pit walls, bridges, woods and the crowd change what you hear, and a rival passes with distance, direction and Doppler. The [mix](deck/sound/mix.js) reads one row of numbers per picture. Only the [voices of the crowd](deck/credits.txt) are recordings.

| Action | PlayStation | Xbox |
| --- | --- | --- |
| Steer / look around | Left / right stick | Left / right stick |
| Gas / brake | R2 / L2 | RT / LT |
| Rear view / switch camera | Hold L1 / tap R1 | Hold LB / tap RB |
| Change guide / reverse at a stop | Square / Triangle | X / Y |
| Gear up / gear down with manual gears | R1 / L1 | RB / LB |
| Camera / rear view with manual gears | D-pad up / hold D-pad down | D-pad up / hold D-pad down |
| Pause or resume | Options | Menu |
| Navigate / select / back | D-pad / Cross / Circle | D-pad / A / B |

**Race on your phone.** In **Controls > Touch**, choose Buttons, Wheel or Tilt. Hold the phone steady as you grant motion access. Tap the wheel to recenter, or drag it to return to touch steering. You can also drag on the left side of the road to steer or on the right to look around. Use your other thumb for the pedals.

**Use your phone as a controller.** On the race screen open **Controls > Phone** and scan the QR code. Alternatively, open [the controller](https://race.opencitystreets.com/controller/) on your phone, enter the six digits and confirm that the numbers match on both screens. Keep the game in front and the controller open. Use the phone to choose a session and drive with touch or tilt. Tap **Map** to follow the field. Pairing works for guests. Disconnect from either screen and request a new code to switch phones.

## Racing with friends

The host selects one model for the whole grid. Quick race matches the circuit and model. Only connected drivers take seats. The room runs the same [physics](logic/src/field.rs) as the local game, including two-sided collisions. Your browser predicts movement while controls travel to the room. The server times the sector crossings and determines the result. The guide never operates the controls.

Escape opens settings and brakes your car while the others continue racing. A brief connection loss holds your seat for 15 seconds. Leaving the race retires the car. After the first finish the remaining drivers have 90 seconds to complete their laps, with a 20-minute limit for the race. At the results screen the remaining drivers can choose **Ready for rematch**. Online races are saved separately from solo records. Use **Race history** in the garage to watch a finished multiplayer race from your own car.

## Racing your ghost

Finish a manual race or time trial without using **Recover car**. The next time you start with that car, circuit and session, the [translucent car](docs/ghost.jpg) follows your quickest recorded two-lap run from the same grid slot. Its cyan diamond on the map stays visible even when the car is out of sight. The gap measures how much earlier or later you reached the same point on the same lap. A green minus means you’re ahead. An orange plus means you’re behind. Passing through the ghost has no effect on either car.

Open [Race history](docs/history.jpg) from the garage or the finish screen. Each model has separate records and ghosts. Earlier GT recordings still use the Vector GT. Choose **Race this ghost** to challenge a particular result, including a slower one. Retries keep that choice until you return to the garage. **Replay** plays the saved field at half, normal or double speed. Drag the timeline or press the left and right arrows to move five seconds at a time. Press C to change cameras and Escape to return to the results.

The small numbers under lap and sector times compare the selected run with your previous unassisted finish for that car, circuit and session. **Export CSV** downloads the filtered results. Earlier personal bests appear as time-only entries. Recovery and taking over a running demo save results without a replay. Watching a demo, restarting or leaving early creates no result.

Guest recordings stay in this browser at this game address. Clearing site data removes them. To move earlier races from the Mac build, open **Profile** then **Move races between devices** and **Save file**. On the racing site sign in and use **Import file** in the same panel. This carries the replays as well as the results. Check the backup status before clearing browser storage.

## Telemetry

![Two laps of Spa compared against the reference driver](docs/telemetry.jpg)

Press **T** on the finish screen, or select a run in Race history and choose **Telemetry**. The screen compares one of your laps with a second lap over the same metres of track. The second lap is the **Reference driver** by default. That is a full simulated lap in the same car on the same circuit, so it has pedals, slip and tyre temperatures, not only a speed. You can also choose your other lap or your personal best.

The map shows where you gain and lose time. **Where the time goes** names the most expensive corners and gives the cause of each loss. Choose a corner to zoom the map and the charts to it and see both driving lines. [The telemetry notes](docs/telemetry.md) describe every channel, the controls and the CSV export.

### Personal development sync

Use this only with your own browser profile. The helper merges the **guest history at http://localhost:8794** with one real driver account. Races played at 127.0.0.1 or another port have separate storage. Use a separate browser profile for test laps.

Build with `bun run build`. With port 8794 free, run `bun tools/personal/start.mjs USERNAME DRIVER_NUMBER` on the development host. Sign in through the game window it opens. In the browser with your local saves, open the private URL from `~/.exact-racing-private/pair.txt` on that host. Anyone with that link and access to the server can read and add races for this session. Keep it private.

The first connection saves a dated `.races` backup on the host in the same private directory. Leave the paired tab and sign-in window open. Sync runs once a minute and when the tab regains focus. Refresh the game to see incoming results. Closing the tab pauses transfers. Restart the helper and pair again after signing out or when the session expires.

The helper adds missing results and replays in both directions, verifies uploads, and stops on conflicting results. It never deletes races. The live catalog distinguishes only Formula and Vector GT, so other car models stay local. The standard server and release builds omit this helper.

Run `bun tools/personal/check.mjs` after building to test both directions in an isolated browser with an in-memory account.

## How the driving works

The [Exact simulation](logic/src/lib.rs) samples controls 60 times a second. It integrates [vehicle motion](logic/src/vehicle.rs) and resolves [contacts](logic/src/contact.rs) four times per tick. Each wheel has its own speed, so it can lock or spin. Each tyre divides the grip it has between turning and braking or accelerating. Weight transfer, downforce, temperature, wear and the surface under that wheel affect the amount available. The car can travel sideways while its nose rotates. Steering unwinds when released, with no correction toward a path.

With Standard aids all cars have braking, traction and stability assistance. The [road car tests](docs/handling.md#road-cars) cover standing starts, stopping, short steering inputs and stability on a sloping grid. When you [brake mid-corner](docs/handling.md#braking-mid-corner), the inside rear tyre can take more braking load and the outside front can ease off to keep the car turning. If the rear slides, the outside front brake helps catch it. [Steering travel](docs/handling.md#turning-as-speed-falls) increases as you slow down. [Power on exit](docs/handling.md#power-on-exit) builds gradually at low speeds, rises and falls with revs in each gear and backs off as the rear tyres slide. These systems work with the racing line visible or hidden.

The [collision solver](logic/src/contact.rs) clips two oriented vehicle outlines, then applies normal and friction impulses at the contact points. Hit a rival squarely from behind and you can push them forward. [Clip a rear corner](docs/contact.jpg) and the offset force can rotate both cars. The same vehicles keep racing after contact, and the opponents can reverse to rejoin. On Costa Aurelia, kerbs begin 7.5 m from track centre, the painted shoulder starts at 8.8 m, gravel starts at 9.4 m and the steel barrier sits at 11.9 m. Each Grand Prix circuit has separate left and right [barrier and runoff profiles](deck/gp.js) that change along the lap.

On Costa Aurelia the [planner](logic/src/line.rs) compares five candidate paths. On the Grand Prix circuits an [offline solver](tools/apex.py) computes a dry line for each model across the entire lap. The game works backwards from bends to reserve braking distance, then forwards to account for acceleration. The road car plans reserve braking and turning grip together. On the Grand Prix circuits the lateral reserve increases with load transfer, so the G 63 brakes earlier than the Porsche. The road car profiles hold back 7.5% of available braking force. The [forecast](logic/src/advice.rs) combines this speed profile with the driver's actual speed and pedal input. The display hides markers obscured by cars. It does not re-plan an overtake. The reference is a deterministic estimate for a clear lap, without a learned model or a guarantee of a global optimum.

### Checks and limits

From 200 km/h, Formula stops in 67.27 m on asphalt. The original Vector GT takes 100.10 m on asphalt and 142.79 m on uniform gravel. These figures cover the two original fictional cars. See the [road car reference runs](docs/handling.md#road-cars) for the four real-world models. [Public data](docs/handling.md#braking-and-turning-references) informed braking strength and provided a check on lateral loads. [Recorded player inputs](docs/handling.md#replaying-player-telemetry) exposed a weakness in partial braking and let us check the response to rapid changes in steering and throttle.

Cars follow the road surface. Gradient and crossfall affect acceleration, and crests and compressions change normal load. Contacts use rigid rectangles in plan view. The body pitches, rolls and heaves on its springs. The simulation has no suspension travel for a single wheel. The picture derives it from the kerbs, seams and stones under each tyre ([ride](deck/ride.js)). Individual wheel impacts, rollovers, deformation, tyre pressure, fuel, weather and damage are outside this model. The [coastal road](deck/surface.js), [Grand Prix roads](deck/circuits/road.js), [smoke, dust and tyre marks](deck/traces.js), [shadows](deck/shadows.js) and [sound](deck/sound.js) render the simulation's output.

### Reference notes

In the [ChronoRush footage](https://x.com/chronorushfr/status/2134367657181012290), watch the tyre traces during the slides around 12 and 22 seconds. Here each of the four wheels leaves its own trace when it slips. The [3D line reference](https://media.contentapi.ea.com/content/dam/eacom/ea-accessibility/f1-25/common/drl-3d.png) and [Gran Turismo braking aids](https://www.gran-turismo.com/us/gt7/apex/how_to_get_started/using_driver_assistance/02) informed the visual cues. The original [Formula Racer post](https://x.com/mindblown_ai/status/2134459280837288244) was unavailable for a direct comparison of its handling. The [later video](https://x.com/mindblown_ai/status/2134706705782943940) led to a [full-throttle gravel test](docs/gravel-runoff.md). Both cars now slow down in the runoff, losing more time with four tyres in gravel than with two.

Useful technical background includes [planar vehicle motion](https://www.mathworks.com/help/vdynblks/ref/vehiclebody3dof.html), [Project Chrono's tyre models](https://api.projectchrono.org/wheeled_tire.html), [TUM's trajectory planning](https://github.com/TUMFTM/global_racetrajectory_optimization), [Box2D contact manifolds](https://box2d.org/documentation/md_simulation.html) and [collision impulses and friction](https://gafferongames.com/post/collision_response_and_coulomb_friction/). This game implements its own simplified models.

## Development and checks

Use Bun and the Exact SDK checkout selected by `EXACT` or `.exact/checkout`. On this Mac, source `/Volumes/Exact/env.sh` first to select the SDK toolchain and SSD caches. On a fresh checkout run `bun install --frozen-lockfile` and `bun exact.mjs --help` before building.

[Track stations](tools/courses.js) are worked out from the surveys, and scenery and physics share them. After changing Grand Prix geometry, run `uv run tools/apex.py` to renew the paths. After a circuit has got another module or picture, run `bun tools/needs.mjs` while the game runs, so that the page asks for [all its files](deck/needs.js) at once. After any geometry or path change, run `bun tools/track.mjs` to write the [road files](logic/roads) and the [cards](deck/cards.js), which are all that the page knows about a circuit that nobody has chosen yet. The simulation and the picture read the road of the chosen circuit from the same file, so a visitor loads only the road that they drive. Costa Aurelia is built in. [Three.js](deck/drive.js) draws the circuit, vehicles, cameras and braking panels from the published Exact frame. [One last pass](deck/picture.js) adds up the frames, spreads bright light and turns linear light into display colours. The world is drawn with fewer samples when frame intervals stay high. The native SDK hosts do not include this web presentation layer.

| Command | What it checks or runs |
| --- | --- |
| `bun run dev` | Build the local Three.js bundle and start Exact's web development loop |
| `bun run release` | Build the game and shared multiplayer physics with production settings |
| `bun run test:accounts` | Check guest saves, email sign-in, reserved usernames, replay transfer and revocation on the paired local Workers |
| `bun run test:rooms` | Check quick matching, joining by code, touch, delayed packets, reconnect and retirement on the paired local Workers |
| `bun run test:webgl` | Disable WebGPU, drive both car classes and verify that results, ghosts and replays still work with WebGL 2 |
| `bun tools/verify-site.mjs` | Compare the staged Workers with the production build and check guest identity and login routing. Append `https://race.opencitystreets.com/` to verify the public release. |
| `MEMBER=1 bun run test:multiplayer` | Drive a full private race with a signed-in driver and a guest, then verify the rematch and replays. Omit `MEMBER=1` to race two guests |
| `bun run build` | Check the geometry, bundle Three.js and package the web game |
| `bun run test` | Track consistency, ghost timing and playback, Rust gameplay, determinism and Contract diagnostics |
| `bun run test:history` | On the running game, check saved results, filters, export, replay, touch layouts and faster and slower two-lap retries against a ghost |
| `bun run test:laps` | On the running game, drive and open the telemetry screen, then check every view, corner zoom, comparison, playback, CSV export and four screen sizes |
| `bun run test:garage` | Check all five selectable models, steering-wheel and road visibility, retries and small screens in the running game |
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
| `bun run test:limit` | Four time trials at a 97% speed target on keyboard and simulated gamepad. No contact and each car's centre must stay on asphalt |
| `bun run test:traffic` | After `bun run test`, run 3,072 two-lap races in the simulation with varied timing of steering and pedal inputs |
| `bun run test:drive` | With the local game running, check touch, manual inputs, cameras, one demonstration race, four keyboard races and both gamepad races through the results and record screens |
| `bun tools/telemetry.mjs` | Optional analysis of braking and acceleration from public OpenF1 qualifying data |
| `uv run tools/corners.py` | After `bun run test`, replay public F1 25 telemetry through the Rust car. The [GT7 check](docs/handling.md#replaying-player-telemetry) uses a separate dataset |

The browser checks use the SDK's Playwright Chromium installation by default. Set `SHOTS` to an existing directory to keep screenshots and turn telemetry. The [test driver](tools/driver.mjs) reads the circuit and published state, then sends key presses or gamepad samples from outside the game. The coastal test samples six seconds of animation callbacks at 1440 by 900. `FULL=1 bun run test:circuits` measures those intervals and the minimum canvas width through both laps of each Grand Prix run. Physical pairing, vibration, motion sensor quality, input latency and sustained performance need checks on the target hardware.

The [SDK baseline](pins.json) covers the garage and save checks in [proof.mjs](proof.mjs) on Linux and web in development and release builds. The proof includes the local Three.js bundle and the racing physics and verifies a rendered frame on web.

The track, cars and HUD use WebGL 2. When a browser cannot start the Exact WebGPU world, [the local driver](deck/solo.js) runs the same Rust game from [the grid module](grid/solo.rs). The opponents, vehicle model, timing and recordings stay the same. Multiplayer always runs the official race in the room.

See the [vehicle and circuit data credits](deck/credits.txt), [centreline licence](deck/survey/geometry-license.txt), [licence of the people](deck/crowd/rocketbox-license.txt), [scenery credits](deck/coast/credits.txt), [sky credits](deck/sky/credits.txt), [Archivo](deck/archivo-license.txt) and [Anton](deck/anton-license.txt) licences. The build copies the Three.js licence alongside the bundled library. The [meshoptimizer decoder](deck/meshopt-license.txt) is bundled for offline use.

## License

The [MIT License](LICENSE) covers the original software and documentation, including commercial reuse. Include the copyright and license notice with copies or substantial portions. The map data, fonts, people, sounds and scenery keep their own terms, which the [credits](deck/credits.txt) list. The road, land and buildings of Interlagos stay under [CC BY-SA 4.0](deck/survey/interlagos-license.txt), and `deck/survey/silverstone-map.js` is available under the Open Database License.
