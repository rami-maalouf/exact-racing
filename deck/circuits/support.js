import * as T from "../three.js";
import { panel } from "../armco.js";
import { board } from "../light.js";
import { local, anchor } from "./kit.js";

const alloy = 0x858d92,
  steel = 0x454e53,
  white = 0xe4e5df,
  black = 0x181e22;
const teams = [white, 0x17476c, 0x8c1321, 0x37393d, 0xe98323, 0xa9b1b8, 0x202531];

// rolling-stock and workshop positions use the adjacent service yard height.
// the trucks share the scenery's instanced meshes and never enter the race.
export function transport(ctx, ground, x, z, h, count, spacing = 4.5) {
  const { block, clear, random } = ctx;
  const p = { x, z, h, y: 0 };
  clear(p, spacing * count, 23);
  for (let i = 0; i < count; i++) {
    if (random() < 0.12) continue;
    const q = { ...local(p, (i - (count - 1) / 2) * spacing, 0, random() * 2.7 - 1.35), h };
    q.y = ground(q.x, q.z);
    const body = teams[Math.floor(i / 3) % teams.length],
      cab = i % 3 ? white : body;
    block(q, 0, 0, -0.29, 2.26, 1.14, 15.7, black);
    block(q, 0, -1.55, 0.74, 2.51, 3.31, 12.95, body);
    block(q, 0, -1.55, 4.04, 2.51, 0.075, 12.91, white);
    block(q, 0, -1.55, 1.23, 2.56, 0.19, 12.91, alloy);
    block(q, 0, 6.73, 0.6, 2.47, 3.04, 3.1, cab);
    block(q, 0, 7.3, 1.94, 2.54, 1.15, 2.14, 0x243342);
    block(q, 0, -8.06, 1.06, 2.36, 2.95, 0.14, alloy);
    for (const a of [-6.55, -5.24, 4.46, 7.34]) block(q, 0, a, -0.12, 2.58, 1.09, 0.88, black, 0, 340);
  }
}

// a row of parked cars, side by side like the lorries above.
export function parkedRow(ctx, ground, x, z, h, count, full, spacing = 2.65) {
  const { block, random } = ctx;
  const paints = [0xe1e3e2, 0xd4d7d8, 0xb8bcbf, 0x7b8186, 0x3a4044, 0x1c1f22, 0x24406e, 0x8e1d22];
  const p = { x, z, h, y: 0 };
  for (let i = 0; i < count; i++) {
    if (random() > full) continue;
    const q = { ...local(p, (i - (count - 1) / 2) * spacing, 0, random() * 0.6 - 0.3), h };
    q.y = ground(q.x, q.z);
    // every sixth one is a van. the glass runs around the cabin.
    const van = random() < 0.16,
      color = paints[Math.floor(random() * paints.length)];
    block(q, 0, 0, 0.08, 1.66, 0.3, 3.7, black, 0, 420);
    block(q, 0, 0, 0.3, 1.78, 0.62, 4.3, color, 0, 420);
    block(q, 0, -0.25, 0.9, 1.6, van ? 0.75 : 0.42, van ? 3.6 : 2.4, 0x1d262c, 0, 420);
    block(q, 0, -0.3, van ? 1.62 : 1.31, 1.5, 0.08, van ? 3.5 : 1.7, color, 0, 420);
  }
}

export function hall(ctx, ground, x, z, h, length, depth, height) {
  const { block, clear, facade, glass } = ctx;
  const p = { x, z, y: ground(x, z), h };
  clear(p, depth + 2, length + 2);
  block(p, 0, 0, -5, depth, 5 + height, length, 0x7c8082);
  block(p, 0, 0, height, depth + 1.3, 0.48, length + 0.92, white);
  for (const edge of [-depth / 2, depth / 2]) {
    facade(p, edge * 1.004, 0, height - 2.8, length - 0.4, 2.13, glass);
    block(p, edge, 0, height - 3.16, 0.82, 0.37, length, alloy);
    for (let j = 3.8 - length / 2; j < length / 2 - 2; j += 7.6) {
      block(p, edge, j, 0, 0.32, height - 3, 6.86, steel);
      block(p, edge, j - 3.51, -2, 0.54, height + 2, 0.42, white);
      block(p, edge, j, height + 0.48, 3.6, 0.4, 1.3, alloy);
    }
  }
}

