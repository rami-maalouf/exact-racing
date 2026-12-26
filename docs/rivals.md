# The rivals in Exact Racing

Before a race you choose Rookie, Club, Pro or Elite rivals. The choice changes the three drivers. It does not change their cars. A rival has the same engine, tyres, brakes and weight as you, and can only steer, accelerate and brake. No level speeds the rivals up when they fall behind, and none slows them down when they lead.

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

The three rivals of a grid also differ from each other. At Rookie, Club and Pro they aim for 98.2%, 96.3% and 94.4% of the planned speed. The Pro rivals are the rivals that the game had before there was a choice, and every number of their races is the same as before.

Elite rivals aim for 100%, 99% and 98%. The first one drives like the reference driver of the [lap screen](telemetry.md). In the first 300 m after the line Elite drivers are as careful as Pro drivers, because four cars arrive at the first bend together. They reach their own pace after 600 m. We did not make anybody faster than that. At 102% this driver leaves the road or touches a wall on several circuits.

## How far apart the levels are

We let each rival drive two laps alone with all six cars on all twelve circuits. The table shows the mean time compared with the reference driver.

| Rivals | First | Second | Third |
| --- | ---: | ---: | ---: |
| Rookie | +18.3% | +20.5% | +23.0% |
| Club | +7.6% | +9.7% | +11.9% |
| Pro | +1.6% | +3.5% | +5.5% |
| Elite | +0.1% | +1.0% | +2.0% |

On a lap of 100 s the first Rookie needs 118 s, the first Club driver 108 s and the first Pro driver 102 s. The steps become smaller towards the top, because the last seconds are the hardest ones to find.

Then we put five computer drivers in the place of the player, at the back of the grid. They differ only in pace. The table shows their mean place in 72 races for each cell.

| Pace of the player, alone | Rookie | Club | Pro | Elite |
| --- | ---: | ---: | ---: | ---: |
| 27.7% behind the reference | 4.0 | 4.0 | 4.0 | 4.0 |
| 17.1% behind | 3.7 | 4.0 | 4.0 | 4.0 |
| 9.4% behind | 2.3 | 4.0 | 4.0 | 4.0 |
| 3.8% behind | 1.7 | 3.2 | 3.4 | 3.6 |
| As fast as the reference | 1.6 | 2.8 | 3.0 | 3.2 |

These drivers pass carefully and give up a place rather than touch another car. A person who dares more on the brakes can finish farther ahead. The table shows the order of the levels. It does not predict your result.

In these races we also counted each time a rival left the road or hit something. That happened in none of 360 races against Rookie rivals, in 1 against Club, in 3 against Pro and in 7 against Elite. Alone, no rival made a fault at any level.

Run `bun run test:rivals` to repeat all of this. It takes about two minutes. `bun run test` checks the order of the levels with one car on each circuit.

## The finish screen

After a win the finish screen offers the next level, and after a last place the one below. Personal bests and ghosts belong to a circuit, a car and a session. They do not depend on the rivals. Race history names the rivals of each race, and the CSV export has a column for them. Races from before there was a choice do not name any.

Multiplayer has no computer drivers. In a time trial you are alone.
