# Vehicle models

Drag across the car in the garage to rotate it. The **A** and **D** keys turn it in 22.5° steps. Once a session starts, those keys steer again. In Open City Streets, press **V** while stopped, select a model and drag the scene to look around it.

![Vector GT at Spa, rendered by the game](vector-gt.jpg)

The [Formula car](garage.jpg) has a multi-element front wing, a floor with a cutaway under each sidepod, exposed suspension, a halo and a helmeted driver. Its rear slicks are wider than the fronts. The [nose view at 216 km/h](formula-nose.jpg) shows the front wishbones entering the bodywork. The GT has a front splitter, ventilated bonnet, raised rear wing, rear diffuser and visible discs and callipers. The wing is a separate part, so the same rig can also carry a street body.

Both designs are fictional. The [FIA's open-wheel illustrations](https://www.fia.com/news/new-era-competition-fia-showcases-future-focused-formula-1-regulations-2026-and-beyond) and [Porsche's photos of track aero](https://newsroom.porsche.com/en/2022/products/porsche-911-gt3-rs-world-premiere-29177.html) were visual references for the airflow openings, wings and cooling details. The geometry, team graphics and rigs are original. Changing an exterior does not change the [physics or collision hull](../README.md#checks-and-limits).

## What a player loads

Each row gives the GLB size in bytes before HTTP compression and the triangle count with all parts included. The sedan and crossover each carry a separate traffic mesh in the same file. The renderer uses that mesh for background vehicles, so it never draws the detailed cabin and the traffic copy on top of one another.

| Model | Full bytes | Triangles | Lightweight bytes | Triangles |
| --- | ---: | ---: | ---: | ---: |
| Formula | 506,340 | 34,693 | | |
| Vector GT | 720,560 | 52,100 | 451,332 | 28,664 |
| Avenue S | 652,356 | 46,728 | 397,632 | 24,380 |
| Highland | 669,992 | 47,528 | 412,388 | 25,108 |

Exact Racing loads only the full Formula and Vector GT models on both desktop and touch devices, totalling 1,226,900 bytes before HTTP compression. The other files belong to the original street car collection and are optional exports. Open City Streets now builds its own production models using the shared wheel and material tools. These figures exclude JavaScript, tracks, city data and audio. The [meshoptimizer decoder](../deck/meshopt-license.txt) comes with the local Three.js bundle.

## From the driver's seat

Press **C** twice from chase view, including in a replay. The same camera button works on a phone. The [Formula wheel](formula-cockpit.jpg) carries its screen. The [GT screen](gt-cockpit.jpg) stays on the dashboard. Both read the real steering rack, engine speed, gear, pedals and velocity. Neither sends any input.

The cockpit is built locally on its first use. The outside camera and the close-up parts use the same eye position and lens. A second depth pass keeps the lower-detail shell from cutting through the hands and instruments. The [halo](../deck/cockpit.js) has a translucent centre support only from the driver's seat, so a car directly ahead stays visible.

The [mirrors](../deck/mirrors.js) crop one 512 × 128 rear view. It skips the player's body, renders at most once per 60 ms and slows to a 100 ms interval when the renderer reduces resolution below 85%. The cockpit and rear camera issue no draw calls in chase, nose or garage views.

## What moves

The [vehicle definitions](../tools/motors/cars.py) specify metres. In the exported scene, +Y points up, +Z toward the nose and +X to the driver's left. The `Chassis` node carries the axle positions, half tracks, tyre widths, rolling radius and rear plate mount. All axle pairs are rear first. The upright steers with the front wheel. A nested hub spins the rim, disc and tyre, leaving the brake calliper fixed to the upright.

The [shared loader](../deck/vector.js) reuses geometry across cars. Only driver-specific state such as paint, brake lights and the number plate needs separate materials. Distance is measured between the two cars in the scene, so a driver lapping you keeps the same detail as a driver racing for position. An opponent over 52 m away uses one wheel mesh and drops the cockpit, driver and race lettering. Full detail returns inside 44 m so following someone near the cutoff does not switch detail every frame.

Short-range occlusion is baked into vertex colours. The [team graphics](../deck/team.js) reuse one body atlas per starting slot and a pair of sidewall textures for the grid. The two tread patterns are generated locally with mipmaps. The rear LEDs [cast a soft red glow](../deck/lamps.js) when braking. The renderer projects the LED triangles onto a small shared texture once for each model. It draws the glow only for nearby cars while braking. Body pitch, roll and visual wheel spin follow the simulation. Tyre marks and shadows use the wheel mounts.

## Building and checking the cars

Use Blender 5.3 with its glTF exporter and Meshopt support. Set `BLENDER` to the executable if it is outside the search path. Run the commands from the repository root. The optional `--livery` step uses the Exact checkout's Playwright Chromium to pack the racing decals into the editable Blender copies. The export itself runs in a separate Blender process with offline mode and factory settings.

```sh
bun install --frozen-lockfile
bun exact.mjs --help
bun run vendor
uv run tools/motors/build.py --draft --only formula --out artifacts/vehicle-preview
uv run tools/motors/build.py --livery
bun test tools/motors.test.js
bun tools/motors/verify.mjs
```

The source of truth is [the generator](../tools/motors/build.py). A regular build replaces the two racing GLBs and the studio scenes under `artifacts/motors/`. Save a separate copy of a Blender scene before manual edits. The Front and Chase cameras, floor and lights are for studio renders only. An isolated `--out` build writes into that folder and leaves the game files alone.

To rebuild all four original cars and the lightweight street models in isolation, use the two commands below. The current Open City Streets models have a separate build in that game's `scene/production/` directory.

```sh
uv run tools/motors/build.py --out artifacts/collection --livery
bun tools/motors/verify.mjs --collection artifacts/collection
```

The verifier compares the packaged decoder's output with a fresh uncompressed Blender export. It checks hierarchy, transforms, mounts, triangle winding, vertex colour and texture coordinates. The largest permitted change in any position component is 0.016 mm. That tolerance is small enough to keep the fine lettering and panel gaps separate. This tolerance describes the export process. Both models are fictional.
