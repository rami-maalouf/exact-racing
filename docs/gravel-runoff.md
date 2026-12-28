# What happens at full throttle in gravel?

[Formula Racer footage](https://x.com/mindblown_ai/status/2134706705782943940) · [Browser game](https://formula.mindblown.ai/) · Reviewed and retested 2026-12-21

In the clip, follow the pedal bars from 36.7 to 37.7 seconds. The car crosses deep gravel at full throttle. Its speed falls by 74 km/h and the displayed gap to Cruz grows by 0.46 s. The exact contribution of surface, steering and the existing wing damage is unknown. The footage gives us a useful driving situation to reproduce. It cannot establish a real car's deceleration rate.

## One second on Costa Aurelia's start straight

The offsets below are specific to the coastal circuit. At [Spa and Spielberg](circuits.md), the car samples each wheel against the kerb, paved area and loose surface on that side of the road at its current position.

Speeds in km/h. The first row comes from the video display at 0.2 s intervals. The other rows come from Open Grand Prix's Rust simulation. The only shared conditions are entry speed, elapsed time and the displayed pedal inputs.

| Run | 0 s | 0.2 s | 0.4 s | 0.6 s | 0.8 s | 1.0 s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Formula Racer video, gravel | 224 | 204 | 188 | 173 | 161 | 150 |
| Formula, old gravel at `9fd09b4` | 224 | 226.99 | 230.08 | 233.23 | 236.42 | 239.61 |
| Formula, four tyres in gravel | 224 | 216.46 | 209.60 | 203.22 | 197.28 | 191.75 |
| Exact Formula, asphalt | 224 | 228.21 | 232.77 | 237.21 | 241.52 | 245.69 |
| GT, old gravel at `9fd09b4` | 224 | 223.26 | 222.50 | 221.74 | 221.00 | 220.26 |
| GT, four tyres in gravel | 224 | 214.18 | 205.11 | 196.81 | 189.21 | 182.22 |
| Exact GT, asphalt | 224 | 225.81 | 227.78 | 229.68 | 231.50 | 233.24 |

The [regression test](../logic/src/vehicle/tests.rs) starts a single car at station 0 m, aligned with the road at 224 km/h in gear 7 for Formula or 5 for GT. It holds full throttle and zero steering for 240 steps of 1/240 s, [resolving contacts](../logic/src/contact.rs) each step. The table samples every 48 steps. The old model classified the whole car by its centre at ±10.2 m. The new offsets are 0 m, ±8.75 m and ±10.64 m. The last puts all four tyres in gravel. No run struck the wall during the measurement.

## Time lost to the surface

The old fixed resistance let the Formula car accelerate in gravel. The [tyre model](../logic/src/vehicle.rs) samples the surface at each wheel and adds resistance that increases with speed and the amount of the car in gravel. The same rules apply to rivals. After one second, a car starting with two wheels off was still going about 217 km/h in Formula and 201 km/h in GT. The slight bend makes the two sides differ.

At a test gate 50 m down the straight, the loss comes from the car's motion. The race clock adds no penalty. A separate check starts at rest in gravel on both sides and requires both classes to steer back onto the road under power without a wall hit.

| Elapsed time to 50 m | Asphalt | Two tyres off, left / right | Four tyres off, left / right |
| --- | ---: | ---: | ---: |
| Formula | 0.774 s | 0.813 / 0.814 s | 0.861 / 0.863 s |
| Vector GT | 0.790 s | 0.841 / 0.842 s | 0.882 / 0.884 s |

## What the cockpit shot adds

At 24.9 seconds the front wing is already missing. The left wall strike is followed by a front-left puncture warning at 25.6 seconds and a front-right warning by 28.6. The steering wheel and front tyres are visible throughout. The player can see which end of the car is in trouble and what the driver is trying to do about it.

Our [contact solver](../logic/src/contact.rs) changes both cars' motion. The [camera](../deck/follow.js) gets the magnitude and the direction of the hit, and the [impact sound](../deck/sound/body.js) its magnitude. A useful next test is to mirror a left and right rear-quarter impact. The direction of the initial camera movement and the sound should swap sides. A replay with identical inputs should show both cars displaced from their clean trajectories a second later. This works independently of persistent damage or tyre wear.
