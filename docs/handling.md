# Steering, braking and power in Open Grand Prix

## The current car

Each car runs on [four spinning wheels](../logic/src/chassis.rs) at 240 steps per second. The game compares the speed of each tread with the speed of the road under it. That difference is slip, and slip makes all the force. A locked brake, a spinning rear wheel and a slide all come from the same calculation.

| Part | What it does |
| --- | --- |
| Tyre curve | Grip rises to a peak, then falls towards sliding friction. Turning and braking share one limit |
| Tyre response | A tyre must roll a short distance before it takes the full side load. This is the soft first moment of a turn |
| Load | Braking, cornering, crests and downforce move weight between the four tyres. More load gives less grip per newton |
| Temperature | Sliding heats the tread, the tread heats the core and air cools both. Each tyre type has a window with full grip |
| Wear | Sliding uses up tread. A fully worn tyre keeps 90% of its grip |
| Brakes | Discs heat up and cool down. They fade above 640 °C in the road cars and above 950 °C in Formula |
| Body | Pitch, roll and heave move on springs and dampers, and carry the load to the tyres with a delay |
| Engine | It turns with the driven wheels, so wheelspin raises the revs. Closing the throttle slows the car |
| Air | A car close behind another loses drag. A car with wings also loses downforce |

A direction key requests full steering. The [steering model](../logic/src/road.rs) moves on the first tick. From centre at a steady speed, the driver takes 160 ms to reach the maximum steering rate, up from 77 ms. The wheel slows again as it approaches the requested position. At low speed the extra travel of a road car takes longer. A partial stick movement has a shorter throw. Letting go unwinds the wheel. Pressing the opposite key unwinds it quickly, then slows the hands near centre so the car enters the opposite turn progressively. The steering position and its rate both travel in the room snapshot. The cockpit and front wheels follow the angle that reaches the tyres.

The [step test](../logic/src/vehicle/grip.rs) starts a coasting car on uniform road, holds the key for 750 ms and then reverses it. The percentages below refer to available steering travel at that speed. Front tyre slip and vehicle rotation also affect the road wheel angle. The change in lateral acceleration is sampled at 60 Hz before contact. For example, the GT3 takes about 0.45 s to reach 98% travel at 50 km/h and 0.67 s at 230 km/h.

| Formula entry speed | Time to 50% | Time to 90% | Peak change in lateral acceleration |
| --- | ---: | ---: | ---: |
| 60 km/h | 233 ms | 367 ms | 61 m/s³ |
| 150 km/h | 283 ms | 450 ms | 70 m/s³ |
| 250 km/h | 367 ms | 600 ms | 91 m/s³ |