export const spot = (x, z) => Math.floor(x / 5) * 4096 + Math.floor(z / 5);
// the ground between the barriers and a little more.
export function course(track) {
  const cells = new Set();
  for (const p of track.points)
    for (let d = -p.left.wall - 9; d < p.right.wall + 9; d += 2.5) {
      const { x, z } = local(p, d);
      cells.add(spot(x, z));
    }
  return cells;
}

// cars of the people who came. a park is full to its rim, with ways between the rows.
export function parked(ctx, ground, road, [x, z, h, length, depth], share) {
  const { block, random, built } = ctx;
  const paints = [0xd9dbdb, 0x1c1f22, 0x7b8186, 0x9b1e22, 0x24406e, 0x3a4044, 0xb8bcbf, 0x53646b];
  const p = { x, z, h, y: 0 };
  for (let side = 3 - depth / 2; side < depth / 2 - 2; side += 7.6)
    for (let a = 2 - length / 2; a < length / 2 - 1; a += 2.7) {
      if (random() > share) continue;
      const q = { ...local(p, side, 0, a), h };
      if (built(q.x, q.z) || road.has(spot(q.x, q.z))) continue;
      q.y = ground(q.x, q.z);
      const van = random() < 0.12;
      block(q, 0, 0, 0.25, 4.3, van ? 1.5 : 0.62, 1.78, paints[Math.floor(random() * paints.length)], 0, 360);
      block(q, 0.2, 0, van ? 1.75 : 0.87, van ? 3.9 : 2.3, 0.5, 1.6, van ? 0xe0e2e0 : 0x20272d, 0, 360);
    }
}

function marshalPost(ctx, ground, s, boards, slot) {
  const side = Math.sign(s);
  s = Math.abs(s);
  const { track, block, clear, beam, solid, stone, random } = ctx;
  const r = track.at(s);
  const offset = side * ((side < 0 ? r.left : r.right).wall + 3.68);
  const p = anchor(r, offset);
  if (side > 0) p.h += Math.PI;
  p.y = Math.max(ground(p.x, p.z), p.y - 0.16);
  clear(p, 5, 7);
  block(p, 0, 0, -4, 3, 4.53, 5.44, alloy);
  block(p, -1.2, 0, 0.52, 0.24, 2.68, 5.4, steel);
  block(p, 0, 0, 3.16, 3.42, 0.32, 5.88, white);
  for (const a of [-2.55, 2.55]) {
    block(p, 1.2, a, 0.43, 0.11, 2.82, 0.11, steel);
    block(p, 0, a, 0.5, 2.76, 0.92, 0.14, white);
  }
  for (const a of [-1.53, -0.36, 1.37]) {
    // the last one stands at the rail with a flag.
    const inside = 0.83 - random() * 0.6,
      x = a > 1 ? 0.93 : inside;
    block(p, x, a, 0.47, 0.3, 0.87, 0.37, steel);
    block(p, x, a, 1.32, 0.4, 0.67, 0.47, 0xe74a0f);
    block(p, x, a, 1.52, 0.42, 0.089, 0.49, white);
    solid(local(p, x, 2.1, a), 0.26, 0.32, 0.26, 0xd39878, 0, 0, 0, 340, stone);
    block(p, x, a, 2.2, 0.26, 0.11, 0.27, white);
  }
  ctx.flags.hold(p, 1.41, 1.84, 1.21, s);
  beam(local(p, 0, 0, 2.51), local(p, 0, 6.2, 2.51), 0.07, alloy);
  block(p, 0, 2.51, 4.25, 0.17, 0.8, 0.44, white);

  // the number is readable on approach, whichever side the post is on.
  const corner = (x, h) => local(p, x * -side, 2.68 + h, side * 2.96);
  ctx.quad(
    boards,
    corner(-1, 0),
    corner(1, 0),
    corner(1, 0.75),
    corner(-1, 0.75),
    (slot % 8) / 8,
    1 - (Math.floor(slot / 8) + 1) / 8,
    1 / 8,
    1 / 8,
    260,
  );
}

