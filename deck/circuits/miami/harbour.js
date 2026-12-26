import * as T from "../../three.js";
import { panel } from "../../armco.js";
import { local } from "../kit.js";
import { fleet } from "../yachts.js";
import { umbrella } from "./pits.js";
import { box, gable, ink, pane, plan, steel, teal, white } from "./site.js";

// the harbour inside the seventh corner is painted: real boats lie on trailers, and boards with a picture of water hide
// their wheels. the picture is our own, and so are the places of the boats. photographs show about as many.
const water = (c) => {
  const { width, height } = c.canvas;
  c.fillStyle = "#1696a8";
  c.fillRect(0, 0, width, height);
  let seed = 7;
  const dice = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 230; i++) {
    const x = dice() * width, y = dice() * height, r = 14 + dice() * 40;
    c.strokeStyle = ["rgba(140,222,226,.55)", "rgba(8,104,128,.5)", "rgba(208,243,240,.42)"][i % 3];
    c.lineWidth = 1.5 + dice() * 4;
    // a ring that goes over the edge comes in again on the other side.
    for (const dx of [-width, 0, width])
      for (const dy of [-height, 0, height]) {
        c.beginPath();
        c.ellipse(x + dx, y + dy, r, r * (0.35 + 0.3 * (i % 5) / 5), (i % 7) * 0.4, 0.4, 5.6);
        c.stroke();
      }
  }
};

const wood = 0x8b7b68, sand = 0xdccba6;

function parasol({ solid, beam }, at, tint, size = 2.9) {
  solid(at.clone().setY(at.y + 2.7), size, 0.75, size, tint, 0, 0, 0, 620, umbrella);
  beam(at, at.clone().setY(at.y + 2.7), 0.07, 0xd8d8d2, false, 260);
}

