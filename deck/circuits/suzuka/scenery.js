import * as T from "../../three.js";
import { crowd, loadCrowd } from "../../crowd.js";
import { loadFlora } from "../../flora.js";
import { local } from "../kit.js";
import { loadLand } from "../land.js";
import { landscape } from "../landscape.js";
import { panels } from "../marshalling.js";
import { audience } from "../people.js";
import { marshalPosts, parkedRow } from "../support.js";
import { crossing, deck } from "./crossing.js";
import { paddock } from "./paddock.js";
import { park } from "./park.js";
import { pits } from "./pits.js";
import { seating } from "./stands.js";

// suzuka: wooded hills, the stands and the park with its wheel.
export const load = ({ key }, turn) =>
  Promise.all([loadLand(key, turn), loadFlora(new URL("../../forest/", import.meta.url)), loadCrowd()]);

// where the boards and gantries stand is read from the picture from the air. the names on them are those of the place.
const signs = {
  text: "SUZUKA",
  start: 322,
  banner: ["#f1f2ef", "#1b2534"],
  palette: (label) => [
    label("SUZUKA", "#1b2534", "#f9f8f6", 10, true),
    label("EXACT  RACING", "#ab1b21", "#fffaf3", 9),
    label("M      I      E", "#12473e", "#f2ead2", 9),
    label("V   E   L   A     SPORT", "#f5f4e1", "#192030", 9),
    label("I  S  E     B  A  Y", "#1a3f66", "#faf6df", 9),
  ],
  bridges: [[41, 0], [3385, 3], [4412, 2], [4526, 4], [5342, 1]],
  approaches: [[665, -1, 200], [2290, -1, 100], [2895, 1, 150], [3785, 1, 150], [4950, 1, 100], [5385, -1, 150]],
  // red and white blocks stand only around the first bends. elsewhere the tyres are wrapped in white.
  striped: (s, side) => side < 0 && s > 640 && s < 1010,
  panels: [
    [-160, 392, 1, 0], [480, 640, 1, 2], [380, 590, -1, 3], [1810, 1980, -1, 4], [2170, 2290, -1, 1],
    [2620, 2760, 1, 3], [2640, 2760, -1, 0], [3030, 3100, -1, 2], [3310, 3490, 1, 1], [3330, 3490, -1, 4],
    [4230, 4400, 1, 3], [4200, 4400, -1, 0], [4550, 4790, -1, 2], [4590, 4890, 1, 4], [5230, 5330, -1, 0],
    [5368, 5400, -1, 1], [5449, 5477, 1, 1], [5518, 5536, -1, 1],
  ],
  followWall: true,
};

// the yellow tower inside the hairpin faces the drivers who come up the hill. its foot is read from the picture from
// the air, its form from photographs.
function mast(ctx, ground) {
  const { track, block, quad, label, clear } = ctx;
  const p = { x: -765.6, z: -192.7, h: track.at(2870).h };
  p.y = ground(p.x, p.z);
  clear(p, 4, 2);
  for (const x of [-1.2, 1.2]) block(p, x, 0, -1, 0.3, 4.4, 0.3, 0xb9bdb9, 0, 1200);
  block(p, 0, 0, 3.2, 3.7, 11.6, 1, 0xf0c52c, 0, 1200);
  for (const x of [-1.2, 0, 1.2]) block(p, x, 0, 14.8, 0.7, 0.55, 1.1, 0xd9dbd7, 0, 500);
  // a photograph shows three cars on the grass beside it.
  parkedRow(ctx, ground, -771, -201, 1.94, 3, 1);
  // the name runs down both wide faces.
  const name = label("SUZUKA", "#f0c52c", "#1b1d1f", 3.2);
  for (const face of [-1, 1]) {
    const at = (left, y) => local(p, face * left, y, face * 0.52);
    quad(name, at(1.75, 14.6), at(1.75, 3.4), at(-1.75, 3.4), at(-1.75, 14.6), 0, 0, 1, 1, 1200);
  }
}