// a low frequency update is enough for the spectator screens. share the
// texture across both sides of the circuit and leave the rest of the scene static.
export function screens(ctx, ground, sites) {
  const { track, block, clear, sign, beam } = ctx;
  const map = panel(512, 288, () => {});
  const screen = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
  const c = map.image.getContext("2d");
  const bounds = new T.Box3();
  for (const p of track.points) bounds.expandByPoint(new T.Vector3(p.x, 0, p.z));
  const centre = bounds.getCenter(new T.Vector3()),
    extent = bounds.getSize(new T.Vector3());
  const scale = 181 / Math.max(extent.x, extent.z);
  const point = (p) => [382 + (p.x - centre.x) * scale, 160 + (p.z - centre.z) * scale];
  const outline = new Path2D();
  track.points.forEach((p, i) => {
    if (i % 3 === 0) outline.lineTo(...point(p));
  });
  outline.closePath();

  // a screen stands on the ground, or at this height on a building. it is as large as its last number says.
  for (const [x, z, h, y = ground(x, z), k = 1] of sites) {
    const p = { x, z, y, h };
    clear(p, 16 * k, 7 * k);
    for (const i of [-1, 1]) {
      block(p, 5.98 * i * k, 0, -4 * k, 0.83 * k, 17 * k, 0.83 * k, steel);
      beam(local(p, 5.98 * i * k, 0, 4.2 * k), local(p, 5.98 * i * k, 9.1 * k, 0), 0.34 * k, alloy);
    }
    block(p, 0, 0, 5.2 * k, 15.5 * k, 8.94 * k, 0.92 * k, black);
    sign(p, 0, -0.475 * k, 5.45 * k, 15 * k, 8.4375 * k, screen);
  }
  let last;
  return (state) => {
    const tick = Math.floor(state.time);
    if (last === tick) return;
    last = tick;
    c.fillStyle = "#132032";
    c.fillRect(0, 0, 512, 288);
    c.fillStyle = "#d92c16";
    c.fillRect(0, 0, 512, 54);
    c.fillStyle = "#fff";
    c.font = "italic 900 33px Archivo,Arial";
    c.fillText(track.name.toUpperCase(), 22, 40, 470);
    c.lineJoin = "round";
    c.lineWidth = 6;
    c.strokeStyle = "#e1e7eb";
    c.stroke(outline);
    for (const [i, car] of state.cars.entries()) {
      c.beginPath();
      c.arc(...point(track.at(car.s)), 8, 0, Math.PI * 2);
      c.fillStyle = i === 0 ? "#ff4827" : "#fed23c";
      c.fill();
    }
    c.fillStyle = "#fff";
    c.font = "900 36px Archivo,Arial";
    c.fillText(state.phase === "menu" ? "EXACT" : "LAP  " + state.lap + " / 2", 24, 122);
    c.font = "italic 900 61px Archivo,Arial";
    c.fillText(
      state.phase === "menu" ? "RACING" : Math.floor(tick / 60) + ":" + String(tick % 60).padStart(2, "0"),
      21,
      194,
      225,
    );
    c.fillStyle = "#eb421b";
    c.fillRect(22, 219, 194, 13);
    map.needsUpdate = true;
  };
}