export function harbour(ctx, people, ground) {
  const { track, quad, paint, clear, random, block, beam, solid } = ctx;
  const map = panel(512, 512, water),
    pool = new T.MeshLambertMaterial({ map, side: T.DoubleSide });
  // boards 0.7 m high along the inside of the corner, 26 m deep.
  const from = 1474, to = 1692, step = 4, deep = 25;
  const row = (s) => {
    const p = track.at(s),
      wall = p.left.wall + 2.4,
      ends = Math.min(1, (s - from) / 22, (to - s) / 22);
    const y = p.y + 0.55;
    return { p, a: local(p, -wall).setY(y), b: local(p, -wall - deep * (0.25 + 0.75 * Math.sqrt(Math.max(0, ends)))).setY(y) };
  };
  for (let s = from; s < to; s += step) {
    const [p, q] = [row(s), row(s + step)];
    const uv = (v) => [v.x / 14, v.z / 14];
    // the picture lies on the ground and does not turn with the road, so each piece takes its own part of it.
    const [u, v] = uv(p.a);
    quad(pool, p.a, q.a, q.b, p.b, u, v, step / 14, deep / 14, 900);
    const skirt = (a, b) => quad(paint(0x12707e), a, b, b.clone().setY(b.y - 1.4), a.clone().setY(a.y - 1.4), 0, 0, 1, 1, 620);
    skirt(p.a, q.a);
    skirt(p.b, q.b);
    if ((s - from) % 16 === 0) clear({ ...p.p, ...local(p.p, -p.p.left.wall - 14) }, 26, 22);
  }
  // the boats show their bows to the road.
  const ships = [];
  for (const [i, long] of [18.5, 10, 13, 21, 9, 12, 19, 10, 14, 22, 9, 12, 20, 10, 13, 18].entries()) {
    const s = 1492 + i * 10.6,
      p = track.at(s),
      m = local(p, -p.left.wall - 5.5 - long / 2);
    ships.push([m.x, m.z, Math.cos(p.h) + 0.12 * (random() - 0.5), Math.sin(p.h), long]);
  }
  fleet(ctx, { berths: [], ships, level: track.at(1600).y + 0.75, seed: 53, range: 700, bounce: [0.22, 0.3, 0.31] });

  // the deck behind it. the laser points have it: 45 m long and 3.5 m high, with steps down to the water.
  const here = plan(-480.3, 350.2, ground(-480, 350), 90),
    { at, p } = here;
  clear(p, 46, 18);
  box(ctx, here, [-22.5, 22.5], [-7.4, 7.6], [2.9, 3.45], wood, 900);
  box(ctx, here, [-22.3, 22.3], [-7, 7.2], [-0.5, 2.9], 0x2f3638, 700);
  for (let i = 0; i < 4; i++) box(ctx, here, [-20, 20], [7.6 + i * 0.9, 8.5 + i * 0.9], [-0.4, 2.7 - i * 0.7], 0x9c8b76, 500);
  for (let u = -20; u <= 20; u += 5) parasol(ctx, at(u, 4.6, 3.45), Math.round(u / 5) % 2 ? 0xf6f4ec : teal);
  for (let u = -21; u < 21; u += 0.95) if (random() < 0.55) people.wait({ ...at(u, 6.9 - random(), 0), h: p.h + Math.PI / 2 }, here.y + 3.46);

  // the club house with its blue roof, two floors of glass and wood, and a frame of scaffold for the lamps beside it.
  const club = plan(-512, 332, ground(-512, 332), 62);
  clear(club.p, 22, 14);
  box(ctx, club, [-11, 11], [-7, 7], [2.6, 3], wood, 800);
  box(ctx, club, [-9, 9], [-5, 5], [0, 2.6], ink, 700);
  box(ctx, club, [-8.6, 8.6], [-4.6, 4.6], [3, 5.6], pane, 700);
  box(ctx, club, [-11, 11], [-7, 7], [5.6, 5.95], 0xe9e9e3, 800);
  for (const u of [-10.6, -3.5, 3.5, 10.6]) for (const v of [-6.6, 6.6]) beam(club.at(u, v, 0), club.at(u, v, 8.6), 0.28, white, false, 620);
  for (let u = -10; u < 10.5; u += 0.9) for (const v of [-6.3, 6.3]) if (random() < 0.6) people.wait({ ...club.at(u, v, 0), h: club.p.h + (Math.sign(v) * Math.PI) / 2 }, club.y + 5.97);
  for (const [u0, u1] of [[-11.8, 0], [0, 11.8]]) gable(ctx, club, [u0, u1], [-7.6, 7.6], 8.5, 11.4, 0x27539b, 1000);
  for (const [a, b, c, d] of [[-538, 368, 18, 5]]) {
    const deck = plan(a, b, ground(a, b), -35);
    clear(deck.p, c, d);
    box(ctx, deck, [-c / 2, c / 2], [-d / 2, d / 2], [-0.4, 1.1], wood, 620);
    for (let u = -c / 2 + 2; u < c / 2; u += 3.6) parasol(ctx, deck.at(u, 0, 1.1), 0xf6f4ec, 2.6);
    for (let u = -c / 2 + 1; u < c / 2; u += 1.2) if (random() < 0.55) people.wait({ ...deck.at(u, -d / 2 + 0.5, 0), h: deck.p.h - Math.PI / 2 }, deck.y + 1.12);
  }
  // a light mast of a harbour, white and red.
  const lamp = ground(-498, 300);
  for (let i = 0; i < 5; i++) solid(new T.Vector3(-498, lamp + 1.3 + i * 2.6, 300), 3.1 - i * 0.32, 2.6, 3.1 - i * 0.32, i % 2 ? 0xe2571e : 0xf4f3ee, 0, 0, 0, 900, round);
  solid(new T.Vector3(-498, lamp + 14.1, 300), 1.5, 1.6, 1.5, ink, 0, 0, 0, 900, round);
  solid(new T.Vector3(-498, lamp + 15.3, 300), 2.2, 0.9, 2.2, 0xe2571e, 0, 0, 0, 900, umbrella);
  block({ x: -498, z: 300, y: lamp, h: 0 }, 0, 0, -0.4, 5, 0.8, 5, 0xa8a69e, 0, 500);
}
const round = new T.CylinderGeometry(0.44, 0.5, 1, 14);

