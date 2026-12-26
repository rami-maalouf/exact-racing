import * as T from "../../three.js";
import { local } from "../kit.js";
import { course, parked, spot } from "../support.js";
import { umbrella } from "./pits.js";
import { box, gable, ink, pane, plan, steel, teal, white } from "./site.js";

// what fills the place between the walls: the lawn of the campus with its white tents, the tennis courts, the hall of the
// football team, masts with lamps and thousands of parked cars. tents, halls and masts are measured by the laser of 2024.

// x, z, turn, length, width, eaves and ridge.
const tents = [
  [-148.7, 350.9, 127, 25, 15.9, 3.6, 5.1], [-165.1, 384.5, 125, 31.4, 10.9, 3.6, 4.8], [-211, 377.8, 0, 10.5, 15, 3.6, 4.8], [-209.8, 416.8, 0, 11, 15, 3.6, 4.8],
  [-187, 128.5, 90, 15.5, 10.5, 3.5, 4.9], [-324.8, 359.2, 162, 37.6, 16.8, 2.7, 3.9], [-227, 178, 0, 11, 12.4, 4.2, 6], [-37.5, 410.8, 0, 12.5, 7, 3, 3.9],
  [-245, 423, 88, 7, 34, 3, 4.6], [-309.5, 424.1, 0, 27.5, 7, 3, 4.6], [-280, 423.8, 0, 14, 6, 3, 4.5], [-243.8, 519.3, 83, 10.7, 7.5, 3, 4],
  [300, 84, 0, 12, 7, 3, 4.2], [891, 313, 0, 15, 9.6, 3, 4], [891, 345, 0, 14.5, 9.5, 3, 4], [893, 331, 0, 9, 9, 3, 4],
];

// the tennis courts: the middle, half the length and half the width of the coloured ground. all lie from north to south.
const courts = [[-246.5, 466, 21, 10.8], [-105, 461.5, 19.5, 10.3], [-77.5, 461.5, 19.5, 10.3], [-171, 499, 19, 11.6]];

// the lamp masts of the car parks: 31 m high.
const masts = [
  [-357.5, -18], [-112.5, 2], [-202.5, 14.5], [143.5, 29.5], [-228.5, 155.5], [398.5, 162], [223, 167], [-241.5, 302.5], [-360, 306], [406.5, 308.5], [296, 312],
  [-277.5, 344.5], [-219, 415], [143, 424], [-263, 427], [-409.5, 446], [274.5, 488], [138.5, 525.5], [684.5, 237], [560, 210], [560, 330], [690, 110],
];

// the middle of a car park, the way of its rows, how long and how deep it is, and how full.
const lots = [
  [-330, 185, 0, 120, 124, 0.6], [330, 60, 90, 90, 190, 0.45], [-335, 392, 0, 40, 150, 0.6], [-60, 527, 90, 100, 34, 0.7], [600, 215, 0, 130, 100, 0.35],
  [-330, 480, 0, 60, 130, 0.6], [360, 330, 0, 90, 110, 0.4], [640, 560, 20, 60, 180, 0.55], [320, 590, 0, 60, 190, 0.6], [-690, 60, 90, 60, 130, 0.5], [110, 470, 0, 30, 60, 0.4],
];

function tent(ctx, ground, [x, z, turn, long, wide, eaves, ridge]) {
  const here = plan(x, z, ground(x, z), turn),
    [u, v] = [long / 2, wide / 2];
  ctx.clear(here.p, long, wide);
  gable(ctx, here, [-u, u], [-v, v], eaves, ridge, 0xf3f4f1, 1000);
  box(ctx, here, [-u + 0.15, u - 0.15], [-v + 0.15, v - 0.15], [-0.5, eaves], 0xe4e7e5, 900);
  // the bays of the long sides: cloth windows between white legs.
  const bays = Math.max(2, Math.round(long / 5));
  for (let i = 0; i < bays; i++) box(ctx, here, [-u + ((i + 0.14) * long) / bays, -u + ((i + 0.86) * long) / bays], [-v + 0.08, v - 0.08], [0.2, eaves - 0.5], i % 3 ? pane : ink, 480);
}