// the posts of the marshals: how far along the lap, less than nothing on the left, and the number.
export function marshalPosts(ctx, ground, posts) {
  const map = panel(1024, 384, (c) => {
    c.fillStyle = "#eee9df";
    c.fillRect(0, 0, 1024, 384);
    c.fillStyle = "#141e26";
    c.font = "900 35px Archivo,Arial";
    c.textAlign = "center";
    c.textBaseline = "middle";
    posts.forEach(([, number], i) =>
      c.fillText("M" + number, (i % 8) * 128 + 64, Math.floor(i / 8) * 48 + 26, 118),
    );
  });
  const boards = board({ map });
  posts.forEach(([s], i) => marshalPost(ctx, ground, s, boards, i));
}

export function support(ctx, ground) {
  // approximate post locations from the event diagrams.
  const posts = ctx.spa
    ? [
        [-292, "19C"],
        [-406, 1],
        [-484, "1B"],
        [-852, "1C"],
        [1026, 2],
        [-1290, 3],
        [1416, 4],
        [-1676, "4B"],
        [1964, "4C"],
        [-2404, 5],
        [-2638, 7],
        [2774, "7B"],
        [-2980, 8],
        [-3118, "8B"],
        [3284, 9],
        [3562, "9B"],
        [3790, 10],
        [3948, "10B"],
        [4108, 11],
        [4468, 12],
        [-4600, "12B"],
        [4744, 13],
        [-4942, 14],
        [-5154, 15],
        [-5288, "15B"],
        [-5548, "15C"],
        [5880, 16],
        [6276, 17],
        [-6696, 18],
        [6826, 19],
        [-6936, "19B"],
      ]
    : [
        [22, 0],
        [-314, 1],
        [-416, 2],
        [-466, 3],
        [426, 4],
        [-516, 5],
        [814, 6],
        [1108, 7],
        [-1376, 8],
        [1430, 9],
        [-1420, 10],
        [-1614, "10A"],
        [1764, 11],
        [1916, 12],
        [-2190, 13],
        [2278, 14],
        [-2376, "14A"],
        [2452, 15],
        [-2548, "15A"],
        [2690, 16],
        [2806, 17],
        [2950, "17A"],
        [3064, 18],
        [-3096, 19],
        [3162, 20],
        [-3292, 21],
        [3502, "21B"],
        [-3568, 22],
        [-3776, 23],
        [3906, 24],
        [-4022, 25],
        [4114, 26],
        [-4202, 27],
      ];
  marshalPosts(ctx, ground, posts);
  if (ctx.spa) {
    transport(ctx, ground, -20, -168, 1.03, 19);
    transport(ctx, ground, 49, -82, 1.03, 14);
    transport(ctx, ground, 334, -120, -0.72, 16);
    transport(ctx, ground, 379, -167, -0.72, 14);
    transport(ctx, ground, 390, -70, -1.27, 9);
    hall(ctx, ground, 187, 49, 2.57, 45, 17, 7.5);
    hall(ctx, ground, 36, -181, 2.18, 41, 14, 6.7);
    hall(ctx, ground, 343, -262, 1.95, 55, 14, 7.5);
    return screens(ctx, ground, [
      [-232, -381, -0.63],
      [313, -15, 1.86],
      [442, 84, 2.01],
      [111, 110, -0.35],
    ]);
  }
  transport(ctx, ground, -255, -42, -0.26, 26);
  transport(ctx, ground, -84, -81, -0.26, 19);
  transport(ctx, ground, -356, -26, 2.45, 9);
  transport(ctx, ground, -25, 78, 1.33, 18);
  hall(ctx, ground, -147, -175, -0.07, 82, 24, 8.4);
  hall(ctx, ground, -478, -323, 2.53, 96, 28, 6.9);
  hall(ctx, ground, 106, -156, 1.09, 115, 17, 7.7);
  hall(ctx, ground, -250, 119, 1.31, 70, 22, 9.3);
  return screens(ctx, ground, [
    [-408, 57, -2.19],
    [-931, -726, -0.55],
    [-97, -610, 1.33],
    [-295, -269, 1.41],
  ]);
}
