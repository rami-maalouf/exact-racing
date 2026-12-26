import * as T from "../../three.js";
import { panel } from "../../armco.js";
import { bleacher } from "../grandstands.js";
import { local } from "../kit.js";
import { tread } from "../sites.js";
import { box, gable, ink, pane, plan, rad, steel, teal, white } from "./site.js";

// the stands and the houses for the guests as the laser points of february 2024 have them. each stand is the middle of
// its front edge and `turn` is where its people look, in degrees from the east to the south. a deck with a roof lies behind the last row
// of some: how deep it is and how high its roof.
export const stands = [
  // along the start.
  { x: 97.9, z: 39.9, y: 2.3, turn: 121.3, length: 229, rows: 25, first: 2.1, rise: 0.34, seats: "blue", deck: [13, 12.1] },
  // at the end of the straight, before the first corner.
  { x: 343.6, z: 188.9, y: 1.7, turn: 121.3, length: 114, rows: 33, first: 1.7, rise: 0.355, seats: "blue" },
  // the bent one outside of the last two corners.
  { x: -371.2, z: 7.9, y: 2.1, turn: -48, length: 74, rows: 27, first: 2.4, rise: 0.37, seats: "blue", deck: [12, 14.4] },
  { x: -271.9, z: 38.4, y: 2.6, turn: -93, length: 122, rows: 26, first: 2.4, rise: 0.36, seats: "blue", deck: [9, 13.9] },
  // outside the seventh corner.
  { x: -654.9, z: 276.4, y: 1.4, turn: 23, length: 40, rows: 19, first: 2, rise: 0.33, seats: "blue" },
  { x: -661.8, z: 331, y: 1.5, turn: 0, length: 54, rows: 12, first: 1.9, rise: 0.33, seats: "blue" },
  // the stage of the campus stands between three small ones.
  { x: -241.2, z: 317.5, y: 1.7, turn: 90, length: 25, rows: 14, first: 1.8, rise: 0.42, seats: "steel" },
  { x: -257, z: 341.6, y: 1.5, turn: 0, length: 39, rows: 14, first: 1.6, rise: 0.36, seats: "steel" },
  // the four sides of the tennis court.
  { x: -171, z: 477, y: 2.4, turn: 90, length: 42, rows: 24, first: 1.8, rise: 0.36, seats: "blue" },
  { x: -155, z: 499, y: 2.5, turn: 180, length: 40, rows: 20, first: 1.8, rise: 0.42, seats: "blue" },
  { x: -187, z: 499, y: 2.4, turn: 0, length: 40, rows: 20, first: 1.8, rise: 0.42, seats: "blue" },
  { x: -171, z: 521, y: 2.5, turn: -90, length: 34, rows: 16, first: 1.8, rise: 0.36, seats: "blue" },
];

// white posts and a flat roof over the walk behind the last row, with a wall of turquoise cloth at its back.
function gallery(ctx, people, p, [deep, high]) {
  const { block, beam, random, clear } = ctx;
  const half = p.length / 2,
    level = p.first + p.rows * p.rise,
    top = Math.max(high, level + 2.7),
    side = -p.depth - deep / 2;
  clear({ ...local(p, side), h: p.h }, deep, p.length);
  block(p, side, 0, level - 0.4, deep, 0.4, p.length, 0x8a9092, 0, 900);
  block(p, side + 1.4, 0, top, deep + 3.6, 0.35, p.length + 0.8, white, 0, 1300);
  block(p, side + 1.4 + deep / 2 + 1.8, 0, top - 0.45, 0.16, 0.8, p.length + 0.8, 0xf4f5f2, 0, 1300);
  for (const s of [-1, 1]) block(p, side, s * half, level, deep, top - level, 0.14, teal, 0, 900);
  block(p, -p.depth - deep, 0, 0.4, 0.16, top - 0.4, p.length, 0x0f7f88, 0, 1100);
  for (let a = -half; a <= half + 0.1; a += p.length / Math.round(p.length / 6)) {
    block(p, -p.depth - 0.2, a, level - 0.3, 0.3, top - level + 0.3, 0.3, white, 0, 900);
    beam(local(p, -p.depth - 0.2, top - 1.6, a), local(p, -p.depth + 1.6, top - 0.1, a), 0.16, white, false, 420);
    block(p, -p.depth - deep + 0.2, a, -1, 0.34, top + 1, 0.34, white, 0, 900);
  }
  for (const y of [0.55, 1.1]) block(p, -p.depth - 0.4, 0, level + y, 0.06, 0.06, p.length, steel, 0, 420);
  for (let a = -half + 1; a < half - 1; a += 1.15)
    if (random() < 0.7) people.seat(p, -p.depth - 0.9 - random() * 1.6, a, p.y + level + 0.02, 0, 0.45);
}

