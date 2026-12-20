# Exact Racing

[Play on this Mac](http://127.0.0.1:8794/) or run `./play` with the Exact drive mounted. The launcher builds the game when needed and opens the local circuit. Use `./play --no-open` to keep it in the terminal. The game runs in a desktop or touch browser with WebGL 2 and the Exact web runtime.

![Vector GT approaching the first braking zone](docs/first-corner.jpg)

Costa Aurelia is an original 2.402 km coastal circuit. Pick **Formula** or **Vector GT** in the [garage](docs/garage.jpg). Race three opponents from the back of the grid or run two solo laps in **Time trial**. Both sessions use a standing start and time three sectors per lap. Watch a run to see the braking points, then take control at any time.

## The first corner

Hold the accelerator through the countdown. The boards on the left count down to the first right hander. Each approaching panel tilts around its own rear edge. The higher the front rises and the redder the panel, the harder you should brake. Release pressure through yellow and pick up the throttle as the panels flatten to green. The marker changes depend on your speed and the car. A fast driver can already be braking where a slower one can still accelerate.

Steering help is on by default. With the wheel centred, the car follows most of the turn. Steering input lets you move out to overtake. Pause to switch off the help for full steering control or to show the guide in corners only. Auto drive operates both the steering and the pedals.

| Action | Input |
| --- | --- |
| Accelerate, brake, steer | W, S, A, D or arrow keys. Space also brakes |
| Controller | Left stick and analogue triggers |
| Touch | Hold gas or brake with one thumb and steer with the other |
| Start or resume | Enter |
| Pause and tune the assists | Escape |
| Restart | R |
| Chase or nose camera | C |
| Rear view | Hold Q |
| Full line, corners, off | G |
| Toggle auto drive | P |

Personal bests are the fastest completed two-lap times saved in this browser, separately for each class and session type. Steering help is allowed. Using auto drive or recovery disqualifies that attempt. Green sector times on the finish screen identify the quicker of the two laps through each section.

## How the driving works

The [Exact simulation](logic/src/lib.rs) runs at 60 ticks per second. Each [vehicle](logic/src/vehicle.rs) has its own power, downforce, brakes, steering response and shift points. Braking and cornering share the available tyre grip. The circuit constrains the car to a road corridor. Barrier contact costs time. This model leaves out tyre temperature, damage, fuel, suspension physics and real-world telemetry calibration.

The [line planner](logic/src/line.rs) scores the centreline and three smoothed paths with different approaches to each apex. For each car it estimates corner speed from curvature and grip, works backwards to reserve braking distance and forwards to account for acceleration. A complete lap includes the run through the timing stripe. The fastest of these four candidates is the reference. Traffic and the driver's errors can make a different line faster in the moment. The planner has no learned component and gives no guarantee of a global minimum.

[Track stations](deck/track.js) are shared between scenery and physics. After changing the knots, run `bun tools/track.mjs` to regenerate the Rust table. [Three.js](deck/drive.js) draws the circuit, vehicles, cameras and braking panels from the published Exact frame. The web layer handles touch input, audio, presentation and local records. It reduces rendering resolution when frame intervals stay high. The native SDK hosts do not include this presentation layer.

## Development and checks

Use Bun and the Exact SDK checkout selected by `EXACT` or `.exact/checkout`. On this Mac, source `/Volumes/Exact/env.sh` first to select the SDK toolchain and SSD caches. On a fresh checkout run `bun install --frozen-lockfile` and `bun exact.mjs --help` before building.

| Command | What it checks or runs |
| --- | --- |
| `bun run dev` | Build the local Three.js bundle and start Exact's web development loop |
| `bun run build` | Check the geometry, bundle Three.js and package the web game |
| `bun run test` | Track consistency, Rust gameplay, determinism and Contract diagnostics |
| `bun exact.mjs test web` | The web host exposes the Exact world and telemetry |
| `bun run test:drive` | With the game running on port 8794, check touch, both cameras, restart, an automatic race and two keyboard races through the results and record screens |

The browser checks use the SDK's Playwright Chromium installation. Set `SHOTS` to an existing directory to keep screenshots. The driver test reads the same target speeds as the panels and presses real accelerator and brake keys. Its runs use the standard steering help. The frame sample reports six seconds of animation callbacks at 1440 by 900. It does not measure input latency or prove a sustained rate on other hardware. The separate SDK proof pins have no release baseline yet.

See the [vehicle credits](deck/credits.txt), [scenery credits](deck/coast/credits.txt), [Archivo](deck/archivo-license.txt) and [Anton](deck/anton-license.txt) licences. The build copies the Three.js licence alongside the bundled library.