Two real drives informed the timing. The [Piastri pole lap in Spain](https://github.com/danielsaed/F1-steering-angle-model#f1-steering-angle-model) has a 10 Hz estimate from onboard video. One quick input around 13.3 s reaches roughly half of a 43° turn in 0.2 s and 90% in 0.4 s. The [nuScenes CAN bus recordings](https://github.com/nutonomy/nuscenes-devkit/blob/master/python-sdk/nuscenes/can_bus/README.md#steer-angle-feedback) supply road-car steering angles. In scene 0011, about 3.7 s into the steering channel, a 115° input takes roughly 0.41 s and 0.88 s to reach those fractions. Both examples start near centre, within 8% of the local peak. Drivers choose their own turn-in and can take much longer. These are examples of how steering develops, with no prescribed time for a full-lock key press.

Physics version 5 preserves the steering response through 80 km/h. Above that speed the steering rate increases relative to version 4, reaching an 8% increase at 160 km/h and beyond. The 160 ms buildup and the available lock at each speed stay the same. Saved position traces still play and existing records remain visible. A driver repeating the same keys can now follow a different path. Compare timed runs on matching builds. Use the same build of the grid on the server and in each browser for prediction.


### Aids

The [vehicle tests](../logic/src/vehicle/grip.rs) brake each car from 160 km/h with Standard aids and with aids off. Without ABS a full pedal locks the front wheels, so the stop is longer. A driver who eases the pedal can do better than the last column.

| Car | Standard | Off, full pedal |
| --- | ---: | ---: |
| Formula | 47.7 m | 51.1 m |
| Vector GT | 65.2 m | 78.4 m |
| 911 GT3 | 74.8 m | 91.5 m |
| 911 GT3 Touring | 78.1 m | 95.8 m |
| M3 Competition | 80.4 m | 96.5 m |
| G 63 | 102.1 m | 129.4 m |

Traction control holds the rear tyres just below peak slip at launch. With aids off, a flat throttle in the GT3 takes them to almost ten times peak slip and the car leaves the line more slowly.

### Checked against recorded driving

The [replay tool](../tools/corners.py) gives our Formula car the steering and pedals that players recorded in F1 25. It does not give our car their speed or position. The new model follows the recorded corners more closely than the previous one.

| Source | Speed error, before | Speed error, now | Turn error, before | Turn error, now |
| --- | ---: | ---: | ---: | ---: |
| Baku, 31 turns | 7.88 km/h | 6.84 km/h | 4.99° | 3.21° |
| Abu Dhabi, 39 turns | 8.38 km/h | 6.88 km/h | 7.11° | 5.00° |

Both columns are medians of the absolute error, as described [below](#replaying-player-telemetry). Our car still carries more speed at the slowest point, by 3.57 km/h at Baku and 6.88 km/h at Abu Dhabi.

### The automatic gearbox

The first telemetry screen showed the GT3 changing up and straight back down in corners. When the driver eased the throttle, the gearbox saw a light load and chose a higher gear. The reference laps had 143 such changes at Costa Aurelia, 118 at Spa and 36 at the Red Bull Ring. The gearbox now remembers the recent peak throttle while the car brakes or corners. All three laps have none.

### What later sections describe

The sections from [Original Formula and Vector GT tests](#original-formula-and-vector-gt-tests) onwards record how earlier models were found and fixed. Their figures belong to those models unless the text says otherwise. The checks they describe still run against the current car.

## Road cars

The two Porsches use the seven-speed PDK gearbox. The BMW uses the rear-drive Competition specification and eight gears. The nine-speed G 63 sends 40% of drive to the front axle. [Porsche's technical sheet](https://newsroom.porsche.com/dam/jcr%3A15fa49de-7fc3-4770-a09d-1b8bf451ddbd/PAG-992-911GT3-PDK-EN.pdf) gives the gearing and dimensions. [The Touring](https://newsroom.porsche.com/en/2021/products/porsche-911-gt3-touring-package-premiere-24794.html) has the same powertrain option. Removing its wing reduces high-speed load and changes the line and braking estimate.

These are simulated results on level, dry asphalt. Run the [vehicle tests](../logic/src/vehicle/tests.rs) with output enabled to repeat them. The linked acceleration figures set targets for a standing launch. Rolling resistance, rotating inertia, grip, shift times and the brake model are estimates. The stopping distances are game measurements.

| Car | Published 0-100 km/h | Simulated 0-100 km/h | Simulated 0-200 km/h | Simulated 100-0 km/h |
| --- | ---: | ---: | ---: | ---: |
| [Porsche 911 GT3](https://newsroom.porsche.com/dam/jcr%3Ac6103be6-b5dd-47bf-a63c-60b90049721c/Ficha%2520911%2520GT3%2520992%2520-%2520cambio%2520PDK.pdf#page=4) | 3.4 s | 3.42 s | 10.36 s | 30.97 m |
| 911 GT3 Touring | 3.4 s | 3.46 s | 10.38 s | 32.07 m |
| [BMW M3 Competition](https://www.press.bmwgroup.com/ireland/article/attachment/T0317552EN/461150#page=2) | 3.9 s | 4.13 s | 12.47 s | 32.60 m |
| [Mercedes-AMG G 63](https://media.mercedes-benz.com/en/article/037b6d2e-9ce5-4029-aa98-9f7698bd6de1) | 4.5 s | 4.57 s | 17.40 s | 41.64 m |

A steering tap starts gently and can be unwound quickly. At full throttle the [tyre solver](../logic/src/chassis.rs) splits drive between the axle contacts, limiting torque at launch when one tyre unloads. As wheel speeds diverge in a turn, the more heavily loaded tyre can take more torque. No steering command is generated from track position. To check, leave the steering centred after starting a G 63 time trial at Spielberg. The car should run up the straight and continue straight through the braking zone unless you intervene.

The [chase camera](../deck/chase.js) keeps the low framing of the [Sorpasso launch clip](https://x.com/aryagm01/status/2135087909267197980) around 12-14 seconds. The Porsche spans about a quarter of a wide screen on a straight. In a bend, the camera trails the car's heading and looks straight along the arm. The car can lean on its suspension while the horizon stays level. A portrait screen or reduced motion shortens the delay.

Try the GT3 at La Source. Watch the grandstand as you release the steering on exit. Its movement should slow to a stop without reversing. The [turn tests](../tools/motors.test.js) repeat this in both directions and check that a U-turn feels consistent across frame rates.

The road, barriers and other cars can occlude the racing line. Its forecast uses tyre capacity for simultaneous braking and turning, with a short look ahead for changes in curvature.

### Where the guide brakes

The guide answers one question: where does this driver have to press the whole brake to reach the next bend at its speed? It starts at the speed of the plan in each bend and goes backwards from there with all the force of the pedal. The turn takes its part of the tyres first. A small part of the brake stays free while the car turns, because nobody turns in without a correction. The rivals brake with a reserve of their own, so the guide no longer copies the place where they brake.

A test looks at every braking zone of all circuits. The driver keeps the throttle open, presses the whole brake at the first panel that is no longer green, or some metres after it, and then drives on along the line. The table shows in how many zones the car then stays on the road.

| Car | Braking zones | At the panel | 4 m later | 8 m later | 12 m later | 16 m later |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Formula | 88 | 99% | 96% | 93% | 66% | 32% |
| Vector GT | 93 | 100% | 100% | 98% | 87% | 56% |
| 911 GT3 | 71 | 100% | 100% | 97% | 77% | 40% |
| 911 GT3 Touring | 68 | 100% | 100% | 98% | 75% | 44% |
| M3 Competition | 67 | 100% | 100% | 100% | 85% | 55% |
| G 63 | 56 | 100% | 100% | 98% | 94% | 63% |

Eight metres are about 0.1 s at 290 km/h. The quickest place for the brake lies there, 8 to 12 m behind the first panel. In the road cars it wins about a tenth of a second in each zone, and it leaves no room for an error. The film cars give the same picture: at the panel at least 98% of the zones hold for each of them.

Run `bun run test:guide` to repeat this for all cars. `bun run test` checks that the whole brake at the panel holds in at least 99% of the zones.

### Braking in an established bend

On the Spielberg straight, the Touring could lose less speed with the brake pressed all the way than with the trigger at 95%. The front tyre model kept reducing lateral grip even when a harder squeeze could no longer increase contact force. The road cars now calculate that loss from the force at the tyre. On a saturated front tyre, the brake controller also reserves up to 7.5% of the longitudinal limit at partial pressure. The reserve falls to zero at either end of the pedal. Full-pressure stops in a straight line keep the same limit.

The [Spielberg regression](../tools/grid.test.js) accelerates the Touring to 160 km/h, holds a 39% stick input for 400 ms, then keeps turning while braking for a second. A fully squeezed trigger must leave the car moving slower than at 95%. The [pressure sweep](../logic/src/vehicle/tests.rs) includes 87,360 applications across the four road cars on flat asphalt, as well as the original Formula and Vector GT checks.

### Repeating a manual lap

Run `bun test tools/grid.test.js` after `bun run assets`. Each road car drives two laps at Spa and Spielberg on both digital and analogue controls. The [test driver](../tools/test-driver.mjs) reads the published guide, aims for 97% of its speed (on keys 93% for the racing cars at Silverstone, where five fast bends follow each other, and 90% for the film cars, which turn in quicker than a finger lets go), and varies the delay between steering corrections from one to six simulation ticks. The car must finish all six sectors without a hit or recovery. At the input samples its centre must remain within the measured track width, with no contact and less than 15° of sideslip above 8 m/s.

With a G 63 at Spa the old test driver could alternate between both steering stops on the uphill run after Raidillon. A five-tick delay reproduced the departure near 1,594 m. The test now looks half a second ahead in each road car on Grand Prix circuits and scales stick travel with speed. The grip limits, steering rack and target speed remain the same. A separate test repeats those five-tick holds.

To check a particular car in the browser, start `./play` and run `PAD=1 TRIAL=1 bun tools/driver.mjs "http://127.0.0.1:8794/?track=spa&car=g63"`. Omit `PAD=1` to use the keyboard. The same test accepts `gt3`, `touring`, `m3` and `formula`. It checks the personal best, retry and replay after the driving test.

## Original Formula and Vector GT tests

The following measurements describe the original two chassis. The current garage uses the 911 GT3 as its default road car. Older Vector GT results still play with their own model and stay separate from Porsche times. The browser turning test now uses the longer straight at Spielberg to reach the same entry speed.

## Braking mid-corner

In a Costa Aurelia time trial, hold W to 125 km/h, add D for 0.4 seconds, then tap S while keeping D down. The car should slow and keep turning right. Let go of D and the wheel should unwind. The [browser test](../tools/turning.mjs) holds S longer to catch a sudden loss of rotation. It also turns left on a partially deflected gamepad stick, coasts and applies the brake trigger.

The earlier test applied the brake first. That missed a sharp drop in yaw rate, the speed at which the nose turns, when the tyres were already loaded sideways. The outside front wheel braked hard enough to pull the nose out of the turn while the rear tyres reserved most of their grip for cornering. These are samples from the keyboard run in Chromium, with the steering held fully right and all four tyres on asphalt for the first 300 ms.

| Car | Entry speed | Initial yaw rate | 100 ms, before | 100 ms, now | Minimum over 300 ms, before | Minimum, now |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Formula | 138 km/h | 40.4°/s | 12.9°/s | 35.4°/s | 12.9°/s | 28.5°/s |
| Vector GT | 134 km/h | 25.5°/s | 10.5°/s | 21.7°/s | 9.4°/s | 17.9°/s |

The old Formula car dropped to 12.9°/s and rebounded to 30.3°/s by 300 ms with no change in steering. The new car slowed its rotation progressively over that interval. Even on a constant radius, the nose turns more slowly as speed falls.

The [brake balance](../logic/src/vehicle.rs) allows the car to unwind when the steering or grip no longer supports the turn. If the brakes would slow rotation too abruptly, the inside rear can use more of the pressure the driver requested. Only then can the outside front ease off, retaining any pressure needed to catch a slide. Both changes trade braking force against cornering force at the tyre. The controller never sets the heading, steering angle or turn rate.

In the first 300 ms the direction of travel changed by 8.4° in Formula and 4.8° in GT, up from 7.7° and 4.4°. Formula shed 18.6 km/h in that interval, down from 21.2 km/h. The GT shed 13.1 km/h, down from 14.0 km/h. Turning harder can cost braking distance. Straight stops from 200 km/h stayed at 65.72 m and 98.21 m respectively.

At high speed, releasing too much front pressure to preserve rotation can make a firmer pedal slow the car less. The controller estimates how much grip remains after braking and reduces its intervention as rear slip builds. In a Formula turn at 274 km/h, increasing the pedal from 65% to 80% used to reduce the speed lost over one second from 96.8 to 93.8 km/h at `d09ded7`. The same change now raises the speed lost from 100.4 to 103.8 km/h.

Run `bun run test:braking` to repeat the full pressure sweep across 22 cars. Entry speeds start at 55 km/h and increase in 10 km/h steps. Six steering inputs, four turn durations and two throttle settings give 22,752 starting states on dry pavement. Each state gets 20 brake applications in five percentage point increments. At 50, 300, 600, 1,000 and 2,000 ms, a firmer pedal must leave the car no more than 0.3 km/h faster than the previous step. The 455,040 runs also check rotation and sideslip.

The sweep exposed excessive weight transfer on two narrow cars. At 95 km/h with 60% steering, DJ could leave a two-second braking turn 0.53 km/h faster at 80% pedal than at 75%. Lowering the simulated centre of gravity to 0.40 m for DJ and 0.60 m for Sarge keeps more load on the inside tyres. DJ's guide reserves 32% of cornering grip for corrections. Doc Hudson carries 52% of its weight on the front axle to control sideslip in a slow, full-lock turn. These are game settings. The standard tests repeat those three manoeuvres in both directions.

The [simulation tests](../logic/src/vehicle/tests.rs) cover 480 combinations of car, speed, steering, throttle and brake pressure. They check both the nose and the direction of motion. A separate 100 ms brake tap compares holding and releasing the wheel. The test order follows the idea of [braking during an established turn](https://preview.sist.si/sist-preview/14964/718615d711fe4b12a3f53b26afcc9c3b/ISO-7975-1985.pdf#page=3). The game holds driver input constant while the steering rack can still move with speed. The [inside rear brake example in section 9.2.4](https://www.euromotor.org/pluginfile.php/1477/mod_resource/content/0/pdf_script/lecture3.pdf#page=103) informed the choice of wheel. The force limits and response times are game tuning.

## Turning as speed falls

To feel the change, start a Vector GT time trial. Accelerate on the straight, let go of W and hold S. At 45 km/h add D while still braking. Release S and keep D down briefly. The car should already be turning before the brake comes off, then tighten its arc as the front tyres regain grip.

At `f9dca9b` a driver could ask for more steering and get less turn. At low speed the front wheels could turn far past the slip angle where the tyres make their best lateral force. Part of the braking force on a turned wheel also pointed out of the corner. The [steering rack](../logic/src/vehicle.rs) now keeps small corrections direct and lets steering travel grow with the rolling direction of the outside front tyre. At a crawl the driver gets full mechanical lock. The front brakes ease pressure when their sideways force would fight the turn.

The [simulation test](../logic/src/vehicle/tests.rs) starts 35 km/h above the entry speed and begins steering about 100 ms before reaching it. The table shows how far the nose turns during the next 0.60 s under full braking in a right turn. The browser test starts steering at the entry speed, so the first part of its measurement includes the time the driver takes to move the wheel.

| Entry speed | GT before | GT now | Formula before | Formula now |
| --- | ---: | ---: | ---: | ---: |
| 45 km/h | 8.90° | 21.74° | 14.53° | 20.67° |
| 70 km/h | 13.13° | 17.13° | 12.25° | 23.24° |
| 145 km/h | 9.68° | 9.80° | 13.21° | 15.89° |

At 45 km/h, half, three-quarter and full steering used to turn the GT 15.43°, 13.31° and 8.90°. They now give 16.50°, 19.81° and 21.74°. The test sweeps 20 steering steps, five brake pressures and 17 speeds from 20 to 100 km/h in each car. It checks that increasing steering never takes away more than 0.3° of turn at the next step.

In the original low-speed steering comparison at 45 km/h, after four metres of travel under full braking and steering, the GT moved 43 cm toward the inside of the turn, up from 30 cm. Formula moved 69 cm, up from 50 cm. These are sideways displacements from the original straight ahead, integrated from the car's velocity and heading.

Holding full steering at 45 km/h and easing the brake to half gives the GT 22.43° of turn. Releasing the brake gives 24.14°. [The browser test](../tools/turning.mjs) repeats the manoeuvre using keys and a simulated gamepad, with a tolerance for input arriving between frames.

## Launching on a sloped road

At Spielberg, hold W from the back of the grid in a Vector GT. At `81aa52b` this took the car 4.83 m to the right of its starting lane in 8.93 seconds. On the revised model the car moved 0.54 m right in 9.00 seconds. Both measurements came from the [browser game](https://race.opencitystreets.com/?track=spielberg) with zero steering. The [launch test](../logic/src/circuits.rs) checks both sessions and both classes at Spa and Spielberg.

The old tyre model reduced initial cornering stiffness as much as peak force when weight came off the front wheels. On a road tilted sideways, that made the front give way too easily and turned the car downhill. The [vehicle model](../logic/src/vehicle.rs) now estimates the initial response from static axle shares, blending into the loaded tyre curve by one eighth of peak slip angle. Weight transfer uses the lateral force at the tyres, accounting for gravity on the slope. This is an approximation of [load-dependent cornering stiffness](https://research.chalmers.se/publication/513850/file/513850_Fulltext.pdf#page=192). It never reads the racing line or steers the car.

## Power on exit

The previous drive model requested nearly constant force at low speeds, then cut that request by 88% in one step during a gear change. Now each gear maps road speed to engine revs. The two cars have different torque curves, gear ratios and shift timing. Torque peaks at 76% of redline, then falls. The guide forecasts full-throttle pull through those same gears. The car also accounts for the time spent shifting and the grip left at each driven wheel.

To isolate the return to power, the [browser check](../tools/turning.mjs) accelerates to 105 km/h, brakes to the entry speed and switches straight to full throttle. The table shows average forward acceleration over two intervals, calculated from changes in speed on the straight. A smaller initial acceleration gives the driver more control over a short tap.

| Car | Entry speed | First 50 ms | Following 200 ms |
| --- | ---: | ---: | ---: |
| Vector GT | 45 km/h | 2.00 m/s² | 7.78 m/s² |
| Vector GT | 70 km/h | 2.60 m/s² | 7.88 m/s² |
| Formula | 45 km/h | 3.14 m/s² | 10.74 m/s² |
| Formula | 70 km/h | 3.94 m/s² | 11.62 m/s² |

The GT unloads up to 42% of the request over an 82 ms shift. Formula unloads up to 20% over 32 ms. Power tapers as the rear tyres run out of lateral grip. Lifting or braking cuts the request immediately. The curves are original approximations. The model has no simulated clutch pedal or torque sensor.

## Why the cars spun

The first model in `7a17f17` used hand-picked values for two fictional cars. It calculated grip for each axle and gave braking or acceleration first claim on it. Hard braking moved load forward, leaving the rear with very little grip to keep it pointed straight. Applying power while still turning could use up the rear grip again. The car could keep rotating after the driver released the steering. Our previous browser test used a short steering tap during launch and missed this.

## The same turn in the browser

Start a dry time trial at Costa Aurelia and hold W. At 190 m, press D and S together, release S after 0.66 s and D after 1.40 s. Keep W down throughout. Braking takes priority. This deliberately leaves too little space to finish the turn. The question is whether the car goes wide or spins **before** it hits anything.

[The browser test](../tools/handling.mjs) reads the angle between the nose and the actual direction of travel, computed as the absolute value of `atan2(lateral, speed)`. At 90° the car is travelling sideways. Contact ends the measurement because a wall hit can legitimately spin the car. These are individual runs in Chromium. Event delivery can move an input by a frame or two.

| Late turn | Current entry speed | Peak sideslip at `7a17f17` | Current peak |
| --- | ---: | ---: | ---: |
| Formula, keys | 227 km/h | 124.96° | 2.41° |
| Vector GT, keys | 164 km/h | 98.59° | 3.79° |
| Formula, simulated stick and triggers | 224 km/h | 156.98° | 1.91° |
| Vector GT, simulated stick and triggers | 162 km/h | 98.03° | 3.83° |

The stick run starts at 184 m and includes two stages of braking followed by two stages of acceleration. All four late attempts still ran wide into the barrier. The earlier inputs in the test kept both cars on the asphalt during the 2.2 s turn-in and release sequence on keys, simulated gamepad and touch.

The [dry handling test](../logic/src/vehicle/tests.rs) isolates the tyres from the course. It combines 14 speeds from 36 to 270 km/h, five steering demands, six pedal positions and four hold times per car. The old model crossed 45° of sideslip in 1,262 of 3,360 runs. The new one stayed below 16° in every run and settled within one second of releasing the steering. This measures a fixed set of inputs. It does not rule out a spin after contact or a loss of control off the road.

## What controls the car

The [vehicle model](../logic/src/vehicle.rs) resolves four tyre contacts at 240 Hz. Each contact sees the car's translation and rotation, steering angle, load and local surface. Steering and pedal forces share a friction circle. Braking eases at the front as turning demand builds. Rear braking and drive torque back off as the rear tyres approach their lateral limit. If the rear steps out, differential front braking opposes that rotation. This can cost speed. The calculation uses the driver's steering, chassis motion and tyres. There is no heading reset or steering toward a waypoint.

The steering rack moves progressively and unwinds faster than it winds on. Maximum travel decreases with speed. The [manual controls](../logic/src/lib.rs) never invoke the [opponent and demo driver](../logic/src/pilot.rs). The [guide](../logic/src/advice.rs) predicts speed on an open track and only draws advice. Holding W without steering reached the barrier at 6.433 s with the line visible and hidden.

The intended feel is a race car with stability, braking and traction assistance enabled. [GT7's driving options](https://www.gran-turismo.com/ie/gt7/manual/drivingoption/03) distinguish tyre aids from automatic steering. [EA's F1 25 handling notes](https://www.ea.com/games/f1/f1-25/news/f1-25-advancements-deep-dive) discuss throttle response and traction assistance. [Bosch describes individual wheel braking](https://www.bosch-mobility.com/en/solutions/braking-systems/electronic-stability-program/) for yaw control. These sources describe the goals. The tyre curves, gains and vehicle specifications here are original approximations. The ABS and traction control hold a target slip directly. There is no sensor noise and no hydraulic cycle.

## Braking and turning references

[OpenF1](https://openf1.org/docs/#car-data) provides speed and a brake switch at about 3.7 Hz. The [analysis script](../tools/telemetry.mjs) uses 2025 qualifying laps from drivers 1, 4 and 63 within 3% of their own session best. It excludes out laps and requires at least five consecutive brake-on readings with throttle at most 3%, decreasing speed, no gap over 0.5 s and a continuous drop from at least 280 to at most 120 km/h. It interpolates the speed crossings and integrates the speed between them.

I set Formula braking strength using Monza, Spielberg, Montréal and Sakhir. I then checked Yas Marina and Shanghai without changing the settings. The values in parentheses cover the middle half of events. Both rows use the same events. Samples include real turns and gradients, and the switch cannot tell us how hard the drivers pressed.

| Speed range | Calibration, 60 events | Held out, 31 events | Formula, level straight |
| --- | ---: | ---: | ---: |
| 260 to 140 km/h | 1.013 s (0.949 to 1.117) | 0.949 s (0.897 to 1.010) | 1.008 s over 54.20 m |
| 280 to 120 km/h | 1.462 s (1.345 to 1.763) | 1.353 s (1.266 to 1.402) | 1.361 s over 71.41 m |

I checked acceleration with the revised torque curves. From the same sessions, the script selects strictly increasing speed, at least 97% throttle, no braking and [DRS readings](https://openf1.org/docs/#car-data) of 0, 1 or 8. These exclude known rear-wing openings because our car has a fixed wing. The sample size changes with the speed range.

| Speed range | First four sessions, median | Last two sessions, median | Formula, level straight |
| --- | ---: | ---: | ---: |
| 150 to 250 km/h | 3.202 s (50 runs) | 3.121 s (43 runs) | 3.177 s |
| 200 to 280 km/h | 3.824 s (39 runs) | 4.279 s (33 runs) | 3.711 s |

The upper range shows the limits of this comparison. Formula accelerated about half a second faster than the second group's median. The model has one power and drag setup for every lap. The observations come from different circuits, wing setups and corner exits.

For Vector GT, [AUTO BILD's dry tyre test](https://www.autobild.de/produkttests/sommerreifen-test-2024-semislicks-in-275-30-zr20-und-335-30-zr21-25884421.html) measured a 911 GT3 RS on Goodyear Eagle F1 SuperSport RS tyres. Its best stops took 26.79 m from 100 km/h and 98.03 m from 200 km/h. I used these as targets. The simulated GT took 26.92 m and 98.21 m. Different tyres and conditions would change both.

A separate test checks that steering can still use the grip. With full steering, no pedal and a second of tarmac, peak lateral acceleration was 1.37 g and 1.47 g for GT entries at 84 and 136 km/h, and 5.00 g for Formula entering at 290 km/h. The GT reached half its initial grip in 213 to 238 ms and Formula in 192 ms. These are simulation times. [MotorTrend's Road America corner data](https://www.motortrend.com/reviews/2023-porsche-911-gt3-rs-vs-gt3-cup-race-car-comparison-test) and [Mercedes' Suzuka example](https://www.mercedesamgf1.com/news/g-force-and-formula-one-explained) give a scale for the loads. The manoeuvres and circuits differ.

## Replaying player telemetry

The [optional replay](../tools/corners.py) puts our car on a flat, dry surface without barriers. It sets the entry speed once, then interpolates steering and pedal requests at 240 Hz. Our steering rate, speed-dependent lock, brake limits and grip still apply. The car never receives the recorded positions or later speeds. The samples contain wheel angles. They cannot tell us how a game translates stick movement to steering.

### Formula

[PyFy's F1 25 example sessions](https://pyfytelemetryf1.github.io/demo/) contain 20 samples per turn. I kept complete, valid flying laps without pit stops, damage, safety cars or flashbacks. Turns needed a nearly straight entry above 120 km/h, at least 40% braking, a return to at least 20% throttle and at least 30° of direction change. I excluded recorded collisions, penalties, cuts and gaps over half a second. The [CSV definitions](https://pyfytelemetryf1.github.io/demo/csv-format/) give the assist settings, times, angles and units.

At first, half pedal always requested half the current grip limit. As downforce fell, the brakes released too quickly. In the Baku sample, Formula's minimum speed was a median 13.8 km/h too high even after the original spin fix. Light pressure now works against brake hardware capacity and blends toward the grip limit as pedal travel increases. Light braking also leaves more steering response at the front. The guide and opponents invert this same pressure curve. Full braking distances stayed the same.

| Source | Turns | Median minimum speed difference | Median absolute minimum speed error | Median absolute turn error | Peak simulated sideslip |
| --- | ---: | ---: | ---: | ---: | ---: |
| Baku, medium traction control and ABS | 31 | +4.54 km/h | 7.88 km/h | 4.99° | 1.56° |
| Abu Dhabi, both off | 39 | +8.38 km/h | 8.38 km/h | 7.11° | 2.38° |

Positive speed differences mean our car stayed faster. Turn error measures the difference in total change of direction from successive displacement vectors at the recorded sampling times. The requested angle exceeded our speed-dependent steering limit for a median 14.8% of each Baku turn and 22.5% in Abu Dhabi. Both samples informed the development work. These are comparisons across different cars, surfaces, gradients and setups.

### Road cars and Vector GT

Ricardo Queiroz's [GT7 Telemetry, Porsche 962 C at Trial Mountain](https://huggingface.co/datasets/rpqueiroz/gt7-trial-mountain-962c) documents 15 laps at 60 Hz. The author's contribution is [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The prototype has different performance from Vector GT, so this is a stability check only. I used the mean of the two reported front angles as a steering request in radians and the difference between throttle and brake as pedal input.

The test selects six seconds from a brake application above 120 km/h, requiring a turn, a return to power, consecutive frames and paved surfaces. Across 72 non-overlapping sequences, the largest simulated sideslip was 4.19°. Steering requests exceeded the speed-dependent lock for a median 43.9% of each sequence. The same controls also run on each road car. The replay skips entries above that car's top speed and leaves the recorded timing intact. The table reports the largest sideslip across the eligible runs and the median percentage of each run where the driver requested more steering than the rack could deliver at speed.

| Car | Six-second runs | Peak sideslip | Steering at the limit |
| --- | ---: | ---: | ---: |
| 911 GT3 | 72 | 4.90° | 48.6% |
| 911 GT3 Touring | 72 | 5.34° | 49.1% |
| M3 Competition | 56 | 4.60° | 46.7% |
| G 63 | 30 | 5.48° | 46.5% |

The entries range from about 174 to 266 km/h. The original car is a racing prototype and the sampled corners differ between rows. The results check whether the cars stay controllable when the inputs reach the limits. They cannot establish equivalent lap times, steering feel or grip.

### Running the comparisons

Run `bun run test` first to prepare the SDK workspace. The replay is excluded from the default suite because it requires external data. The first command downloads the PyFy sample CSVs, or accepts `--pyfy <directory>` for local copies. The other two commands use a pinned version of the GT7 dataset outside the repository. Neither dataset ships with the game.

```sh
uv run tools/corners.py
hf download rpqueiroz/gt7-trial-mountain-962c --repo-type dataset --revision a2e0709efc751904552890bf8398f3090763c8da --include 'data/laps/lap_0*.parquet' --local-dir "$TMPDIR/exact-gt7"
uv run --with pyarrow tools/corners.py --gt7 "$TMPDIR/exact-gt7/data/laps"
```

## Repeat the checks

Run `bun run test` for the simulation. With `./play` running, use `bun run test:handling` for the first corner and low-speed checks, `bun run test:pad` for two gamepad races or `bun run test:drive` for the full browser suite. Set `SHOTS` to a directory to keep frames and telemetry. `bun tools/telemetry.mjs` downloads the historical OpenF1 sample separately. The game and tests run without this data.

The [external test driver](../tools/driver.mjs) reads the track and telemetry and sends ordinary browser input. It runs two laps with each car, on keyboard at 72% and 90% of the guide speed and on simulated gamepad at 90% with the guide hidden. It gives way to a car ahead in its lane and does not steer around it. The test checks for a finish, all six sectors and peak sampled sideslip below 15° while moving faster than 8 m/s. It allows one counted hit in traffic. A light rub can change a car's velocity without meeting the [hit counter's threshold](../logic/src/contact.rs) of 1 m/s. The driver also reports the largest sampled impact so a finish with zero counted hits need not mean a clean race.

In one Formula run, an inside rival unwound its steering while the player was still alongside. In a GT run, a pursuing car clipped the player's rear corner as the two converged on a bend. The [rivals](../logic/src/pilot.rs) now allow for their own braking ability when following, slow earlier for a tighter inside turn and hold that arc until clear. They can only steer, accelerate or brake. The standard tests replay both situations. [Deliberate collisions](../tools/manual.mjs) still change both vehicles' speed and rotation. In one rear hit the Formula car slowed from 195 to 184 km/h and the other accelerated from 188 to 195 km/h.

After `bun run test`, run `bun run test:traffic` to repeat the [timing sweep](../logic/src/contact/traffic.rs). It runs the simulation on Costa Aurelia directly with digital inputs. The Formula car aims for 72% of the guide speed and the other cars for 85%. Each run uses a different repeatable sequence of five to nine ticks between decisions, about 83 to 150 ms. The test driver can see the course and its own car. It cannot see the opponents. The simulation samples sideslip every tick above 8 m/s, including after impacts.

| Car | Races finished | Races with any contact | Of those, races with a counted hit | Peak sideslip |
| --- | ---: | ---: | ---: | ---: |
| Formula | 512 of 512 | 8 | 2 | 7.65° |
| Vector GT | 512 of 512 | 3 | 0 | 5.49° |
| 911 GT3 | 512 of 512 | 0 | 0 | 4.12° |
| 911 GT3 Touring | 512 of 512 | 1 | 0 | 4.24° |
| M3 Competition | 512 of 512 | 2 | 0 | 5.26° |
| G 63 | 512 of 512 | 0 | 0 | 6.01° |

These figures belong to the current car and to the solved lines of Costa Aurelia. The first model of the car had contact in 47 of the 3,072 races and a counted hit in 19. The sweep leaves out the film cars. In some of them this driver, who cannot see, runs into the queue at the first bend and slides.

In Formula run 94 a rival tried to pass on the inside as the driver braked and turned left. The [opponent controller](../logic/src/pilot.rs) now estimates closing speed 200 ms ahead and leaves more space while cornering behind a slowing car. This change only affects computer drivers. The contact solver still handles a collision if the cars meet.

All 3,072 races in this sweep used variations of one programmed driving strategy. They measure sensitivity to timing and other cars. They cannot predict how often a person will spin.

For a faster solo check, `bun run test:limit` targets 97% of the guide speed on keyboard and simulated gamepad at Costa Aurelia. The markers are hidden during gamepad runs. The external driver can still read the speed profile. Both classes must stay within 7.5 m of the centreline with no contact over two laps. The [Grand Prix checks](circuits.md) use the measured width at each station.

The four original runs completed both laps with no contact. These peak values were sampled about 116 ms apart. Current browser runs use the 911 GT3 in place of the archived Vector GT.

| Input | Car | Speed | Sideslip | Distance from centreline |
| --- | --- | ---: | ---: | ---: |
| Keyboard | Formula | 264 km/h | 4.32° | 4.03 m |
| Keyboard | Vector GT | 205 km/h | 4.86° | 4.14 m |
| Simulated gamepad | Formula | 256 km/h | 1.88° | 4.42 m |
| Simulated gamepad | Vector GT | 197 km/h | 3.25° | 4.12 m |

The initial keyboard driver released steering early and ran onto the kerb near 775 m. In a repeat that continued through the kerb, the centre of the Formula car reached 7.83 m from the centreline. It recovered with no contact or gravel and peaked at 4.5° of sideslip over two laps. The 90% and 97% keyboard tests now use a shorter look ahead and hold the key until the car reaches the requested turning rate. This changes the timing of the test's key presses only.

These checks establish how the simulation responds to specific inputs. They cannot establish the feel of a physical controller, pedal set, force feedback wheel or another game's steering. No side-by-side human driving comparison has been made.
