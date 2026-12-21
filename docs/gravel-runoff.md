# What happens at full throttle in gravel?

[Formula Racer footage](https://x.com/mindblown_ai/status/2134706705782943940) · [Browser game](https://formula.mindblown.ai/) · Reviewed 2026-12-21 against Exact Racing `9fd09b4`

In the clip, follow the pedal bars from 36.7 to 37.7 seconds. The car crosses deep gravel at full throttle. Its speed falls by 74 km/h and the displayed gap to Cruz grows by 0.46 s. The exact contribution of surface, steering and the existing wing damage is unknown. The footage gives us a useful driving situation to reproduce. It cannot establish a real car's deceleration rate.

## One second on the start straight

Speeds in km/h. The first row comes from the video display at 0.2 s intervals. The other rows come from Exact Racing's Rust simulation. The only shared conditions are entry speed, elapsed time and the displayed pedal inputs.

| Run | 0 s | 0.2 s | 0.4 s | 0.6 s | 0.8 s | 1.0 s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Formula Racer video, gravel | 224 | 204 | 188 | 173 | 161 | 150 |
| Exact Formula, gravel | 224 | 226.99 | 230.08 | 233.23 | 236.42 | 239.61 |
| Exact Formula, asphalt | 224 | 229.42 | 234.55 | 239.40 | 243.99 | 248.34 |
| Exact GT, gravel | 224 | 223.26 | 222.50 | 221.74 | 221.00 | 220.26 |
| Exact GT, asphalt | 224 | 226.04 | 228.01 | 229.91 | 231.74 | 233.51 |

To repeat, initialize a single [car](../logic/src/vehicle.rs) at station 0 m, aligned with the road, at 224 / 3.6 m/s. Use gear 7 for Formula and 5 for GT. Run three offsets per class, 0 and ±10.2 m. Hold full throttle and zero steering for 240 steps of 1/240 s. Call `Car::drive` and [resolve contacts](../logic/src/contact.rs) at each step. Sample every 48 steps. Both gravel sides agreed to 0.01 km/h and every run stayed clear of kerbs and walls.

## The next handling experiment

The [surface model](../logic/src/vehicle.rs#L151) cuts available grip to 43% in gravel. The [resistance calculation](../logic/src/vehicle.rs#L265) adds a fixed 2.2 m/s² once the car's centre crosses the edge. Formula still has enough driven-axle grip to accelerate. A driver can make a substantial mistake and keep gaining speed.

Test resistance based on how many tyres are in loose material and how fast they move through it. Use the same forces for rivals. Check full-width gravel, a two-wheel excursion on each side, a clean run and a slow rejoin. At this entry speed, both cars should lose speed in deep gravel, with a smaller time loss for two wheels. Leave room to drive out under power at low speed. Preserve the clean asphalt baseline, including steering. Measure the gap at the next timing point instead of adding a fixed penalty.

## What the cockpit shot adds

At 24.9 seconds the front wing is already missing. The left wall strike is followed by a front-left puncture warning at 25.6 seconds and a front-right warning by 28.6. The steering wheel and front tyres are visible throughout. The player can see which end of the car is in trouble and what the driver is trying to do about it.

Our [contact solver](../logic/src/contact.rs) changes both cars' motion. The [camera](../deck/drive.js#L191) and [impact sound](../deck/sound.js#L68) currently get the magnitude of the hit. A useful next test is to mirror a left and right rear-quarter impact. The direction of the initial camera movement and the sound should swap sides. A replay with identical inputs should show both cars displaced from their clean trajectories a second later. This works independently of persistent damage or tyre wear.