function court({ quad, paint, solid, clear }, ground, [x, z, long, wide]) {
  const y = ground(x, z) + 0.1;
  const flat = (color, x0, z0, x1, z1, up = 0) =>
    quad(paint(color), new T.Vector3(x0, y + up, z0), new T.Vector3(x1, y + up, z0), new T.Vector3(x1, y + up, z1), new T.Vector3(x0, y + up, z1), 0, 0, 1, 1, 800);
  clear({ x, z, h: 0 }, 2 * wide, 2 * long);
  flat(0x1797a5, x - wide, z - long, x + wide, z + long);
  flat(0x2f5fa8, x - 5.5, z - 11.9, x + 5.5, z + 11.9, 0.03);
  for (const s of [-1, 1]) {
    flat(0xeef0ec, x + s * 5.5 - 0.07, z - 11.9, x + s * 5.5 + 0.07, z + 11.9, 0.05);
    flat(0xeef0ec, x + s * 4.1 - 0.05, z - 11.9, x + s * 4.1 + 0.05, z + 11.9, 0.05);
    flat(0xeef0ec, x - 5.5, z + s * 11.9 - 0.07, x + 5.5, z + s * 11.9 + 0.07, 0.05);
    flat(0xeef0ec, x - 4.1, z + s * 6.4 - 0.05, x + 4.1, z + s * 6.4 + 0.05, 0.05);
  }
  // the net.
  solid(new T.Vector3(x, y + 0.55, z), 12.8, 0.95, 0.05, 0x3a4a48, 0, 0, 0, 260);
  solid(new T.Vector3(x, y + 1.05, z), 12.8, 0.08, 0.07, 0xf2f3ef, 0, 0, 0, 260);
}

function mast({ beam, solid }, ground, [x, z]) {
  const y = ground(x, z);
  beam(new T.Vector3(x, y - 0.5, z), new T.Vector3(x, y + 16, z), 0.62, 0x9aa0a0, true, 1500);
  beam(new T.Vector3(x, y + 16, z), new T.Vector3(x, y + 30.6, z), 0.4, 0x9aa0a0, true, 1500);
  for (let i = 0; i < 6; i++) solid(new T.Vector3(x + 1.5 * Math.cos(i * 1.047), y + 30.4, z + 1.5 * Math.sin(i * 1.047)), 0.9, 0.42, 0.7, 0x4c5254, i * 1.047, 0, 0, 900);
  solid(new T.Vector3(x, y + 30.7, z), 3.2, 0.16, 3.2, 0x7d8484, 0, 0, 0, 900);
}

function team(ctx, ground) {
  const { quad, paint, clear, glass } = ctx;
  // the white hall for bad weather.
  const hall = plan(-555, -15.5, ground(-480, 30), 0),
    { at } = hall;
  clear(hall.p, 134, 72);
  const cloth = paint(0xe9ebe8);
  const [u, v] = [65, 34.5];
  for (const s of [-1, 1]) {
    quad(cloth, at(-u, s * v, 18.4), at(u, s * v, 18.4), at(u - 32, 0, 24), at(-u + 32, 0, 24), 0, 0, 1, 1, 1800);
    quad(cloth, at(s * u, -v, 18.4), at(s * u, v, 18.4), at(s * (u - 32), 0, 24), at(s * (u - 32), 0, 24), 0, 0, 1, 1, 1800);
  }
  box(ctx, hall, [-u, u], [-v, v], [6, 18.4], 0xd9dcd9, 1800);
  box(ctx, hall, [-u + 0.4, u - 0.4], [-v + 0.4, v - 0.4], [-1, 6], pane, 1500);
  box(ctx, hall, [-u - 0.1, u + 0.1], [-v - 0.1, v + 0.1], [13.6, 15.4], teal, 1500);
  for (let k = -60; k <= 60; k += 10) for (const s of [-1, 1]) box(ctx, hall, [k - 0.4, k + 0.4], [s * v - 0.5, s * v + 0.5], [-1, 18.4], 0xf0f1ee, 900);
  // the offices beside it, and the stand of the training field.
  for (const [x, z, w, d, high] of [[-655, 5, 62, 74, 9.4], [-662, 74, 52, 62, 9], [-645.5, 152, 25.5, 20, 8.8]]) {
    const house = plan(x, z, ground(x, z), 0);
    clear(house.p, w, d);
    box(ctx, house, [-w / 2, w / 2], [-d / 2, d / 2], [-1, high], 0xdfe0db, 1300);
    box(ctx, house, [-w / 2 - 0.05, w / 2 + 0.05], [-d / 2 - 0.05, d / 2 + 0.05], [high * 0.55, high * 0.85], pane, 900);
    box(ctx, house, [-w / 2 - 0.05, w / 2 + 0.05], [-d / 2 - 0.05, d / 2 + 0.05], [1, high * 0.4], pane, 900);
  }
  const stand = plan(-556, 188, ground(-556, 188), 0);
  clear(stand.p, 74, 17);
  box(ctx, stand, [-36, 36], [-7.2, 7.2], [11.8, 12.4], white, 1300);
  box(ctx, stand, [-36, 36], [3.6, 6.6], [-0.5, 11.8], 0xcfd2ce, 1100);
  quad(glass, stand.at(-36, 3.5, 6.4), stand.at(36, 3.5, 6.4), stand.at(36, 3.5, 11.4), stand.at(-36, 3.5, 11.4), 0, 0, 1, 1, 700);
  quad(paint(0x17858d), stand.at(-36, -6.6, 1), stand.at(36, -6.6, 1), stand.at(36, 3.6, 6), stand.at(-36, 3.6, 6), 0, 0, 1, 1, 900);
  for (let k = -36; k <= 36; k += 9) box(ctx, stand, [k - 0.25, k + 0.25], [-6.6, -6.1], [-0.5, 11.8], white, 700);
}