// one bay of the open steel below a stand.
function tubes(c) {
  const { width, height } = c.canvas;
  c.lineWidth = 9;
  c.strokeStyle = "#c4cacb";
  c.strokeRect(0, 0, width, height);
  c.lineWidth = 5;
  c.strokeStyle = "#a7aeb0";
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(width, height);
  c.moveTo(0, height / 2);
  c.lineTo(width, height / 2);
  c.stroke();
}

// a house for guests: two or three open floors of white steel with glass behind their rails, and a tent as its roof.
// its corners are half its length and its width, and the roof goes from the eaves to the ridge.
const houses = [
  // inside the first corner. their roofs fall towards the road.
  { x: 251.8, z: 192.2, turn: 32, long: 50, wide: 21, floors: [3.2, 6.7], slope: [14.1, 10.9], name: true },
  { x: 274.5, z: 229, turn: 84, long: 38, wide: 22, floors: [3.2, 6.7], slope: [14.1, 10.9], name: true },
  // on the terrace between the stadium and the narrow road.
  { x: -119.4, z: 305.8, turn: 30, long: 43.9, wide: 15.1, floors: [3.5, 7.4], roof: [12.3, 13.5] },
  { x: -55, z: 343.4, turn: 31, long: 44, wide: 15.6, floors: [3.5, 7.4], roof: [12.3, 13.5] },
  // on the campus and beside the long bend.
  { x: -209.6, z: 345, turn: 88, long: 31.5, wide: 19.8, floors: [3.4], roof: [6.8, 8.4] },
  { x: -70.5, z: 408.4, turn: 0, long: 36.5, wide: 14, floors: [4, 7.6], roof: [10.8, 12.2] },
  { x: 187.5, z: 469.2, turn: 0, long: 80.5, wide: 23, floors: [3.2, 6.4], roof: [9.7, 11.6] },
];

