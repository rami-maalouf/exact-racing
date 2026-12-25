import { bleacher } from "../grandstands.js";
import { stand } from "../sites.js";

// the stands are read from the picture of 2018, taken twelve days after the race of that year. some of them were half
// taken down, but their feet show where they stood. each one is the middle of its front edge and looks at the road.
// how high they are is an estimate from their depth. tools/land.py cuts the ground below them.
export const stands = [
  // the long stand between the pit exit and the basin: beside 142 m, 42 m from the road.
  { x: 49.3, z: 145.2, y: 10.9, turn: 169.5, length: 248, rows: 27, first: 2.4, seats: "steel" },
  // opposite the pits, turn 1 end: beside 4338 m, 11 m from the road.
  { x: -15.6, z: -20.1, y: 11.1, turn: -9.8, length: 61, rows: 26, first: 2.0, seats: "steel" },
  // opposite the pits, on the sand: beside 50 m, 13 m from the road.
  { x: -4.6, z: 50.2, y: 11.6, turn: -5.1, length: 80, rows: 26, first: 2.0, seats: "steel" },
  // outside turn 2: beside 354 m, 34 m from the road.
  { x: 86.9, z: 331.6, y: 11.9, turn: -161.6, length: 88, rows: 40, first: 2.6, seats: "steel" },
  // after turn 2, before the river: beside 392 m, 26 m from the road.
  { x: 28.7, z: 363.2, y: 14.8, turn: -66.1, length: 83, rows: 30, first: 2.6, seats: "steel" },
  // inside turn 1: beside 212 m, 18 m from the road.
  { x: -18.8, z: 208.0, y: 10.7, turn: -3.8, length: 55, rows: 16, first: 1.6, seats: "steel" },
  // along the exit of the hairpin: beside 2738 m, 13 m from the road.
  { x: -339.0, z: -1560.7, y: 15.0, turn: 166.4, length: 102, rows: 31, first: 2.4, seats: "steel" },
  // the steps above it: beside 2758 m, 46 m from the road.
  { x: -303.0, z: -1547.1, y: 16.0, turn: 165.5, length: 128, rows: 19, first: 1.2, seats: "steel" },
  // north of the exit: beside 2716 m, 79 m from the road.
  { x: -333.0, z: -1648.7, y: 16.9, turn: 168.8, length: 70, rows: 31, first: 2.4, seats: "steel" },
  // behind the hairpin: beside 2708 m, 83 m from the road.
  { x: -375.0, z: -1660.1, y: 13.5, turn: 79.4, length: 33, rows: 40, first: 2.6, seats: "steel" },
  // behind the hairpin, west part: beside 2704 m, 83 m from the road.
  { x: -401.0, z: -1655.5, y: 13.5, turn: 80.1, length: 19, rows: 28, first: 2.6, seats: "steel" },
  // beside the braking zone, north part: beside 2676 m, 10 m from the road.
  { x: -398.6, z: -1553.5, y: 13.8, turn: -9.8, length: 30, rows: 11, first: 1.8, seats: "steel" },
  // beside the braking zone, south part: beside 2640 m, 11 m from the road.
  { x: -391.9, z: -1516.3, y: 13.6, turn: -8.9, length: 44, rows: 18, first: 1.8, seats: "steel" },
  // at the start of the long straight: beside 2942 m, 14 m from the road.
  { x: -282.6, z: -1371.1, y: 12.3, turn: 160.0, length: 72, rows: 25, first: 2.2, seats: "steel" },
  // between the two straights: beside 2498 m, 26 m from the road.
  { x: -330.4, z: -1379.6, y: 13.6, turn: -97.0, length: 33, rows: 42, first: 2.6, seats: "steel" },
  // at the right of the long straight: beside 2992 m, 15 m from the road.
  { x: -290.1, z: -1312.7, y: 12.8, turn: -24.4, length: 51, rows: 18, first: 2.2, seats: "steel" },
  // behind the escape road of turn 9: beside 2146 m, 32 m from the road.
  { x: -444.0, z: -1041.4, y: 15.2, turn: 90.0, length: 41, rows: 26, first: 2.4, seats: "steel" },
  // inside the last chicane: beside 3928 m, 27 m from the road.
  { x: -88.3, z: -442.3, y: 10.4, turn: 29.7, length: 42, rows: 7, first: 2.0, seats: "steel" },
];

export async function seating(ctx, people) {
  for (const site of stands) {
    await ctx.turn();
    bleacher(ctx, people, stand(ctx.track, site));
  }
}