export async function campus(ctx, people, ground) {
  const { random, turn, solid, beam, track } = ctx;
  for (const row of tents) tent(ctx, ground, row);
  for (const row of courts) court(ctx, ground, row);
  for (const row of masts) mast(ctx, ground, row);
  team(ctx, ground);
  await turn();
  // corner houses of the tennis court.
  for (const [x, z] of [[-202, 468], [-146, 466], [-201, 533], [-144, 533]]) {
    const house = plan(x, z, ground(x, z), 0);
    ctx.clear(house.p, 14, 18);
    box(ctx, house, [-6.5, 6.5], [-9, 9], [-0.5, 8.8], 0xe6e7e2, 1000);
    box(ctx, house, [-6.6, 6.6], [-9.1, 9.1], [5, 7.4], pane, 700);
    box(ctx, house, [-6.8, 6.8], [-9.3, 9.3], [8.8, 9.3], teal, 900);
  }
  // friends under white parasols on the lawn, and at the fences on both sides of the campus.
  const road = course(track);
  for (let i = 0; i < 90; i++) {
    const x = -205 + random() * 175, z = 318 + random() * 92;
    if (ctx.built(x, z) || road.has(spot(x, z))) continue;
    const y = ground(x, z);
    if (i % 3 === 0) {
      solid(new T.Vector3(x, y + 2.7, z), 3, 0.7, 3, i % 2 ? 0xf6f4ec : 0xf28a3c, 0, 0, 0, 560, umbrella);
      beam(new T.Vector3(x, y, z), new T.Vector3(x, y + 2.7, z), 0.07, steel, false, 220);
    }
    for (let k = 0; k < 4; k++) people.wait({ x: x + 1.6 * Math.cos(k * 1.7 + i), z: z + 1.6 * Math.sin(k * 1.7 + i), h: random() * 6.28 }, y);
  }
  for (const [from, to, side] of [[935, 1130, 1], [2020, 2205, -1], [2300, 2440, 1], [560, 640, -1], [3420, 3445, 1], [4800, 4870, -1]])
    for (let s = from; s < to; s += 0.9) {
      if (random() < 0.4) continue;
      const p = track.at(s),
        out = (side < 0 ? p.left : p.right).wall + 2 + random() * 2.2,
        m = local(p, side * out);
      if (ctx.built(m.x, m.z)) continue;
      people.wait({ x: m.x, z: m.z, h: p.h + (side < 0 ? 0 : Math.PI) }, ground(m.x, m.z));
    }
  await turn();
  for (const [x, z, angle, length, depth, share] of lots) {
    parked(ctx, ground, road, [x, z, (angle * Math.PI) / 180, length, depth], share);
    await turn();
  }
}