function house(ctx, people, ground, { x, z, turn, long, wide, floors, roof, slope, name }) {
  const { quad, paint, clear, random, beam } = ctx;
  const here = plan(x, z, ground(x, z) + 0.1, turn),
    { at, p } = here,
    u = long / 2,
    v = wide / 2,
    eaves = roof?.[0] ?? slope[1];
  clear(p, long, wide);
  const levels = [0, ...floors],
    bays = Math.round(long / 5);
  levels.forEach((low, i) => {
    const high = levels[i + 1] ?? eaves;
    // the rooms stand back behind a balcony on every side.
    box(ctx, here, [-u + 2.6, u - 2.6], [-v + 2.6, v - 2.6], [low, high], i ? pane : ink, 900);
    if (i) {
      box(ctx, here, [-u, u], [-v, v], [low - 0.42, low], 0xe5e7e3, 1100);
      for (const s of [-1, 1]) {
        // half of the rail is glass, the other half cloth in the colour of the race.
        quad(paint(name ? teal : 0xdfe6e6), at(-u, s * v, low), at(u, s * v, low), at(u, s * v, low + 1.05), at(-u, s * v, low + 1.05), 0, 0, 1, 1, 900);
        quad(paint(0xdfe6e6), at(s * u, -v, low), at(s * u, v, low), at(s * u, v, low + 1.05), at(s * u, -v, low + 1.05), 0, 0, 1, 1, 900);
        for (let k = -u + 1; k < u - 1; k += 1.1)
          if (random() < 0.42) people.wait({ ...at(k, s * (v - 0.55), 0), h: p.h + (s * Math.PI) / 2 }, here.y + low + 0.02);
      }
    }
  });
  for (let i = 0; i <= bays; i++)
    for (const s of [-1, 1]) {
      const a = -u + (long * i) / bays,
        top = slope ? slope[s < 0 ? 0 : 1] : eaves;
      beam(at(a, s * (v - 0.15), -0.6), at(a, s * (v - 0.15), top), 0.2, white, false, 700);
    }
  if (roof) {
    gable(ctx, here, [-u - 0.5, u + 0.5], [-v - 0.5, v + 0.5], roof[0], roof[1], 0xf3f4f1, 1300);
    return;
  }
  const cloth = paint(0xf0f1ee),
    [back, front] = slope;
  quad(cloth, at(-u - 1, -v - 1, back), at(u + 1, -v - 1, back), at(u + 1, v + 1.5, front), at(-u - 1, v + 1.5, front), 0, 0, 1, 1, 1300);
  for (const s of [-1, 1]) quad(cloth, at(s * u, -v, eaves), at(s * u, v, eaves), at(s * u, v, front), at(s * u, -v, back), 0, 0, 1, 1, 1300);
  // a broad band with the name of the town runs below the roof.
  quad(paint(teal), at(-u - 1, v + 1.5, front - 2.3), at(u + 1, v + 1.5, front - 2.3), at(u + 1, v + 1.5, front), at(-u - 1, v + 1.5, front), 0, 0, 1, 1, 1300);
  const board = ctx.label("MIAMI", "#0f8f98", "#fdfcf8", 5);
  for (const c of [-0.6, 0, 0.6]) quad(board, at(c * u - 4.5, v + 1.56, front - 2.05), at(c * u + 4.5, v + 1.56, front - 2.05), at(c * u + 4.5, v + 1.56, front - 0.25), at(c * u - 4.5, v + 1.56, front - 0.25), 0, 0, 1, 1, 1100);
}

export async function seating(ctx, people, ground, frame) {
  for (const { turn, deck, ...site } of stands) {
    await ctx.turn();
    const p = { ...site, h: turn * rad, depth: site.rows * tread };
    bleacher(ctx, people, p);
    if (deck) gallery(ctx, people, p, deck);
    frame(p);
  }
  for (const row of houses) {
    await ctx.turn();
    house(ctx, people, ground, row);
  }
}

// the open steel behind a stand and at both of its ends.
export function scaffold(ctx) {
  const map = panel(128, 256, tubes);
  const material = new T.MeshLambertMaterial({ map, transparent: true, alphaTest: 0.01, side: T.DoubleSide, depthWrite: false, forceSinglePass: true });
  return (p) => {
    const under = (t) => p.first + p.rows * p.rise * t - 1.2,
      foot = -0.6;
    const wall = (a, b, top) => ctx.quad(material, a(foot), b(foot), b(top), a(top), 0, 0, a(0).distanceTo(b(0)) / 2.6, (top - foot) / 4, 900);
    if (!p.deck) wall((y) => local(p, -p.depth + 0.12, y, -p.length / 2), (y) => local(p, -p.depth + 0.12, y, p.length / 2), under(1));
    const bays = Math.floor(p.rows / 3);
    for (const end of [-p.length / 2 - 0.02, p.length / 2 + 0.02])
      for (let i = 0; i < bays; i++)
        if (under(i / bays) > foot + 0.8) wall((y) => local(p, (-i / bays) * p.depth, y, end), (y) => local(p, (-(i + 1) / bays) * p.depth, y, end), under(i / bays));
  };
}
