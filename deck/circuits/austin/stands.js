import { bleacher } from "../grandstands.js";
import { stand } from "../sites.js";

// the stands of austin. each is the middle of its front edge on the map, and `turn` is where
// it looks, in degrees from the east to the south. the laser points of 2017 give the edges, the first row and the slope; the picture of august
// 2024 gives those that came later, and for them the height is an estimate from their depth.
export const stands = [
  // on the hill outside turn 1.
  { x: 507, z: 451, y: 189.6, turn: -74.9, length: 76, rows: 29, first: 2.3, rise: 0.25, seats: "black" },
  // the long one at the end of the back straight, below a white roof since 2017.
  { x: 628, z: -476, y: 159.2, turn: 82.9, length: 157, rows: 33, first: 2.7, rise: 0.324, seats: "steel", roof: "white", room: 3.4 },
  // the two of the stadium part, outside turn 15 and along the road to turn 16.
  { x: 388, z: -354, y: 159.8, turn: -0.9, length: 62, rows: 35, first: 1.6, rise: 0.34, seats: "steel" },
  { x: 438.5, z: -245.5, y: 159.9, turn: -35.6, length: 173, rows: 36, first: 1.7, rise: 0.33, seats: "steel" },
  // inside turn 6.
  { x: 927, z: -348, y: 162.6, turn: 90, length: 59, rows: 28, first: 1.6, rise: 0.3, seats: "blue" },
  // the long one along the road from turn 9 to turn 10, on the slope.
  { x: 1386.5, z: -282.5, y: 178.2, turn: -103.8, length: 172, rows: 28, first: 1.6, rise: 0.31, seats: "steel" },
  // two low ones beside the back straight.
  { x: 1281.5, z: -522.5, y: 164.4, turn: -98.1, length: 63, rows: 8, first: 1.3, rise: 0.3, seats: "steel" },
  { x: 1341.5, z: -541.5, y: 162.9, turn: -109.4, length: 39, rows: 8, first: 1.3, rise: 0.3, seats: "steel" },
];

export async function seating(ctx, people) {
  for (const site of stands) {
    await ctx.turn();
    bleacher(ctx, people, stand(ctx.track, site));
  }
}
