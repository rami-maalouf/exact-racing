import { crowd } from "../../crowd.js";
import { anchor, local, onRoad } from "../kit.js";
import { audience } from "../people.js";

// the steel stands that the town puts up each spring: from where to where, on which side, how far behind the barrier and
// how many rows. their places follow the white roofs in the air photograph, and their size is an estimate.
const stands = [[2394, 2516, 1, 2.6, 14], [2742, 2846, -1, 2.6, 12], [2592, 2676, 1, 2.4, 7], [914, 984, -1, 2.6, 7], [3052, 3128, 1, 2.6, 8]];
// where people stand at the fence, and from how far to how far behind the barrier.
const fences = [[20, 190, -1, 1.6, 4], [620, 900, -1, 1.6, 6], [800, 905, 1, 1.6, 7], [990, 1090, -1, 1.6, 5], [1120, 1230, 1, 1.6, 5], [2130, 2340, 1, 1.6, 3.4], [3010, 3180, -1, 1.6, 4]];
const TREAD = 0.82, RISE = 0.42, BAY = 6;

function raise(ctx, people, [from, to, side, gap, rows]) {
  const { track, block, beam, random } = ctx;
  for (let s = from; s < to; s += BAY) {
    const p = track.at(s), wall = side < 0 ? p.left.wall : p.right.wall;
    // the spectators look to the right of this frame, and the rows go up to its left.
    const base = { ...anchor(p, side * (wall + gap)), h: side < 0 ? p.h : p.h + Math.PI };
    for (let j = 0; j < rows; j++) {
      const y = 1.3 + j * RISE, x = -(j + 0.5) * TREAD;
      block(base, x, 0, y - 0.1, TREAD, 0.1, BAY + 0.1, 0x8f979c, 0, 700);
      block(base, x - 0.2, 0, y + 0.28, 0.34, 0.07, BAY - 0.5, j % 2 ? 0x1d4f9e : 0x2a62b4, 0, 500);
      for (let a = 0.5 - BAY / 2; a < BAY / 2 - 0.6; a += 0.56)
        if (random() < 0.86) people.seat(base, x, a, base.y + y - 0.02);
    }
    const deep = rows * TREAD, top = 1.3 + rows * RISE;
    // the front, the back rail and the posts below.
    block(base, 0.05, 0, 0, 0.08, 1.25, BAY + 0.06, 0xe8e8e4, 0, 700);
    block(base, 0.05, 0, 1.25, 0.05, 0.95, BAY + 0.06, 0xb9c0c4, 0, 300);
    // a cloth covers the back, white over a band of red.
    block(base, -deep - 0.05, 0, 1, 0.06, top, BAY + 0.06, 0xe4e4de, 0, 900);
    block(base, -deep - 0.09, 0, 0.6, 0.06, 0.8, BAY + 0.06, 0xb3141f, 0, 900);
    for (const a of [-BAY / 2 + 0.05, 0]) {
      for (let k = 1; k <= 3; k++) block(base, (-deep * k) / 3, a, -1.5, 0.09, 1.2 + (rows * RISE * k) / 3 + 1.5, 0.09, 0x6d767b, 0, 400);
      beam(local(base, -deep, 0, a), local(base, -deep / 3, 1.2 + (rows * RISE) / 3, a), 0.07, 0x6d767b, false, 260);
    }
  }
}

// `ground` gives the height of the pavement at a place.
export function stand(ctx, bodies, ground) {
  const people = audience(ctx, bodies), { track, random, scene, turn } = ctx;
  for (const row of stands) raise(ctx, people, row);
  for (const [from, to, side, near, far] of fences)
    for (let s = from; s < to; s += 0.75) {
      if (random() < 0.3) continue;
      const p = track.at(s), wall = side < 0 ? p.left.wall : p.right.wall;
      const at = { ...anchor(p, side * (wall + near + (far - near) * random() ** 1.7)), h: side < 0 ? p.h : p.h + Math.PI };
      const foot = ground(at.x, at.z);
      if (Math.abs(foot - at.y) > 1.6) continue;
      people.wait(at, foot);
    }
  return crowd(scene, bodies, people.rows.splice(0), turn, people.tops);
}

// the garages of the teams stand between the start and the pool, along the pit lane.
export function garages({ track }) {
  const line = [];
  for (let s = 3140; s <= 3318; s += 8) line.push(track.at(s));
  const side = (d) => line.map((p) => onRoad(p, p.right.wall + d)).map(({ x, z }) => [x, z]);
  const base = Math.min(...line.map((p) => p.y));
  return [{ plan: [...side(11), ...side(20).reverse()], base: base - 1, top: base + 7.6, style: "office", tone: [240, 240, 236], detail: true }];
}
