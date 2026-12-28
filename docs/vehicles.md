# Vehicle models

Drag across the car in the garage to rotate it. The **A** and **D** keys turn it in 22.5° steps. Once a session starts, those keys steer again. In Open City Streets, press **V** while stopped, select a model and drag the scene to look around it.

## Road cars

![The 911 GT3 at La Source in chase view](gt3-spa.jpg)

Select [Change car](choose-car.jpg) and **Road** to choose among [911 GT3](https://race.opencitystreets.com/?track=spa&car=gt3), [911 GT3 Touring](https://race.opencitystreets.com/?track=spa&car=touring), [M3 Competition](https://race.opencitystreets.com/?track=spielberg&car=m3) and [G 63](https://race.opencitystreets.com/?track=spielberg&car=g63). Both games use the same original exterior geometry. The models approximate real cars from measurements and photographs. The dashboard is shared. The two Porsches share a shell, but the Touring hides the wing in the garage, on track, in the shadow and in the ghost.

The [model](../deck/models.js) determines body dimensions, appearance and engine sound. Every Road car uses the [same performance](handling.md#road-cars), including guest cars. The [Formula car](garage.jpg) remains available. A saved [Vector GT](vector-gt.jpg) result still uses its original chassis and model. Both of those designs are fictional.

## Formula decals

Select **Change car** and **Formula**, then choose a team. The [paint and decals](../deck/team.js) use one local [sheet](../deck/formula-marks.webp) for all 11 teams. The [credits](../deck/credits.txt) list the original logo sources. The chassis and paint layouts are unofficial.

The first 11 rows follow [the constructor list](../deck/lineup.js). Each row is 128 pixels high. From left to right, the tiles hold the team badge (128 px), rear wing (512), sidepod (512), engine cover (512) and front wing endplate (384). The last row holds two 512 px tyre marks followed by eleven 88 px nose sponsors. Wide panels have their proportions set for the curved surfaces in [the model](../tools/motors/formula.py). Check both sides of the rendered car when replacing artwork. The garage reads the square badge from the same row.

## What a player loads

The picker displays small WebP images of the actual models. After changing the paint or geometry, run `bun tools/motors/thumbnails.mjs` to rebuild the three sheets. The offline mobile build excludes the guests and their images.

The [loader](../deck/cars.js) fetches a model when selected. The three new files total 1,977,436 bytes before HTTP compression. Starting a Porsche trial needs one of them. All drivers on the grid share a single decoded model. The table counts every triangle in each GLB, including hidden parts.

| Model | Bytes | Triangles | Wheelbase |
| --- | ---: | ---: | ---: |
| Porsche 911 GT3 and Touring | 715,724 | 52,888 | 2.457 m |
| BMW M3 Competition | 684,292 | 48,702 | 2.857 m |
| Mercedes-AMG G 63 | 577,420 | 36,554 | 2.890 m |
| Formula | 514,264 | 35,069 | 3.420 m |
| Vector GT | 720,560 | 52,100 | 2.720 m |

These figures exclude JavaScript, tracks, city data and audio. The [meshoptimizer decoder](../deck/meshopt-license.txt) comes with the local Three.js bundle. The [garage check](../tools/garage.mjs) tests lazy loading, retries and the camera views in a running build.

## From the driver's seat

Press **C** twice from chase view, including in a replay. The same camera button works on a phone. The [Formula wheel](formula-cockpit.jpg) carries its screen. The [GT screen](gt-cockpit.jpg) stays on the dashboard. Both read the real steering rack, engine speed, gear, pedals and velocity. Neither sends any input.

The cockpit is built locally on its first use. The outside camera and the close-up parts use the same eye position and lens. A second depth pass keeps the lower-detail shell from cutting through the hands and instruments. The [halo](../deck/cockpit.js) has a translucent centre support only from the driver's seat, so a car directly ahead stays visible.

The [mirrors](../deck/mirrors.js) crop one 512 × 128 rear view. It skips the player's body, renders at most once per 60 ms and slows to a 100 ms interval when the renderer reduces resolution below 85%. The cockpit and rear camera issue no draw calls in chase, nose or garage views.

## What moves

The [original vehicle definitions](../tools/motors/cars.py) specify metres. In the exported scene, +Y points up, +Z toward the nose and +X to the driver's left. The `Chassis` node carries the axle positions, half tracks, tyre widths, rolling radius and rear plate mount. All axle pairs are rear first. The upright steers with the front wheel. A nested hub spins the rim, disc and tyre, leaving the brake calliper fixed to the upright.

The [shared loader](../deck/vector.js) reuses geometry across cars. Only driver-specific state such as paint, brake lights and the number plate needs separate materials. Distance is measured between the two cars in the scene, so a driver lapping you keeps the same detail as a driver racing for position. An opponent over 52 m away uses one wheel mesh and drops the cockpit, driver and race lettering. Full detail returns inside 44 m so following someone near the cutoff does not switch detail every frame.

Short-range occlusion is baked into vertex colours. The [team graphics](../deck/team.js) reuse one body atlas per car on the grid and a pair of sidewall textures for the grid. The two tread patterns are generated locally with mipmaps. The rear LEDs [cast a soft red glow](../deck/lamps.js) when braking. The renderer projects the LED triangles onto a small shared texture once for each model. It draws the glow only for nearby cars while braking. Body pitch, roll and visual wheel spin follow the simulation. Tyre marks and shadows use the wheel mounts.

## Sharing the cars with Open City Streets

The city project owns the three source meshes in `scene/production/`. Open Grand Prix owns [model data](../deck/models.js), the [tyre model](../logic/src/dynamics.rs), the [transmission](../logic/src/road.rs) and the [chase camera](../deck/chase.js). Both games include copies so either project can build on its own. Set `CITY_GAME` if the city checkout is outside `../toronto-drive`.

After changing an exterior, run `bun tools/motors/garage.mjs` here to bring the exported meshes into the circuit game. After changing specifications or physics, use the following commands from the racing project. The city command compiles [a small Rust sampler](../tools/motors/pull.rs) for the wheel force tables used to plan city routes.

```sh
bun tools/motors/specs.mjs
bun tools/motors/specs.mjs --city
uv run tools/apex.py
bun tools/track.mjs
bun tools/motors/garage.mjs --check
bun tools/motors/specs.mjs --city --check
bun run test
```

Refresh the five regional city builds after updating the shared files. The city edition launchers accept `--refresh --build-only`.

## Building Formula and Vector GT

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
