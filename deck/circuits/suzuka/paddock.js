import * as T from "../../three.js";
import { local } from "../kit.js";
import { hall, parkedRow, transport } from "../support.js";

// the paddock lies between the pits and the s curves. the straight is the ruler for all of it: metres along the lap and
// to its right, read from the picture from the air. heights are an estimate from photographs.
const halls = [[56.7, 86.8, 36.5, 16, 6.5], [100.5, 86.8, 47, 16, 6.5], [150, 86.8, 48, 16, 6.5], [261.5, 88.5, 47, 13, 6], [310, 87.5, 37, 11, 6], [-89, 75, 51, 22, 6]];
const lorries = [[50, 9], [120, 13], [190, 9], [262, 12], [315, 7]];
// rows of parked cars: their middle, how many places, and how full they are.
const rows = [
  [57, 98, 13, 0.8], [101, 98, 16, 0.8], [150, 98, 17, 0.85], [57, 110.7, 13, 0.8], [101, 110.7, 16, 0.85], [150, 110.7, 17, 0.9],
  [57, 117.2, 13, 0.7], [101, 117.2, 16, 0.8], [150, 117.2, 17, 0.8], [57, 128, 13, 0.4], [101, 128, 16, 0.6], [150, 128, 17, 0.6],
  [57, 134.5, 13, 0.4], [101, 134.5, 16, 0.5], [150, 134.5, 17, 0.7], [262, 110.7, 17, 0.5], [262, 117.2, 17, 0.35], [306, 106, 5, 0.8],
  [306, 113, 5, 0.6], [-140, 62, 9, 0.5], [-140, 79, 9, 0.4], [-78, 98, 16, 0.5], [-120, 104, 12, 0.4],
];
const white = 0xe4e6e2,
  dark = 0x2a3338,
  roof = 0xb3b8b8;

export function paddock(ctx, ground) {
  const { track, block, solid, clear } = ctx;
  const line = track.at(160);
  const at = (s, side) => ({ ...local(line, side, 0, s - 160), h: line.h });
  const lay = (s, side) => {
    const p = at(s, side);
    p.y = ground(p.x, p.z);
    return p;
  };
  for (const [s, side, length, depth, height] of halls) {
    const { x, z } = at(s, side);
    hall(ctx, ground, x, z, line.h, length, depth, height);
  }
  for (const [s, count] of lorries) {
    const { x, z } = at(s, 67);
    transport(ctx, ground, x, z, line.h + Math.PI / 2, count);
  }
  for (const [s, side, count, full] of rows) {
    const { x, z } = at(s, side);
    parkedRow(ctx, ground, x, z, line.h + Math.PI / 2, count, full);
  }
  // a house with a round end, and the way that leads to it from the pit building.
  const drum = new T.CylinderGeometry(0.5, 0.5, 1, 40),
    house = lay(206, 95);
  clear({ ...house, ...local(house, 6) }, 42, 37);
  for (const [low, high, wide, color] of [[-3, 6.4, 34.4, white], [3.4, 2.2, 34.8, dark], [5.6, 1.6, 35.4, white], [7.2, 2, 33.8, dark], [9.2, 0.9, 36, white]]) {
    block(house, -2, 0, low, 20, high, wide, color, 0, 900);
    solid(local(house, 8, low + high / 2), wide, high, wide, color, 0, 0, 0, 900, drum);
  }
  const way = lay(206, 70.5);
  for (const [low, high, wide, color] of [[4.4, 0.4, 7.4, white], [4.8, 2.3, 6.8, dark], [7.1, 0.5, 7.6, white]]) block(way, 0, 0, low, 27, high, wide, color, 0, 900);
  // workshops beside the s curves stand at an angle to the straight, small white houses beside the way into the pits.
  for (const [s, side, long, deep, turn, high] of [
    [136, 162.5, 22, 11, -0.46, 6], [121, 183, 17, 11, -0.46, 5], [147, 198.5, 40, 11.5, -0.67, 6.5], [-36, 52, 44, 15, Math.PI / 2, 5],
    [-74, 35, 7, 7, 0.4, 3.4], [-67.5, 30, 7, 7, 0.4, 3.4], [-60, 34, 8, 7, 0.4, 3.6], [-59, 41, 7, 7, 0.4, 3.4],
  ]) {
    const p = lay(s, side);
    p.h -= turn;
    clear(p, deep, long);
    block(p, 0, 0, -3, deep, high + 3, long, white, 0, 900);
    block(p, 0, 0, high, deep + 0.8, 0.35, long + 0.8, roof, 0, 900);
    if (long > 10) for (const face of [-1, 1]) block(p, (face * deep) / 2, 0, high - 3, 0.12, 1.6, long - 2, dark, 0, 700);
    else {
      // two windows on each side of a small house.
      block(p, 0, 0, 1.2, deep + 0.1, 1.2, long - 1.8, dark, 0, 500);
      block(p, 0, 0, 1.2, deep - 1.8, 1.2, long + 0.1, dark, 0, 500);
      block(p, 0, 0, 1.1, deep + 0.2, 1.4, 0.5, white, 0, 500);
      block(p, 0, 0, 1.1, 0.5, 1.4, long + 0.2, white, 0, 500);
    }
  }
}
