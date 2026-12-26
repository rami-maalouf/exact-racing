import * as T from "../../three.js";
import { panel } from "../../armco.js";
import { bleacher } from "../grandstands.js";
import { local } from "../kit.js";
import { rise, stand, tread } from "../sites.js";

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
  // along the exit of the hairpin: beside 2756 m, 14 m from the road.
  { x: -332.3, z: -1533.0, y: 15.0, turn: 166.4, length: 45, rows: 31, first: 2.4, seats: "steel" },
  // the other half of it: the wall swings out to the escape road there, so the first eleven rows are not there.
  { x: -335.6, z: -1584.7, y: 15.0, turn: 166.4, length: 57, rows: 20, first: 6.69, seats: "steel" },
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

// light blue walks lead along the two stands at turn 2, and a crowd stands at their rails. a photograph of this year shows
// them. their sizes are estimates: which stand, and for each piece from where to where along it and how far it reaches out.
const walks = [
  [3, [[-43, -32, 15], [-32, -22, 9], [-22, -11, 7], [-11, 0, 8.4], [0, 11, 6.4], [11, 22, 8], [22, 33, 6], [33, 50, 8]]],
  [4, [[-41.5, -34, 7], [-34, -25, 5]]],
];
function walk({ block, random }, people, p, pieces) {
  const blue = 0x63bdd3,
    rail = 0xc3cacb;
  pieces.forEach(([from, to, out], i) => {
    const middle = (from + to) / 2,
      long = to - from;
    block(p, out / 2 + 0.2, middle, 0.5, out, 0.36, long, blue, 0, 900);
    for (const y of [1.36, 1.86]) block(p, out + 0.12, middle, y, 0.05, 0.05, long, rail, 0, 360);
    for (let a = from; a <= to; a += 2.2) {
      block(p, out + 0.12, a, -1.2, 0.07, 3.1, 0.07, rail, 0, 360);
      if (random() < 0.6) people.wait({ ...local(p, out - 0.35, 0, a + 1.1), h: p.h }, p.y + 0.86);
    }
    // where a piece reaches out farther than the next one, its end has a rail too.
    const next = pieces[i + 1]?.[2] ?? 0,
      step = Math.abs(out - next);
    for (const y of [1.36, 1.86]) block(p, Math.min(out, next) + step / 2 + 0.12, to, y, step, 0.05, 0.05, rail, 0, 360);
  });
}

// one bay of the frame below a stand: uprights, two ledgers and a brace of light steel tubes.
const bay = 2.57,
  storey = 4;
function tubes(c) {
  const { width, height } = c.canvas;
  const line = (a, b, d, e, thick, color) => {
    c.strokeStyle = color;
    c.lineWidth = thick;
    c.beginPath();
    c.moveTo(a * width, b * height);
    c.lineTo(d * width, e * height);
    c.stroke();
  };
  line(0, 0, 1, 0.5, 5, "#a9b0b3");
  line(1, 0.5, 0, 1, 5, "#a9b0b3");
  for (const y of [0.25, 0.5, 0.75]) line(0, y, 1, y, y === 0.5 ? 7 : 4, "#c6cccd");
  for (const x of [0, 1]) line(x, 0, x, 1, 15, "#d6dadb");
  for (const y of [0, 1]) line(0, y, 1, y, 13, "#c6cccd");
}

// the stands of this lap are put up for one week. behind and beside the seats the frame stands in the open.
function frame(ctx, p, material) {
  const { depth, length, rows, first } = p,
    foot = -2.5;
  const under = (t) => first + rows * rise * t - 1.35;
  const wall = (a, b, top) =>
    ctx.quad(material, a(foot), b(foot), b(top), a(top), 0, 0, Math.hypot(a(0).x - b(0).x, a(0).z - b(0).z) / bay, (top - foot) / storey, 900);
  for (const t of [0.36, 0.68, 1]) {
    const side = -t * depth + 0.12;
    wall((y) => local(p, side, y, -length / 2), (y) => local(p, side, y, length / 2), under(t));
  }
  const bays = Math.floor(depth / tread / 3);
  for (const end of [-length / 2 - 0.02, length / 2 + 0.02])
    for (let i = 0; i < bays; i++) {
      const [from, to] = [i / bays, (i + 1) / bays];
      if (under(from) > foot + 1) wall((y) => local(p, -from * depth, y, end), (y) => local(p, -to * depth, y, end), under(from));
    }
}

export async function seating(ctx, people) {
  const map = panel(256, 398, tubes);
  const material = new T.MeshLambertMaterial({ map, transparent: true, alphaTest: 0.01, side: T.DoubleSide, depthWrite: false, forceSinglePass: true });
  for (const site of stands) {
    await ctx.turn();
    const p = { ...stand(ctx.track, site), below: 0xe8ecec };
    bleacher(ctx, people, p);
    frame(ctx, p, material);
  }
  for (const [i, pieces] of walks) walk(ctx, people, stand(ctx.track, stands[i]), pieces);
}