// two rows of tall boards stand behind the wall of the chicane. their corners are read from the picture from the air, in
// metres along the lap, and their height from photographs.
function boards(ctx, ground) {
  const { track, quad, beam, label, paint } = ctx;
  const faces = [label("EXACT  RACING", "#ab1b21", "#fffaf3", 4.4), label("SUZUKA", "#1b2534", "#f1f2ef", 4.4)],
    back = paint(0x2a2f34);
  for (const [k, row] of [[5449, 5454.5, 5459.5, 5465, 5470.5, 5477], [5479, 5485.5, 5492]].entries())
    for (let i = 0; i + 1 < row.length; i++) {
      const at = (s, away, y) => {
        const r = track.at(s),
          p = local(r, r.right.wall + away);
        p.y = ground(p.x, p.z) + y;
        return p;
      };
      const [a, b] = [row[i], row[i + 1] - 0.12];
      quad(faces[(i + k) % 2], at(b, 1.4, 1.4), at(a, 1.4, 1.4), at(a, 1.4, 3.6), at(b, 1.4, 3.6), 0, 0, 1, 1, 900);
      quad(back, at(a, 1.6, 1.4), at(b, 1.6, 1.4), at(b, 1.6, 3.6), at(a, 1.6, 3.6), 0, 0, 1, 1, 900);
      for (const s of [a, (a + b) / 2, b]) beam(at(s, 1.7, -1), at(s, 1.7, 3.6), 0.16, 0x4b5257, false, 500);
    }
}

// photographs show grey poles behind the walls: some carry a lamp on a bent arm, others four loudspeakers. how many there
// are and where they stand between those places is an estimate.
function poles(ctx, ground) {
  const { track, block, beam, solid } = ctx;
  const horn = new T.CylinderGeometry(0.42, 0.12, 1, 10);
  for (let s = 90, i = 0; s < track.length - 60; s += 118, i++) {
    const r = track.at(s),
      side = i % 2 ? 1 : -1,
      off = (side < 0 ? r.left : r.right).wall + 2.6;
    if ((side > 0 && s < 420) || off > 45 || deck.some((v, k) => k < 2 && Math.abs(s - v) < 40)) continue;
    const p = { ...local(r, side * off), h: r.h },
      foot = Math.max(ground(p.x, p.z), r.y - 1);
    if (ctx.built(p.x, p.z)) continue;
    p.y = foot;
    const at = (across, y, along = 0) => local(p, -side * across, y, along);
    beam(at(0, -1), at(0, 8.6), 0.24, 0x8f9492, true, 700);
    if (i % 3) {
      beam(at(0, 8.4), at(1.6, 9.3), 0.12, 0x8f9492, true, 500);
      block(p, -side * 2, 0, 9.22, 1.1, 0.16, 0.34, 0xc9cdca, 0, 500);
    } else
      for (const [across, along] of [[0.6, 0.35], [0.6, -0.35], [-0.6, 0.35], [-0.6, -0.35]]) solid(at(across, 8.3, along), 1, 0.7, 1, 0xe3e4df, p.h, 0, across * side > 0 ? 1.3 : -1.3, 500, horn);
  }
}

export async function build(ctx, [land, forest, bodies]) {
  const { scene, turn } = ctx;
  // the grass of march is still the straw of the winter, and the woods are brown cedars and old leaves of evergreen oaks.
  forest.greens = "vec3(1.3, .84, .95), vec3(.7, .58, .8)";
  Object.assign(ctx, { land, forest, signs, decks: [deck], pale: [1.16, 0.99, 0.6, 0.2], winter: true });
  const people = audience(ctx, bodies);
  let screens;
  const show = await landscape(ctx, async (ground) => {
    await seating(ctx, people, ground);
    await turn();
    crossing(ctx, ground);
    await turn();
    screens = pits(ctx, people, ground);
    await turn();
    paddock(ctx, ground);
    mast(ctx, ground);
    await turn();
    boards(ctx, ground);
    poles(ctx, ground);
    await turn();
    park(ctx, ground);
    // each light panel hangs beside a post of the marshals.
    marshalPosts(ctx, ground, panels.suzuka.map((s, i) => [s + 7 * Math.sign(s), i + 1]));
    await turn();
  });
  const watch = await crowd(scene, bodies, people.rows.splice(0), turn, people.tops);
  return (time, camera, state) => {
    show(camera);
    watch(time, camera.position);
    screens(state);
  };
}