// the beach inside the bend after the long run: real sand between the walls, two pools, and beds below parasols.
export function beach(ctx, people, ground) {
  const { track, quad, paint, clear, random, block } = ctx;
  const corner = [];
  for (let s = 3204; s <= 3392; s += 6) {
    const p = track.at(s);
    corner.push(local(p, p.right.wall + 1.6).setY(p.y - 0.02));
  }
  const heart = new T.Vector3(806, track.at(3300).y + 0.06, 192);
  // the sand lies on the ground as it is, in rings around its middle.
  const lie = (p, t) => {
    const v = p.clone().lerp(heart, t);
    return v.setY(Math.max(v.y, ground(v.x, v.z) + 0.13));
  };
  for (let i = 1; i < corner.length; i++)
    for (let k = 0; k < 12; k++) quad(paint(sand), lie(corner[i - 1], k / 12), lie(corner[i], k / 12), lie(corner[i], (k + 1) / 12), lie(corner[i - 1], (k + 1) / 12), 0, 0, 1, 1, 900);
  const map = panel(512, 512, water),
    pool = new T.MeshLambertMaterial({ map, side: T.DoubleSide });
  const here = plan(790, 190, heart.y, 90);
  clear(here.p, 66, 60);
  for (const [u0, u1, v0, v1] of [[-15, 9, -9, 3], [14, 26, -10, 0]]) {
    quad(pool, here.at(u0, v0, 0.34), here.at(u1, v0, 0.34), here.at(u1, v1, 0.34), here.at(u0, v1, 0.34), 0, 0, (u1 - u0) / 9, (v1 - v0) / 9, 620);
    for (const [a, b, c, d] of [[u0 - 1.4, u1 + 1.4, v0 - 1.4, v0], [u0 - 1.4, u1 + 1.4, v1, v1 + 1.4], [u0 - 1.4, u0, v0, v1], [u1, u1 + 1.4, v0, v1]]) box(ctx, here, [a, b], [c, d], [-0.3, 0.42], 0xe9e2d2, 500);
  }
  // rows of beds towards the road, and small tents behind them.
  for (let u = -28; u <= 30; u += 4.4)
    for (const v of [9, 15, 21, 27]) {
      const spot = here.at(u + random(), v, 0.05),
        edge = Math.hypot(spot.x - 790, spot.z - 187);
      if (edge > 34 || (v < 12 && random() < 0.3)) continue;
      parasol(ctx, spot, [0xf6f4ec, 0xf28a3c, 0x23a7ad, 0xf0719a][Math.floor(random() * 4)], 2.8);
      for (const k of [-0.8, 0.8]) block({ x: spot.x, z: spot.z, y: spot.y, h: here.p.h }, k, 0.9, 0.05, 0.7, 0.32, 1.9, 0xf2efe6, 0, 300);
      if (random() < 0.5) people.wait({ x: spot.x + random(), z: spot.z + 1 + random(), h: Math.PI }, spot.y);
    }
  for (let i = 0; i < 6; i++) {
    const tent = plan(816, 163 + i * 7.2, heart.y, 90);
    clear(tent.p, 6, 5);
    for (const u of [-2.6, 2.6]) for (const v of [-2.2, 2.2]) block({ ...tent.p, ...tent.at(u, v, 0) }, 0, 0, 0, 0.14, 2.7, 0.14, white, 0, 420);
    gable(ctx, tent, [-3, 3], [-2.6, 2.6], 2.7, 3.7, i % 2 ? 0xf6f4ec : 0x23a7ad, 700);
    box(ctx, tent, [-2.4, 2.4], [-2, 2], [0, 0.4], 0xe7dfcd, 300);
  }
  const bar = plan(845, 203, ground(845, 203), 90);
  clear(bar.p, 10, 7);
  box(ctx, bar, [-5, 5], [-3.2, 3.2], [0, 4], teal, 700);
  box(ctx, bar, [-5.6, 5.6], [-3.8, 3.8], [4, 4.6], 0xf1f0ea, 700);
  box(ctx, bar, [-4, 4], [3.2, 3.3], [1.1, 2.7], ink, 420);
  for (const s of [-1, 1]) block(bar.p, s * 5.7, 0, 0, 0.1, 4.6, 0.1, steel, 0, 300);
}
