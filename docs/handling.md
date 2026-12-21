# Why the cars spun

The first model in `7a17f17` used hand-picked values for two fictional cars. It calculated grip for each axle and gave braking or acceleration first claim on it. Hard braking moved load forward, leaving the rear with very little grip to keep it pointed straight. Applying power while still turning could use up the rear grip again. The car could keep rotating after the driver released the steering. Our previous browser test used a short steering tap during launch and missed this.

## The same turn in the browser

Start a dry time trial and hold W. At 190 m, press D and S together, release S after 0.66 s and D after 1.40 s. Keep W down throughout. Braking takes priority. This deliberately leaves too little space to finish the turn. The question is whether the car goes wide or spins **before** it hits anything.

[The browser test](../tools/handling.mjs) reads the angle between the nose and the actual direction of travel, computed as the absolute value of `atan2(lateral, speed)`. At 90° the car is travelling sideways. Contact ends the measurement because a wall hit can legitimately spin the car. These are individual runs in Chromium. Event delivery can move an input by a frame or two.

| Late turn | Entry speed | Peak sideslip at `7a17f17` | Peak after the change |
| --- | ---: | ---: | ---: |
| Formula, keys | 227 km/h | 125.0° | 2.3° |
| Vector GT, keys | 185 km/h | 98.6° | 4.0° |
| Formula, simulated stick and triggers | 225 km/h | 157.0° | 1.6° |
| Vector GT, simulated stick and triggers | 183 km/h | 98.0° | 3.0° |

The stick run starts at 184 m and includes two stages of braking followed by two stages of acceleration. All four late attempts still ran wide into the barrier. The earlier inputs in the test kept both cars on the asphalt during the 2.2 s turn-in and release sequence on keys, simulated gamepad and touch.

The [dry handling test](../logic/src/vehicle/tests.rs) isolates the tyres from the course. It combines 14 speeds from 36 to 270 km/h, five steering demands, six pedal positions and four hold times per car. The old model crossed 45° of sideslip in 1,262 of 3,360 runs. The new one stayed below 16° in every run and settled within one second of releasing the steering. This measures a fixed set of inputs. It does not rule out a spin after contact or a loss of control off the road.

## What controls the car

The [vehicle model](../logic/src/vehicle.rs) resolves four tyre contacts at 240 Hz. Each contact sees the car's translation and rotation, steering angle, load and local surface. Steering and pedal forces share a friction circle. Braking eases at the front as turning demand builds. Rear braking and drive torque back off as the rear tyres approach their lateral limit. If the rear steps out, differential front braking opposes that rotation. This can cost speed. The calculation uses the driver's steering, chassis motion and tyres. There is no heading reset or steering toward a waypoint.

The steering rack moves progressively and unwinds faster than it winds on. Maximum travel decreases with speed. The [manual controls](../logic/src/lib.rs) never invoke the [opponent and demo driver](../logic/src/pilot.rs). The [guide](../logic/src/advice.rs) predicts speed on an open track and only draws advice. Holding W without steering reached the barrier at 6.383 s with the line visible and hidden.

