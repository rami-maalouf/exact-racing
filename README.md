# Exact Racing

[Play on this Mac](http://127.0.0.1:8794/) or run `./play` with the Exact drive mounted. The launcher builds the game when needed and opens the local circuit. Use `./play --no-open` to keep it in the terminal. The game runs in a desktop or touch browser with WebGL 2 and the Exact web runtime.

![Formula arriving too fast for the first corner, with red markers falling away to yellow](docs/first-corner.jpg)

Costa Aurelia is an original 2.402 km coastal circuit. Pick **Formula** or **Vector GT** in the [garage](docs/garage.jpg). Race three opponents from the back of the grid or run two solo laps in **Time trial**. Both sessions use a standing start and time three sectors per lap.

## Driving the first corner

**You steer and operate both pedals.** Holding W alone will take you off the track. Keep left on the approach, use the distance boards to judge your braking point, ease off the brakes as you steer right, then build throttle as you unwind the wheel. The GT needs more braking distance. Hard acceleration with the rear tyres already sliding will cost you grip.

Each panel pivots around its own trailing edge. A steep red panel calls for heavy braking. Ease off through yellow. Flat green means the guide sees no immediate need to brake. The dash shows the target speed just ahead on the planned path. If you run wide or arrive sideways, you may need to slow down further. Press G twice to hide both the markers and the target. The controls stay the same.

| Action | Input |
| --- | --- |
| Accelerate, brake, steer | W, S, A, D or arrow keys. Space also brakes |
| Controller | Left stick and analogue triggers |
| Touch | Hold gas or brake with one thumb and steer with the other |
| Select reverse or drive | Stop, press V or tap the direction button, then use the accelerator |
| Start or resume | Enter |
| Pause, change settings or recover the car | Escape |
| Restart | R |
| Chase or nose camera | C |
| Rear view | Hold Q |
| Full line, corners, off | G |

**Watch a run** starts the demonstration driver. Press a driving key or tap **Take control** to drive from that point. Only a fresh manual attempt without recovery counts toward a personal best. Each car and session type has its own two-lap record in this browser. Earlier records from the steering-assisted version remain in separate storage. Green sector times on the finish screen identify the quicker lap through each section.

## How the driving works

The [Exact simulation](logic/src/lib.rs) samples controls 60 times a second. It integrates [vehicle motion](logic/src/vehicle.rs) and resolves [contacts](logic/src/contact.rs) four times per tick. Both axles have a grip budget. Weight transfer, downforce, steering angle, speed, surface and tyre slip affect how much force each can produce. Braking, turning and driving the rear wheels compete for that force. The car can keep travelling sideways while its nose rotates. Steering returns toward centre when released, with no correction toward a path.

The [collision solver](logic/src/contact.rs) clips two oriented vehicle outlines, then applies normal and friction impulses at the contact points. [Hit a rival](docs/contact.jpg) squarely from behind and you can push them forward. Clip a rear corner and the offset force can rotate both cars. The same vehicles keep racing after contact, and the opponents can reverse to rejoin. Kerbs begin 7.5 m from track centre, gravel starts at 8.8 m and the steel barrier sits at 11.9 m. A wing or bumper can reach it before the centre of the car does.

The [planner](logic/src/line.rs) compares five paths constrained by the tarmac edges. It balances curvature and distance, works backwards from bends to reserve braking distance, then forwards to account for acceleration. It uses the car's axle loads and grip, reserving 9% of nominal lateral force at the corner speed ceiling and 4.5% of available braking force. The [forecast](logic/src/advice.rs) combines this speed profile with the driver's actual speed and pedal input. The display hides markers obscured by cars. It does not re-plan an overtake. The reference is a deterministic estimate for a clear lap, without a learned model or a guarantee of a global optimum.

### Checks and limits

In the straight-line test from 200 km/h, the Formula car stopped in 58.35 m on asphalt. The GT took 93.47 m on asphalt and 151.82 m on uniform gravel. In a separate solo test, the demonstration driver averaged an absolute speed error of 0.85 m/s in Formula and 0.78 m/s in the GT against each car's guide during the second lap. These numbers describe the simulation. The vehicles use fictional parameters without calibration against real telemetry.

Motion is planar. The tyres share an axle model and the collision hulls are rigid rectangles. The car body pitches and rolls visually. Suspension travel, individual wheel impacts, rollovers, deformation, wear, fuel and tyre temperature are outside this model. The [scanned asphalt and kerbs](deck/surface.js), [tyre marks and debris](deck/traces.js), [shadows](deck/shadows.js) and [sound](deck/sound.js) render the simulation's output.

### Reference notes

In the [ChronoRush footage](https://x.com/chronorushfr/status/2134367657181012290), watch the tyre traces during the slides around 12 and 22 seconds. Here the traces follow simulated slip. The [3D line reference](https://media.contentapi.ea.com/content/dam/eacom/ea-accessibility/f1-25/common/drl-3d.png) and [Gran Turismo braking aids](https://www.gran-turismo.com/us/gt7/apex/how_to_get_started/using_driver_assistance/02) informed the visual cues. The original [Formula Racer post](https://x.com/mindblown_ai/status/2134459280837288244) was unavailable for a direct comparison of its handling. The [later video](https://x.com/mindblown_ai/status/2134706705782943940) shows a full-throttle gravel excursion. We [measured the same starting speed in our simulation](docs/gravel-runoff.md) and found the Formula car accelerates in the runoff.

Useful technical background includes [planar vehicle motion](https://www.mathworks.com/help/vdynblks/ref/vehiclebody3dof.html), [Project Chrono's tyre models](https://api.projectchrono.org/wheeled_tire.html), [TUM's trajectory planning](https://github.com/TUMFTM/global_racetrajectory_optimization), [Box2D contact manifolds](https://box2d.org/documentation/md_simulation.html) and [collision impulses and friction](https://gafferongames.com/post/collision_response_and_coulomb_friction/). This game implements its own simplified models.

## Development and checks

Use Bun and the Exact SDK checkout selected by `EXACT` or `.exact/checkout`. On this Mac, source `/Volumes/Exact/env.sh` first to select the SDK toolchain and SSD caches. On a fresh checkout run `bun install --frozen-lockfile` and `bun exact.mjs --help` before building.

[Track stations](deck/track.js) are shared between scenery and physics. After changing the knots, run `bun tools/track.mjs` to regenerate the Rust table. [Three.js](deck/drive.js) draws the circuit, vehicles, cameras and braking panels from the published Exact frame. Rendering resolution decreases when frame intervals stay high. The native SDK hosts do not include this web presentation layer.

| Command | What it checks or runs |
| --- | --- |
| `bun run dev` | Build the local Three.js bundle and start Exact's web development loop |
| `bun run build` | Check the geometry, bundle Three.js and package the web game |
| `bun run test` | Track consistency, Rust gameplay, determinism and Contract diagnostics |
| `bun exact.mjs test web` | The web host exposes the Exact world and telemetry |
| `bun tools/manual.mjs` | With the local game running, check two-car contact, steering response, braking, reverse and driving with the guide hidden |
| `bun run test:drive` | With the local game running, check touch, manual inputs, cameras, a demonstration race and two keyboard races through the results and record screens |

The browser checks use the SDK's Playwright Chromium installation. Set `SHOTS` to an existing directory to keep screenshots. The [keyboard test driver](tools/driver.mjs) reads the circuit and published state, then presses steering and pedal keys. It runs outside the game. The frame sample measures six seconds of animation callbacks at 1440 by 900. It cannot establish input latency or sustained performance on other hardware. The separate SDK proof pins have no release baseline yet.

See the [vehicle credits](deck/credits.txt), [scenery credits](deck/coast/credits.txt), [Archivo](deck/archivo-license.txt) and [Anton](deck/anton-license.txt) licences. The build copies the Three.js licence alongside the bundled library.
