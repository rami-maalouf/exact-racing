# The rivals in Open Grand Prix

Before a race you choose Rookie, Club, Pro or Elite rivals. Club is chosen on your first visit, and the garage keeps your choice for the next one. The choice changes the drivers. It does not change their cars. A rival has the same engine, tyres, brakes and weight as you, and can only steer, accelerate and brake. No level speeds the rivals up when they fall behind, and none slows them down when they lead.

A slower car would be the simple way to make an easy level. Then you would pass everybody on the straights, and you would learn nothing about the bends. Here a Rookie accelerates out of a bend with a full throttle, as you do. You catch them where good drivers are quicker: on the brakes, in the bend and at its exit.

## What each driver does

The [levels](../logic/src/level.rs) change four things that a person also learns one after the other. The first three belong to the plan that a driver makes of the lap. The [line planner](../logic/src/line.rs) works them out before the race.

| Rivals | Width of the road that they use | Speed in a bend | Braking | Mistakes |
| --- | ---: | ---: | ---: | --- |
| Rookie | 70% of the racing line | 83% | 55% of the grip | About one in every 500 m |
| Club | 85% | 93% | 75% | Just as often, but half as large |
| Pro | all | all | all | None |
| Elite | all | all | all | None |

A mistake costs a driver up to 7% of the planned speed and carries the car up to 1.4 m to the outside of the bend. It comes and goes over 170 m. The places depend on the driver and on the distance since the start. So two races at the same level are alike, but the second lap is not like the first.

The rivals of a grid also differ from each other. At Rookie, Club and Pro the first one aims for 98.2% of the planned speed, the one in the middle for 96.3% and the last one for 94.4%. The others stand between them in equal steps, so 19 rivals cover the same range as three.

For Elite rivals the three numbers are 100%, 99% and 98%. The first one drives like the reference driver of the [lap screen](telemetry.md). In the first 300 m after the line Elite drivers are as careful as Pro drivers, because all cars arrive at the first bend together. They reach their own pace after 600 m. We did not make anybody faster than that. At 102% this driver leaves the road or touches a wall on several circuits.

## Racing in traffic

On every level, a rival who draws alongside on a straight holds their lane while there is room. A faster driver catching you from behind can pull out early, check the passing lane and accelerate once their car clears yours. At Monaco the pack falls into single file before the tightest bends. A driver already alongside still gets room.

After a spin, a rival can reverse away from another car as well as a wall. Drivers in the queue brake and check behind them before backing up to give the car ahead room to turn. If you stay stopped, they steer around you where there is space. The cars use the same steering, brakes and reverse gear throughout.

## How far apart the levels are

We let the three rivals of a grid of four cars drive two laps alone with the six racing cars on all twelve circuits. The table shows the mean time compared with the reference driver.

| Rivals | First | Second | Third |
| --- | ---: | ---: | ---: |
| Rookie | +18.7% | +21.0% | +23.4% |
| Club | +7.8% | +9.8% | +12.0% |
| Pro | +1.6% | +3.4% | +5.5% |
| Elite | +0.1% | +1.0% | +2.0% |

On a lap of 100 s the first Rookie needs 119 s, the first Club driver 108 s and the first Pro driver 102 s. The steps become smaller towards the top, because the last seconds are the hardest ones to find.

Then we put five computer drivers in the place of the player, at the back of a grid of four cars. They differ only in pace. The table shows their mean place in 72 races for each cell.

| Pace of the player, alone | Rookie | Club | Pro | Elite |
| --- | ---: | ---: | ---: | ---: |
| 27.6% behind the reference | 4.0 | 4.0 | 4.0 | 4.0 |
| 17.1% behind | 3.8 | 4.0 | 4.0 | 4.0 |
| 9.4% behind | 2.4 | 4.0 | 4.0 | 4.0 |
| 3.8% behind | 1.7 | 3.2 | 3.4 | 3.5 |
| As fast as the reference | 1.6 | 2.8 | 3.0 | 3.2 |

A person who dares more on the brakes can finish farther ahead. The table shows the order of the levels. It does not predict your result.

We also counted races in which at least one rival left the road or hit something. That happened in 4 of 360 races against Pro rivals and 3 of 360 against Elite. The Rookie and Club fields completed all 360 races each without a fault. Alone, no rival made a fault at any level.

Run `bun run test:rivals` to repeat all of this. It takes about two minutes. `bun run test` checks the order of the levels with one car on each circuit.

## The size of the grid

In the garage you also choose how many cars race, from 2 to 20, and the place where you start. The usual race has 20 cars, and you start last. The cars drive in teams of two. The other car of your team stands beside you and has the colour of your car.

On most circuits the last place on a grid of 20 is 128 m behind the last place on a grid of four. So each place on the grid has its own personal best and its own ghost. Races from before there was a choice began on place 4.

## The finish screen

After a win the finish screen offers the next level, and after a place in the last quarter the one below. Personal bests and ghosts belong to a circuit, a car, a session and a place on the grid. They do not depend on the rivals. Race history names the rivals of each race, and the CSV export has a column for them. Races from before there was a choice do not name any.

Private rooms can mix computer drivers of different levels. In a time trial you are alone.