The intended feel is a race car with stability, braking and traction assistance enabled. [GT7's driving options](https://www.gran-turismo.com/ie/gt7/manual/drivingoption/03) distinguish tyre aids from automatic steering. [EA's F1 25 handling notes](https://www.ea.com/games/f1/f1-25/news/f1-25-advancements-deep-dive) discuss throttle response and traction assistance. [Bosch describes individual wheel braking](https://www.bosch-mobility.com/en/solutions/braking-systems/electronic-stability-program/) for yaw control. These sources describe the goals. The tyre curves, gains and vehicle specifications here are original approximations. There is no wheel-speed sensor simulation, hydraulic ABS cycle, differential model or tyre temperature.

## Braking and turning references

[OpenF1](https://openf1.org/docs/#car-data) provides speed and a brake switch at about 3.7 Hz. The [analysis script](../tools/telemetry.mjs) uses 2025 qualifying laps from drivers 1, 4 and 63 within 3% of their own session best. It excludes out laps and requires at least five consecutive brake-on readings with throttle at most 3%, decreasing speed, no gap over 0.5 s and a continuous drop from at least 280 to at most 120 km/h. It interpolates the speed crossings and integrates the speed between them.

I set Formula braking strength using Monza, Spielberg, Montréal and Sakhir. I then checked Yas Marina and Shanghai without changing the settings. The values in parentheses cover the middle half of events. Both rows use the same events. Samples include real turns and gradients, and the switch cannot tell us how hard the drivers pressed.

| Speed range | Calibration, 60 events | Held out, 31 events | Formula, level straight |
| --- | ---: | ---: | ---: |
| 260 to 140 km/h | 1.013 s (0.949 to 1.117) | 0.949 s (0.897 to 1.010) | 1.008 s over 54.20 m |
| 280 to 120 km/h | 1.462 s (1.345 to 1.763) | 1.353 s (1.266 to 1.402) | 1.361 s over 71.41 m |

I also checked acceleration without retuning the engine. From the same sessions, the script selects strictly increasing speed, at least 97% throttle, no braking and [DRS readings](https://openf1.org/docs/#car-data) of 0, 1 or 8. These exclude known rear-wing openings because our car has a fixed wing. The sample size changes with the speed range.

| Speed range | First four sessions, median | Last two sessions, median | Formula, level straight |
| --- | ---: | ---: | ---: |
| 150 to 250 km/h | 3.202 s (50 runs) | 3.121 s (43 runs) | 3.155 s |
| 200 to 280 km/h | 3.824 s (39 runs) | 4.279 s (33 runs) | 3.750 s |

The upper range shows the limits of this comparison. Formula accelerated about half a second faster than the second group's median. The model has one power and drag setup for every lap. The observations come from different circuits, wing setups and corner exits.

For Vector GT, [AUTO BILD's dry tyre test](https://www.autobild.de/produkttests/sommerreifen-test-2024-semislicks-in-275-30-zr20-und-335-30-zr21-25884421.html) measured a 911 GT3 RS on Goodyear Eagle F1 SuperSport RS tyres. Its best stops took 26.79 m from 100 km/h and 98.03 m from 200 km/h. I used these as targets. The simulated GT took 26.92 m and 98.21 m. Different tyres and conditions would change both.

A separate test checks that steering can still use the grip. With full steering, no pedal and a second of tarmac, peak lateral acceleration was 1.36 g and 1.46 g for GT entries at 84 and 136 km/h, and 5.00 g for Formula entering at 290 km/h. The GT reached half its initial grip in 213 to 242 ms and Formula in 192 ms. These are simulation times. [MotorTrend's Road America corner data](https://www.motortrend.com/reviews/2023-porsche-911-gt3-rs-vs-gt3-cup-race-car-comparison-test) and [Mercedes' Suzuka example](https://www.mercedesamgf1.com/news/g-force-and-formula-one-explained) give a scale for the loads. The manoeuvres and circuits differ.

## Repeat the checks

Run `bun run test` for the simulation. With `./play` running, use `bun run test:handling` for the first turn, `bun run test:pad` for two gamepad races or `bun run test:drive` for the full browser suite. Set `SHOTS` to a directory to keep frames and first-turn telemetry. `bun tools/telemetry.mjs` downloads the historical OpenF1 sample separately. The game and tests run without this data.

The [external test driver](../tools/driver.mjs) reads the track and telemetry and sends ordinary browser input. Across two laps per race, four keyboard races and two simulated gamepad races finished without contact. At 90% of the guide speed the driver adjusted its inputs about every 116 ms. It also ran with the guide hidden on gamepad. Separate [deliberate collisions](../tools/manual.mjs) changed both vehicles' speed and rotation.

For a faster solo check, `bun run test:limit` targets 97% of the guide speed on keyboard and simulated gamepad. The markers are hidden during gamepad runs. The external driver can still read the speed profile. Both classes must stay within 7.5 m of the centreline with no contact over two laps.

All four runs completed both laps with no contact. These are peak values at the driver's sampling times, about 116 ms apart.

| Input | Car | Speed | Sideslip | Distance from centreline |
| --- | --- | ---: | ---: | ---: |
| Keyboard | Formula | 264 km/h | 5.20° | 4.43 m |
| Keyboard | Vector GT | 208 km/h | 3.84° | 3.65 m |
| Simulated gamepad | Formula | 256 km/h | 1.77° | 4.33 m |
| Simulated gamepad | Vector GT | 199 km/h | 3.15° | 3.85 m |

The initial keyboard driver released steering early and ran onto the kerb near 775 m. In a repeat that continued through the kerb, the centre of the Formula car reached 7.83 m from the centreline. It recovered with no contact or gravel and peaked at 4.5° of sideslip over two laps. The faster keyboard test now holds the key until the car reaches the requested turning rate. This changes the timing of the test's key presses only.

These checks establish how the simulation responds to specific inputs. They cannot establish the feel of a physical controller, pedal set, force feedback wheel or another game's steering. No side-by-side human driving comparison has been made.
