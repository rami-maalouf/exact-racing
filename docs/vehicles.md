# Vehicle models

Drag across the car in the garage to rotate it. The **A** and **D** keys turn it in 22.5° steps. Once a session starts, those keys steer again. In Open City Streets, press **V** while stopped, select a model and drag the scene to look around it.

![Vector GT at Spa, rendered by the game](vector-gt.jpg)

The [Formula car](garage.jpg) has a multi-element front wing, a floor with a cutaway under each sidepod, exposed suspension, a halo and a helmeted driver. Its rear slicks are wider than the fronts. The [nose view at 216 km/h](formula-nose.jpg) shows the front wishbones entering the bodywork. The GT has a front splitter, ventilated bonnet, raised rear wing, rear diffuser and visible discs and callipers. The wing comes off for the street version in Open City Streets.

Both designs are fictional. The [FIA's open-wheel illustrations](https://www.fia.com/news/new-era-competition-fia-showcases-future-focused-formula-1-regulations-2026-and-beyond) and [Porsche's photos of track aero](https://newsroom.porsche.com/en/2022/products/porsche-911-gt3-rs-world-premiere-29177.html) were visual references for the airflow openings, wings and cooling details. The geometry, team graphics and rigs are original. Changing an exterior does not change the [physics or collision hull](../README.md#checks-and-limits).

## What a player loads

Each row gives the GLB size in bytes before HTTP compression and the triangle count with all parts included. The sedan and crossover each carry a separate traffic mesh in the same file. The renderer uses that mesh for background vehicles, so it never draws the detailed cabin and the traffic copy on top of one another.

| Model | Desktop bytes | Triangles | City mobile bytes | Triangles |
| --- | ---: | ---: | ---: | ---: |
| Formula | 506,440 | 34,693 | | |
| Vector GT and Vector R | 720,560 | 52,100 | 451,332 | 28,664 |
| Avenue S | 652,356 | 46,728 | 397,632 | 24,380 |
| Highland | 669,992 | 47,528 | 412,388 | 25,108 |

Racing uses the first two models on both desktop and touch devices. The full set is 1,227,000 bytes. City editions load the last three in one resolution, 2,042,908 bytes on desktop or 1,261,352 on mobile. These figures exclude the renderer, tracks, city data and audio. The [meshoptimizer decoder](../deck/meshopt-license.txt) comes with the local Three.js bundle.

## What moves

The [vehicle definitions](../tools/motors/cars.py) specify metres. In the exported scene, +Y points up, +Z toward the nose and +X to the driver's left. The `Chassis` node carries the axle positions, half tracks, tyre widths, rolling radius and rear plate mount. All axle pairs are rear first. The upright steers with the front wheel. A nested hub spins the rim, disc and tyre, leaving the brake calliper fixed to the upright.

The [shared loader](../deck/vector.js) reuses geometry across cars. Only driver-specific state such as paint, brake lights and the number plate needs separate materials. An opponent over 52 m away uses one wheel mesh and drops the cockpit, driver and race lettering. Full detail returns inside 44 m so following someone near the cutoff does not switch detail every frame.

Short-range occlusion is baked into vertex colours. The [team graphics](../deck/team.js) reuse one body atlas per starting slot and a pair of sidewall textures for the grid. The two tread patterns are generated locally with mipmaps. Body pitch, roll and visual wheel spin follow the simulation. Tyre marks and shadows use the wheel mounts.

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

To refresh the city games as well, pass their checkout to both commands. The full build copies the shared rig and GT, then produces the two city models and all three mobile versions. Rebuild each game's web package afterwards.

```sh
uv run tools/motors/build.py --city ../toronto-drive --livery
bun tools/motors/verify.mjs --city ../toronto-drive
```

The verifier compares the packaged decoder's output with a fresh uncompressed Blender export. It checks hierarchy, transforms, mounts, triangle winding, vertex colour and texture coordinates. The largest permitted change in any position component is 0.016 mm. That tolerance is small enough to keep the fine lettering and panel gaps separate. This tolerance describes the export process. Both models are fictional.
