import { panel, weather } from "../../armco.js";
import * as T from "../../three.js";
import { bleacher } from "../grandstands.js";
import { local } from "../kit.js";
import { stand } from "../sites.js";

// what stands at the circuit of austin. the laser points of 2017 give each place, width and height, and the
// picture of august 2024 gives what came later. colours and the parts between the points are a guess.
const white = 0xe9e9e4,
  steel = 0x8b9297,
  dark = 0x2c3136,
  concrete = 0xb7b3a8,
  cream = 0xd8d1be,
  crimson = 0x9e1b1c,
  pane = 0x24333d;

// a place on the map that looks to `turn`, in degrees from the east to the south.
const facing = (x, z, y, turn) => ({ x, z, y, h: (turn * Math.PI) / 180 });

// a lattice between two points: its lower and upper chords on both sides, posts and diagonals.
function lattice({ beam }, a, b, { deep, wide, bay = 3, r = 0.16, colour = steel, range = 900 }) {
  const way = b.clone().sub(a),
    n = Math.max(1, Math.round(way.length() / bay)),
    out = new T.Vector3(-way.z, 0, way.x).normalize().multiplyScalar(wide / 2);
  const at = (i, side, up) => a.clone().addScaledVector(way, i / n).addScaledVector(out, side).add(new T.Vector3(0, up, 0));
  for (const side of [-1, 1]) {
    for (const up of [0, deep]) beam(at(0, side, up), at(n, side, up), r * 1.4, colour, false, range + 500);
    for (let i = 0; i < n; i++) {
      beam(at(i, side, 0), at(i, side, deep), r, colour, false, range);
      beam(at(i, side, i % 2 ? deep : 0), at(i + 1, side, i % 2 ? 0 : deep), r, colour, false, range);
    }
    beam(at(n, side, 0), at(n, side, deep), r, colour, false, range);
  }
  for (let i = 0; i <= n; i++) for (const up of [0, deep]) beam(at(i, -1, up), at(i, 1, up), r * 0.8, colour, false, 420);
}

// four legs with a cross between them.
function pylon({ beam }, p, low, high, wide, colour = steel, range = 900) {
  const corner = (i, up) => local(p, i & 1 ? wide / 2 : -wide / 2, up, i & 2 ? wide / 2 : -wide / 2);
  const n = Math.max(1, Math.round((high - low) / wide));
  for (let i = 0; i < 4; i++) beam(corner(i, low), corner(i, high), 0.2, colour, false, range + 500);
  for (let k = 0; k < n; k++) {
    const u = low + ((high - low) * k) / n,
      v = low + ((high - low) * (k + 1)) / n;
    for (const [i, j] of [[0, 1], [1, 3], [3, 2], [2, 0]]) {
      beam(corner(k % 2 ? i : j, u), corner(k % 2 ? j : i, v), 0.12, colour, false, 620);
      beam(corner(i, v), corner(j, v), 0.12, colour, false, 620);
    }
  }
}

// a sheet from rows of points, seen from both sides.
function sheet(ctx, rows, material, range = 0) {
  const pos = [],
    uv = [],
    idx = [],
    n = rows[0].length;
  rows.forEach((row, i) =>
    row.forEach((p, j) => {
      pos.push(p.x, p.y, p.z);
      uv.push(j / (n - 1), i / (rows.length - 1));
      if (i && j) {
        const k = i * n + j;
        idx.push(k - n - 1, k - n, k, k - n - 1, k, k - 1);
      }
    }),
  );
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(idx);
  geometry.computeVertexNormals();
  return ctx.mesh(geometry, material, range);
}

const cloth = (color = 0xf3f2ec, emissive = 0x5e6063, side = T.DoubleSide) => new T.MeshLambertMaterial({ color, emissive, side });

// glass between posts, with a pale floor line. one picture is six metres of a storey.
function windows(texture) {
  const map = panel(512, 256, (c) => {
    c.fillStyle = "#2a3b46";
    c.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 4; i++) {
      const sky = c.createLinearGradient(0, 0, 0, 256);
      sky.addColorStop(0, "#6f8ea1");
      sky.addColorStop(0.55, i % 2 ? "#42596a" : "#36505f");
      sky.addColorStop(1, "#1d2b34");
      c.fillStyle = sky;
      c.fillRect(i * 128 + 5, 16, 118, 226);
    }
    c.fillStyle = "#c9ccca";
    c.fillRect(0, 0, 512, 14);
    c.fillRect(0, 244, 512, 12);
    for (let i = 0; i <= 4; i++) c.fillRect(i * 128 - 3, 0, 6, 256);
  });
  map.wrapS = map.wrapT = T.RepeatWrapping;
  return weather(new T.MeshLambertMaterial({ map, side: T.DoubleSide }), texture("wear"));
}

// the stand along the start: a low tier at the fence, a terrace, a storey of glass, the steep upper tier, and over it
// a white roof of cloth whose front edge hangs in bows between its frames.
function main(ctx, people, glass) {
  const { track, block, beam, quad, paint, clear } = ctx,
    turn = -54.5,
    long = 137,
    p = facing(76, 90, 0, turn);
  const spot = (side) => ({ x: p.x + side * Math.cos(p.h), z: p.z + side * Math.sin(p.h) });
  bleacher(ctx, people, stand(track, { ...spot(7), y: 156, turn, length: long, rows: 10, first: 0.9, rise: 0.27, seats: "steel" }));
  // in the afternoon the sun stands behind the roof, so nobody in the upper tier sits in it.
  const shaded = { ...people, seat: (p, side, along, foot) => people.seat(p, side, along, foot, 0, 0.5) };
  bleacher(ctx, shaded, stand(track, { ...spot(-1), y: 159, turn, length: long, rows: 23, first: 4.2, rise: 0.4, seats: "steel" }));
  clear({ ...spot(-15), h: p.h }, 40, long + 6);
  // the terrace and the rooms below the upper tier.
  block(p, -14, 0, 152, 25, 7, long + 2, concrete, 0, 1400);
  for (let a = -long / 2; a < long / 2 - 1; a += 6) quad(glass, local(p, -4.4, 159, a), local(p, -4.4, 159, a + 6), local(p, -4.4, 162.6, a + 6), local(p, -4.4, 162.6, a), 0, 0, 1, 1, 900);
  // the back wall: four floors behind a skin of thin ribs.
  block(p, -29.5, 0, 153, 8.6, 25.4, long, 0xa9adab, 0, 1600);
  for (const y of [163, 167, 171.5, 175.5]) block(p, -34, 0, y, 0.9, 0.5, long + 0.6, white, 0, 1200);
  for (let a = -long / 2; a <= long / 2; a += long / 36) block(p, -34.1, a, 158, 0.35, 20, 0.22, steel, 0, 700);
  // photographs show both ends behind bright steel with thin ribs, as wide as the stairs behind them.
  for (const end of [-1, 1]) {
    block(p, -29.8, end * (long / 2 + 0.5), 153, 10.4, 26, 1.2, 0xe3e6e6, 0, 1800);
    for (let d = -34.6; d < -24.7; d += 0.82) block(p, d, end * (long / 2 + 1.14), 157, 0.1, 21.6, 0.1, 0xbfc5c7, 0, 420);
  }
  block(p, -41.5, 0, 162.4, 15, 0.7, long - 12, white, 0, 1100);
  for (let a = -long / 2 + 8; a < long / 2; a += 12) block(p, -48, a, 153, 0.35, 9.4, 0.35, steel, 0, 500);
  // the roof.
  const bays = 9,
    wide = long / bays,
    rows = [];
  for (let i = 0; i <= 8; i++) {
    const u = i / 8,
      row = [];
    for (let j = 0; j <= bays * 6; j++) {
      const t = (j % 6) / 6,
        bow = Math.sin(Math.PI * t);
      row.push(local(p, -bow * 2.6 * (1 - u) - 25 * u, 178.4 - 2.6 * u - bow * (1.5 - 0.9 * u), (j / 6) * wide - long / 2));
    }
    rows.push(row);
  }
  // the sun comes through the cloth, so it is bright from below as well.
  sheet(ctx, rows, cloth(0xf3f2ec, 0x5e6063, T.FrontSide));
  sheet(ctx, rows, cloth(0xd9dbdc, 0xa3a5a4, T.BackSide));
  for (let k = 0; k <= bays; k++) {
    const a = k * wide - long / 2;
    beam(local(p, 0.5, 178.3, a), local(p, -26, 175.6, a), 0.5, white, false, 1500);
    beam(local(p, -4, 177.6, a), local(p, -25.5, 170, a), 0.34, white, false, 1100);
    beam(local(p, -25, 163, a), local(p, -25, 178.4, a), 0.6, white, false, 1300);
    if (k < bays) for (let i = 0; i < 6; i++) beam(rows[0][k * 6 + i], rows[0][k * 6 + i + 1], 0.16, white, false, 900);
  }
  // the low rows on both sides of it.
  bleacher(ctx, people, stand(track, { x: -2, z: 35, y: 158, turn, length: 52, rows: 7, first: 1.4, rise: 0.3, seats: "steel" }));
  bleacher(ctx, people, stand(track, { x: 183.5, z: 174.5, y: 157.4, turn, length: 116, rows: 7, first: 1.4, rise: 0.3, seats: "steel" }));
}

// pale stone in low courses. one picture is four metres wide and high.
function masonry() {
  let seed = 7;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const map = panel(256, 256, (c) => {
    c.fillStyle = "#a79a80";
    c.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 16)
      for (let x = -20 * random(); x < 256; ) {
        const wide = 22 + 44 * random();
        c.fillStyle = `hsl(${36 + 6 * random()},${17 + 8 * random()}%,${66 + 10 * random()}%)`;
        c.fillRect(x + 1, y + 1, wide - 2, 14);
        x += wide;
      }
  });
  return new T.MeshLambertMaterial({ map, side: T.DoubleSide });
}

// a wall of this stone from one corner to the next, each given as metres to the right and ahead of p.
function clad({ quad }, stone, p, from, to, low, high) {
  const at = ([side, along], y) => local(p, side, y, along);
  quad(stone, at(from, low), at(to, low), at(to, high), at(from, high), 0, low / 4, Math.hypot(to[0] - from[0], to[1] - from[1]) / 4, (high - low) / 4, 1500);
}

// the end of the pit house at the last bend, as a photograph from an airplane shows it: a grey skin over two floors with one
// long window and a small one, the ground floor behind it, and a corner of dark glass above the lane.
function gable({ block, quad }, p, end) {
  const joint = 0x8b908f,
    glass = new T.MeshStandardMaterial({ color: 0x20282c, metalness: 0.62, roughness: 0.2, side: T.DoubleSide });
  block(p, -14.15, end - 0.2, 5, 21.9, 10.35, 0.5, 0xb6bab9, 0, 1800);
  block(p, -14.15, end - 0.2, 15.35, 22.3, 0.3, 0.7, white, 0, 1800);
  for (let d = -22.7; d < -4; d += 2.43) block(p, d, end - 0.46, 5, 0.05, 10.3, 0.04, joint, 0, 420);
  block(p, -14.15, end - 0.46, 10, 21.9, 0.05, 0.04, joint, 0, 420);
  for (const [d, y, wide, high] of [[-10.35, 8.1, 9.8, 0.85], [-22.8, 7.6, 1.8, 1]]) block(p, d, end - 0.47, y, wide, high, 0.08, pane, 0, 1200);
  for (const d of [-24, -15.9, -6]) block(p, d, end - 0.6, 13.6, 0.4, 0.3, 0.35, 0xf0f0ea, 0, 420);
  block(p, -12.6, end - 0.05, -0.5, 24.6, 5.5, 0.2, 0x7d7f7c, 0, 1200);
  for (const [d, wide] of [[-20.6, 2.4], [-12.4, 5.2], [-6, 5.2]]) block(p, d, end - 0.16, 0, wide, 3.1, 0.1, 0x1c2125, 0, 800);
  // the corner of glass, with a floor below each storey and thin bars.
  const [near, far, back, front] = [end - 0.45, end + 6.15, -3.25, 1.1];
  for (const [a, b] of [[[back, near], [front, near]], [[front, near], [front, far]], [[front, far], [back, far]]])
    quad(glass, local(p, a[0], 5.6, a[1]), local(p, b[0], 5.6, b[1]), local(p, b[0], 14.9, b[1]), local(p, a[0], 14.9, a[1]), 0, 0, 1, 1, 1500);
  const ring = (y, high, out, colour, range) => block(p, (back + front) / 2, (near + far) / 2, y, front - back + out, high, far - near + out, colour, 0, range);
  ring(5.05, 0.6, 0.24, white, 1500);
  ring(10, 0.3, 0.14, 0xc9ccca, 1200);
  for (const y of [7.8, 12.5]) ring(y, 0.07, 0.07, 0x59636a, 420);
  for (const [d, a] of [[front, near], [front, far], [front, (near + far) / 2], [(back + front) / 2, near]]) block(p, d, a, 5.6, 0.1, 9.3, 0.1, 0x9aa3a8, 0, 700);
}

// the end at the way out of the pits: two open terraces between columns, and a closed wall at the paddock.
function terraces({ block, quad }, glass, p, end, deep) {
  const middle = end - deep / 2;
  block(p, -20, middle, -3, 10.2, 18.3, deep, cream, 0, 1600);
  block(p, -7.5, end - deep, 0, 14.8, 5.2, 0.3, 0x2a2f33, 0, 1200);
  for (const y of [5.2, 10]) {
    block(p, -7.1, middle, y, 15.6, 0.6, deep, white, 0, 1500);
    quad(glass, local(p, -14.9, y + 0.6, end - deep + 0.05), local(p, -0.3, y + 0.6, end - deep + 0.05), local(p, -0.3, y + 4.8, end - deep + 0.05), local(p, -14.9, y + 4.8, end - deep + 0.05), 0, 0, 2.4, 1, 1500);
    for (const row of [0, 1]) block(p, -7.6, end - 0.8 - row, y + 0.6, 13.4, 0.5 + 0.35 * row, 0.55, 0x3f464b, 0, 620);
    block(p, -7.1, end + 0.06, y + 1.5, 15.7, 0.08, 0.07, steel, 0, 420);
    block(p, -7.1, end + 0.06, y + 0.7, 15.6, 0.7, 0.04, 0x9fb4ba, 0, 620);
  }
  for (const d of [-14.4, -10, -5.5, -1]) block(p, d, end - deep + 1.6, 5.8, 0.75, 9.1, 0.75, cream, 0, 900);
}

// the pits lie on the left: a wall, the lane, and the long house with two floors of glass over its garages.
function pits(ctx, glass) {
  const { block, beam, quad, paint, clear } = ctx,
    long = 362,
    p = facing(161, 83, 155, 127.4),
    // so deep are the terraces at the far end.
    open = 4.6,
    team = [0x1d3f72, 0xb3261e, 0xd9d9d2, 0x23705a, 0xc87a1c, 0x2b2f35, 0x5b8db8, 0x7b1f3a, 0x3f6f3b, 0x8d9094, 0x1b6f86];
  const half = long / 2;
  clear({ ...local(p, -12.5), h: p.h }, 30, long);
  // the lane: a fast one at the wall, a line, and the place before the garages.
  for (let a = -half - 20; a < half; a += 14) {
    const b = Math.min(a + 14, half + 20);
    const strip = (from, to, up, colour, range) => quad(paint(colour), local(p, from, up, a), local(p, from, up, b), local(p, to, up, b), local(p, to, up, a), 0, 0, 1, 1, range);
    strip(0, 21.6, 0.02, 0x4b4d4f, 1100);
    strip(11.7, 11.85, 0.05, 0xdeded8, 500);
    strip(0, 6, 0.04, 0x9a9a94, 900);
  }
  // the garages.
  const bays = 34,
    span = (long - open) / bays;
  for (let i = 0; i < bays; i++) {
    const a = -half + (i + 0.5) * span,
      tint = team[Math.floor(i / 3.1) % team.length];
    block(p, -12.6, a, -3, 24.6, 8.2, span + 0.05, cream, 0, 1500);
    for (const d of [-0.25, 0.25]) {
      block(p, -0.18, a + d * span, 0, 0.3, 3.7, span * 0.42, 0x15191d, 0, 800);
      block(p, 0.05, a + d * span, 3.5, 0.3, 0.6, span * 0.45, tint, 0, 800);
    }
    block(p, 0.3, a + span / 2, 0, 0.7, 5.2, 0.55, white, 0, 800);
    // two floors of glass, each behind a balcony.
    for (const [side, y, up] of [[-3.2, 5.8, 4.2], [-3.2, 10.5, 4]]) {
      quad(glass, local(p, side, y, a - span / 2), local(p, side, y, a + span / 2), local(p, side, y + up, a + span / 2), local(p, side, y + up, a - span / 2), 0, 0, span / 6, 1, 1500);
      const back = -25.1;
      quad(glass, local(p, back, y, a + span / 2), local(p, back, y, a - span / 2), local(p, back, y + up, a - span / 2), local(p, back, y + up, a + span / 2), 0, 0, span / 6, 1, 1100);
    }
    for (const y of [5.2, 10]) {
      block(p, -12.2, a, y, 25.8, 0.6, span + 0.05, white, 0, 1500);
      block(p, 0.55, a, y + 1.5, 0.07, 0.08, span, steel, 0, 420);
      block(p, 0.55, a, y + 0.75, 0.04, 0.65, span, 0x9fb4ba, 0, 520);
    }
    beam(local(p, 1.6, 10.6, a + span / 2), local(p, 3.4, 15, a + span / 2), 0.24, steel, true, 700);
  }
  // the inside is dark behind the glass, and a thin roof reaches out over all of it.
  block(p, -14.1, -open / 2, 5.8, 21, 9.3, long - open - 1, pane, 0, 1500);
  block(p, -10.6, 1, 14.9, 30.4, 0.45, long + 3, white, 0, 2200);
  block(p, 4.7, 1, 14.75, 0.35, 0.75, long + 3, 0xc9ccca, 0, 1800);
  // the pale lane throws its light up under the roof.
  const soffit = new T.MeshLambertMaterial({ color: 0x9a9c9c, emissive: 0x6f7475 });
  quad(soffit, local(p, -4, 14.87, half + 2), local(p, 4.6, 14.87, half + 2), local(p, 4.6, 14.87, -half - 0.5), local(p, -4, 14.87, -half - 0.5), 0, 0, 1, 1, 1500);
  gable(ctx, p, -half);
  terraces(ctx, glass, p, half, open);
  // the machines for the cold air.
  for (let i = 0; i < 26; i++) {
    const [w, high, d] = [[3.4, 2.1, 5.2], [2.4, 1.5, 2.6], [5.2, 2.7, 7.5]][i % 3];
    block(p, -15 - 3.1 * ((i * 7) % 4), -half + 9 + i * 13.6, 15.3, w, high, d, i % 4 ? 0xdedfdb : 0xb4b9bb, 0, 1300);
  }
  // the stands of the teams on the wall.
  for (let i = 0; i < 11; i++) {
    const a = -half + 60 + i * 27;
    block(p, 20.4, a, 0, 1.9, 0.9, 8.6, 0x373c42);
    block(p, 20.4, a, 2.7, 2.8, 0.2, 9, dark);
    block(p, 19.1, a, 2.3, 0.2, 0.5, 9, team[i]);
    for (const end of [-4.2, 0, 4.2]) block(p, 20.4, a + end, 0.9, 0.2, 1.8, 0.13, steel);
  }
  // the hall behind the last bend, in two halves. its walls at the lane and at the pit house are stone, with two long bands
  // of windows, and the side of the last bend is grey sheets with a gate.
  const stone = masonry(),
    west = facing(-16.5, -74.8, 155, 37.4);
  for (const [side, along, wide, deep] of [[0, 0, 70.8, 26.3], [4.5, 27.9, 64.2, 29.5]]) {
    clear({ ...local(west, side, 0, along), h: west.h }, wide + 8, deep + 8);
    block(west, side, along, -3, wide, 10.9, deep, 0xa9adab, 0, 1500);
    block(west, side, along, 7.9, wide + 0.8, 0.5, deep + 0.8, white, 0, 1500);
  }
  for (const [from, to] of [[[-35.5, -4], [-35.5, -13.25]], [[-35.5, -13.25], [35.5, -13.25]], [[35.5, -13.25], [35.5, 13.1]], [[36.7, 13.1], [36.7, 42.7]]]) clad(ctx, stone, west, from, to, 0, 7.9);
  for (const low of [1.2, 4.9]) {
    quad(glass, local(west, -24, low, -13.35), local(west, 31, low, -13.35), local(west, 31, low + 1.7, -13.35), local(west, -24, low + 1.7, -13.35), 0, 0, 9, 1, 1200);
    for (const y of [low - 0.12, low + 1.66]) block(west, 3.5, -13.39, y, 55.4, 0.14, 0.22, 0x858b8e, 0, 620);
  }
  for (const side of [-24.2, 31.2]) block(west, side, -13.39, 0, 0.3, 7.9, 0.24, 0x858b8e, 0, 620);
  for (let a = -1; a < 13; a += 3) block(west, -35.44, a, 0, 0.1, 7.8, 0.08, 0x8b908f, 0, 420);
  block(west, -35.5, 5, 0.1, 0.14, 3.9, 11, 0x2a2f33, 0, 900);
  block(west, -35.6, -8.8, 0, 0.3, 3.3, 5, 0x20282e, 0, 900);
  block(west, -35.8, -8.8, 3.3, 0.7, 0.6, 5.6, crimson, 0, 900);
  block(west, 35.55, 4, 0, 0.14, 2.7, 2.6, 0x23282c, 0, 620);
  // the low house at the way out is of the same stone.
  const low = facing(354.9, 211.2, 155, 126.5);
  block(low, 0, 0, -3, 16, 7.5, 32, 0xb3a78f, 0, 900);
  block(low, 0, 0, 4.4, 16.8, 0.4, 32.8, white, 0, 900);
  const corners = [[-8.05, -16.05], [8.05, -16.05], [8.05, 16.05], [-8.05, 16.05]];
  corners.forEach((from, i) => clad(ctx, stone, low, from, corners[(i + 1) % 4], 0, 4.4));
  for (let a = -13; a < 14; a += 6.5) for (const side of [-8.1, 8.1]) block(low, side, a, 1.1, 0.12, 1.7, 3.4, 0x2b363d, 0, 520);
}

// the black pylon at the end of the pit wall. it shows the lap and the order of the cars on both of its sides.
function scores(ctx) {
  const { block, sign, clear } = ctx,
    r = ctx.track.at(386),
    p = { ...local(r, -10.4), h: r.h };
  p.y = r.y;
  clear(p, 5, 5);
  const wide = 192,
    row = 92;
  const map = panel(wide, 1264, () => {}),
    c = map.image.getContext("2d");
  const face = new T.MeshBasicMaterial({ map, color: 0xd8d8d8 });
  block(p, 0, 0, -1, 1.1, 5, 1.1, dark, 0, 1500);
  block(p, 0, 0, 3.6, 3.5, 21.8, 1.5, 0x101316, 0, 2400);
  for (const [h, along] of [[0, -0.77], [Math.PI, -0.77]]) sign({ ...p, h: p.h + h }, 0, along, 3.8, 3.2, 21.07, face);
  let last;
  return ({ cars = [], lap = 0, phase }) => {
    const order = cars.map((car, i) => [i + 1, car.finish > 0 ? 1e6 - car.finish : car.s]).sort((a, b) => b[1] - a[1]).map(([n]) => n);
    const now = (phase === "menu" ? 0 : lap) + ":" + order;
    if (now === last) return;
    last = now;
    c.fillStyle = "#0b0d0f";
    c.fillRect(0, 0, wide, 1264);
    c.fillStyle = "#c8281c";
    c.fillRect(0, 0, wide, 168);
    c.textBaseline = "middle";
    c.textAlign = "center";
    c.fillStyle = "#fff";
    c.font = "italic 900 56px Archivo,Arial,sans-serif";
    c.fillText("EXACT", wide / 2, 88, wide - 24);
    c.font = "900 52px Archivo,Arial,sans-serif";
    c.fillText("LAP", 62, 222);
    c.fillStyle = "#ffa62b";
    c.fillText(now.split(":")[0], 146, 222);
    for (let i = 0; i < 10; i++) {
      const y = 322 + i * row;
      c.fillStyle = "#e9ebec";
      c.fillText(i + 1, 48, y);
      c.fillStyle = "#ffa62b";
      if (order[i]) c.fillText(order[i], 136, y);
    }
    map.needsUpdate = true;
  };
}

// the tower. two shafts of stairs and lifts carry a platform 70 metres up. a veil of thin red tubes leaves its roof,
// follows the shafts down, bends away and spreads out over the stage as a fan.
function tower(ctx) {
  const { block, beam, clear, mesh } = ctx,
    ground = 161.5,
    // to the right of p lies the stage.
    p = facing(420.4, -90.6, 0, 227.7);
  clear(p, 24, 24);
  // the veil in a cut from the front of the platform to the stage, and how far it reaches to each side.
  const cut = [
    [-18.5, 237, 5.2], [-13, 238.2, 5.2], [-6, 238, 5.2], [-1.5, 236.8, 5.2], [0.6, 234.6, 5.2], [0.9, 228, 5.1], [1.4, 218, 4.9], [2.4, 210, 4.7],
    [3.4, 202, 4.5], [4.2, 195, 4.4], [4.9, 188.5, 4.6], [6.6, 184, 5.6], [9.4, 181, 7.4], [13, 179.9, 9.8], [22, 179.9, 14.5], [36, 180.4, 21.5], [50, 180.9, 27.5], [66, 181.3, 31],
  ];
  const curve = new T.CatmullRomCurve3(cut.map(([t, y, w]) => new T.Vector3(t, y, w)), false, "centripetal");
  const tubes = 21,
    red = new T.MeshLambertMaterial({ color: crimson, emissive: 0x120202 });
  const points = curve.getSpacedPoints(64);
  for (let i = 0; i < tubes; i++) {
    const side = (i / (tubes - 1)) * 2 - 1;
    const line = points
      // the outer tubes of the fan end earlier, so its front edge is an arc.
      .filter(({ x }) => x < 66 - 13 * side * side)
      .map(({ x, y, z }) => local(p, x, y, side * z));
    mesh(new T.TubeGeometry(new T.CatmullRomCurve3(line), line.length, 0.17, 5), red, 0);
  }
  // rings hold the tubes together.
  for (let k = 3; k < 62; k += 3) {
    const { x, y, z } = points[k];
    const reach = x > 53 ? Math.sqrt(Math.max(0, (66 - x) / 13)) : 1;
    beam(local(p, x, y, -z * reach), local(p, x, y, z * reach), 0.16, crimson, false, 1300);
  }
  // the shafts with their landings, every 7.3 metres.
  for (const a of [-3.1, 3.1]) {
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) beam(local(p, -2 + 1.7 * i, ground, a + 1.5 * j), local(p, -2 + 1.7 * i, 232, a + 1.5 * j), 0.3, 0xb9bcb8, false, 2400);
    block(p, -2, a, ground, 2.1, 70, 1.9, 0x59626a, 0, 2400);
    for (let y = ground + 7.3; y < 230; y += 7.3) {
      block(p, -1.4 + 0.3 * ((230 - y) / 30), a, y, 5, 0.3, 4, 0xc9ccca, 0, 1500);
      beam(local(p, -3.7, y - 7.3, a - 1.5), local(p, -3.7, y, a + 1.5), 0.13, 0xb9bcb8, false, 900);
      beam(local(p, -0.3, y - 7.3, a + 1.5), local(p, -0.3, y, a - 1.5), 0.13, 0xb9bcb8, false, 900);
    }
  }
  for (let y = ground + 7.3; y < 230; y += 14.6) beam(local(p, -2, y, -1.4), local(p, -2, y, 1.4), 0.3, 0xb9bcb8, false, 1200);
  // the platform reaches out to the other side. its floor is partly glass.
  block(p, -7.6, 0, 231.2, 16.4, 0.6, 10.6, 0xd7d9d5, 0, 3000);
  for (const [side, w, along, d] of [[-15.7, 0.12, 0, 10.6], [-7.6, 16.4, 5.25, 0.12], [-7.6, 16.4, -5.25, 0.12]]) block(p, side, along, 231.8, w, 1.4, d, 0x9fb4ba, 0, 1500);
  for (const a of [-4.6, 4.6]) {
    beam(local(p, -4.2, 224, a), local(p, -14.6, 231.2, a), 0.4, 0xb9bcb8, false, 2000);
    beam(local(p, -15.2, 231.8, a), local(p, -15.2, 237.4, a), 0.22, 0xb9bcb8, false, 2000);
  }
}

// the open theatre at the foot of the tower: the stage below its white roof, and a bowl of red seats around it.
function theatre(ctx, ground) {
  const { block, beam, clear, paint } = ctx,
    p = facing(385, -130, 0, 227.7);
  clear(p, 40, 62);
  const roof = [];
  for (let i = 0; i <= 6; i++) {
    const row = [];
    for (let j = 0; j <= 14; j++) {
      const a = (j / 14) * 2 - 1,
        half = 12.6 * Math.sqrt(1 - 0.72 * a * a);
      row.push(local(p, ((i / 6) * 2 - 1) * half, 177.6 - 0.9 * a * a - 0.5 * ((i / 6) * 2 - 1) ** 2, a * 23));
    }
    roof.push(row);
  }
  sheet(ctx, roof, cloth(0xe4e5e2));
  block(p, -2, 0, 159, 22, 2.2, 44, 0x3a3d40, 0, 1200);
  block(p, -14, 0, 161, 1, 9, 46, 0x25282b, 0, 1200);
  block(p, -21, 0, 159, 14, 9, 40, concrete, 0, 1200);
  for (const a of [-21, 21]) for (const side of [-8, 7]) beam(local(p, side, 160, a), local(p, side, 177, a), 0.5, dark, false, 1200);
  // rows of seats in the arc of the bowl, as a photograph from the tower shows them: seven sectors below, and four above a
  // way that goes around. each row stands on the ground, higher than the one before it.
  const seats = paint(0x8f2a26),
    way = paint(concrete),
    pace = 5.2;
  const { quad } = ctx,
    middle = local(p, 12);
  const place = (r, a, y) => {
    const t = ((227.7 + a) * Math.PI) / 180;
    return new T.Vector3(middle.x + r * Math.cos(t), y, middle.z + r * Math.sin(t));
  };
  const foot = (r, a) => {
    const { x, z } = place(r, a);
    return ground(x, z);
  };
  for (let k = 1; k < 8; k++) {
    const from = -77 + k * 17.2 + 0.9;
    // the desk for the sound stands in the middle.
    const rows = k === 4 ? 4 : k === 1 || k === 7 ? 10 : 26;
    const last = [0, 1, 2, 3].map((j) => foot(18.6, from + j * pace) - 0.2);
    for (let i = 0; i < rows; i++) {
      const r = 20 + i * 2.05 + (i > 9 ? 5 : 0),
        front = r - 0.95,
        back = r + 1.12;
      const next = last.map((low, j) => {
        const a = from + j * pace;
        return Math.max(low + 0.04, foot(front, a) + 0.1, foot(back, a) + 0.1, foot(r, a + pace / 2) + 0.06, foot(r, a - pace / 2) + 0.06);
      });
      for (let j = 0; j < 3; j++) {
        const [a, b] = [from + j * pace, from + (j + 1) * pace],
          [u, v] = [next[j], next[j + 1]];
        quad(way, place(front, a, u), place(front, b, v), place(back, b, v), place(back, a, u), 0, 0, 1, 1, 1200);
        quad(way, place(front, a, Math.min(last[j], foot(front, a)) - 0.3), place(front, b, Math.min(last[j + 1], foot(front, b)) - 0.3), place(front, b, v), place(front, a, u), 0, 0, 1, 1, 1200);
        // two rows of seats share a step.
        for (const d of [-0.2, 0.86]) {
          quad(seats, place(r + d, a, u + 0.4), place(r + d, b, v + 0.4), place(r + d + 0.12, b, v + 0.88), place(r + d + 0.12, a, u + 0.88), 0, 0, 1, 1, 900);
          quad(seats, place(r + d - 0.56, a, u + 0.42), place(r + d - 0.56, b, v + 0.42), place(r + d, b, v + 0.4), place(r + d, a, u + 0.4), 0, 0, 1, 1, 900);
        }
        // the end of a row is closed too.
        for (const [at, y, open] of [[a, u, j === 0], [b, v, j === 2]]) {
          const low = Math.min(foot(front, at), foot(back, at)) - 0.3;
          if (open) quad(way, place(front, at, low), place(back, at, low), place(back, at, y), place(front, at, y), 0, 0, 1, 1, 900);
        }
      }
      next.forEach((y, j) => (last[j] = y));
    }
  }
  const desk = facing(place(36, 0, 0).x, place(36, 0, 0).z, foot(36, 0), 227.7);
  block(desk, 0, 0, -0.5, 9, 0.8, 9, concrete, 0, 900);
  for (const side of [-2.6, 2.6]) for (const along of [-3, 3]) block(desk, side, along, 0.3, 0.16, 3, 0.16, dark, 0, 620);
  block(desk, 0, 0, 3.3, 5.8, 0.25, 6.8, 0x6d757b, 0, 900);
  block(desk, 0, 0, 0.3, 3.4, 1.1, 5.4, 0x23272b, 0, 620);
}

// the ways over the road for people: a deck between two trusses, with stairs in a tower.
function bridges(ctx) {
  const { block, beam, clear } = ctx;
  for (const [ax, az, bx, bz, foot, deck, top, low, tint] of [
    [644, -38.7, 680.7, 25.7, 164.6, 173.6, 176.5, 171.2, steel],
    [497.8, -158.6, 562, -178.7, 160.2, 168.1, 171.2, 166.6, 0xa9adab],
    [1441, -372, 1458, -318, 172.5, 181.8, 184.9, 180, steel],
  ]) {
    const a = new T.Vector3(ax, low, az),
      b = new T.Vector3(bx, low, bz),
      way = b.clone().sub(a),
      long = way.length();
    // p looks along the bridge.
    const p = { x: (ax + bx) / 2, z: (az + bz) / 2, y: 0, h: Math.atan2(way.x, -way.z) };
    lattice(ctx, a, b, { deep: top - low, wide: 3.4, bay: 3, r: 0.17, colour: tint, range: 1000 });
    block(p, 0, 0, deck - 0.35, 3.2, 0.35, long, concrete, 0, 1500);
    for (const side of [-1.6, 1.6]) block(p, side, 0, deck, 0.05, 1.3, long, 0x7d868b, 0, 700);
    // stairs in a black cage at each end.
    for (const end of [-1, 1]) {
      const at = { ...local(p, 0, 0, end * (long / 2 + 1.8)), h: p.h, y: 0 };
      clear(at, 8, 8);
      for (const side of [-1.7, 1.7]) for (const along of [-1.6, 1.6]) block(at, side, along, foot - 3, 0.24, top - foot + 5.4, 0.24, dark, 0, 1200);
      block(at, 0, 0, top + 2.3, 3.8, 0.25, 3.6, dark, 0, 1200);
      for (let y = foot + 1.9, k = 0; y < deck; y += 1.9, k++) {
        block(at, k % 2 ? 1.2 : -1.2, 0, y, 1.2, 0.16, 3.2, 0x5b6166, 0, 700);
        beam(local(at, k % 2 ? 1.2 : -1.2, y - 1.9, -0.8), local(at, k % 2 ? -1.2 : 1.2, y, -0.8), 0.5, 0x5b6166, false, 700);
      }
      for (const side of [-1.5, 1.5]) block(p, side, end * (long / 2 - 3), foot - 3, 0.5, low - foot + 3, 0.5, 0x9a9d9b, 0, 900);
    }
  }
  // the slope at the inner end of the first one, and the straight way to the second.
  beam(new T.Vector3(681, 173.3, 26), new T.Vector3(694.4, 172, 44.4), 0.5, concrete, false, 900);
  const [c, d] = [new T.Vector3(463, 167.6, -147.4), new T.Vector3(497.8, 167.9, -158.6)];
  for (const side of [-1.1, 0, 1.1]) beam(c.clone().add(new T.Vector3(side * 0.3, 0, side)), d.clone().add(new T.Vector3(side * 0.3, 0, side)), 0.6, concrete, false, 900);
}

// booms of lattice over the road, for lamps and cameras. each hangs from one tower behind the barrier, as the picture of 2024
// shows: metres after the line, the side of the tower, and from where to where the boom reaches.
const gantries = [[765, -1, -21.7, 4.4], [1583, 1, -7.4, 17.8], [2414, -1, -13.6, 11.6], [3382, 1, -10.2, 15.7], [5236, 1, 3, 29.4]];

function lights(ctx, ground) {
  const { track, block } = ctx;
  for (const [s, side, from, to] of gantries) {
    const p = { ...track.at(s) },
      foot = local(p, (side > 0 ? to : from) + side * 1.1);
    lattice(ctx, local(p, from, 5.8), local(p, to, 5.8), { deep: 2, wide: 1.6, bay: 2, r: 0.11, colour: 0x767d82, range: 800 });
    pylon(ctx, { x: foot.x, y: 0, z: foot.z, h: p.h }, ground(foot.x, foot.z) - 1, p.y + 7.8, 2.2, 0x767d82, 900);
    for (let d = from + 2; d < to - 1; d += 4) block(p, d, 0, 5.3, 0.7, 0.45, 0.5, dark, 0, 420);
  }
}

// white halls and tents, from above: the middle, the height of the ground, the turn, then width, height and length.
const halls = [
  [623, -77, 163.4, 57, 21, 7, 36, 0xf1f1ec],
  [740, 72, 171.8, 26.8, 22, 6, 50, 0xeeeee9],
  [991.5, -210, 163, 111.6, 10.4, 5, 51.6, 0xf1f1ec],
  [959.6, -224.4, 163, 111.6, 11, 4.5, 10, 0xf1f1ec],
  [491.5, -476, 159.4, 83.4, 25.5, 7.5, 84, 0xf3f3ee],
  [425.4, -464.2, 158.5, 83.8, 26, 7, 26, 0xf1f1ec],
  [504.3, 505.7, 190.5, 106, 15, 4.5, 28.5, 0xd9d6cc],
  [199.3, 207.3, 157, 126.5, 14, 6, 25, 0xf3f3ee],
  [247, 243.5, 157, 127.9, 20, 7, 56, 0xf3f3ee],
  [771.3, -374, 161, -12, 25, 5.5, 48.5, 0xeeeee9],
  // the halls of the paddock are younger than the laser points, so their height is a guess.
  [112, -107, 156, 127, 20, 5, 19, 0xf3f3ee],
  [90, -85, 156, 127, 17, 5, 17, 0xf3f3ee],
  [93, -66, 156, 127, 13, 4.4, 14, 0xeeeee9],
  [118, -55, 156, 127, 23, 5.6, 35, 0xf3f3ee],
  [160, -55, 156, 127, 11, 4.4, 11, 0xf1f1ec],
];

function tents({ block, clear, quad, paint }, ground, glass) {
  // the terrace before the tent at the start: a dark floor with white rails.
  const deck = facing(252.5, 230.5, ground(252.5, 230.5), 127.9);
  clear(deck, 14, 66);
  block(deck, 0, 0, -3, 10, 4.2, 62, 0x23272b, 0, 1300);
  block(deck, 0, 0, 1.2, 10.2, 0.1, 62.2, 0x4a4f55, 0, 900);
  for (const up of [1.75, 2.25]) {
    block(deck, -5, 0, up, 0.06, 0.06, 62, white, 0, 520);
    for (const end of [-31, 31]) block(deck, 0, end, up, 10, 0.06, 0.06, white, 0, 520);
  }
  for (let a = -31; a < 31.1; a += 3.1) block(deck, -5, a, 1.3, 0.07, 1, 0.07, white, 0, 420);
  for (const [x, z, , turn, wide, high, long, colour] of halls) {
    const p = facing(x, z, ground(x, z), turn);
    clear(p, wide + 2, long + 2);
    // a floor behind a black skirt, open sides between white posts, and a roof of cloth with a low ridge along its middle.
    const eave = high * 0.72,
      floor = high > 5 ? 1.1 : 0.4;
    block(p, 0, 0, -2, wide, 2 + floor, long, 0x4a4f55, 0, 1300);
    const [w, l] = [wide / 2 - 0.8, long / 2 - 0.8];
    for (const [a, b] of [[[-w, -l], [-w, l]], [[-w, l], [w, l]], [[w, l], [w, -l]], [[w, -l], [-w, -l]]]) {
      const width = Math.hypot(b[0] - a[0], b[1] - a[1]);
      quad(glass, local(p, a[0], floor, a[1]), local(p, b[0], floor, b[1]), local(p, b[0], eave - 0.3, b[1]), local(p, a[0], eave - 0.3, a[1]), 0, 0, width / 6, 1, 1300);
    }
    for (const side of [-1, 1]) {
      const [a, b] = [-long / 2 - 0.4, long / 2 + 0.4],
        out = (side * wide) / 2 + side * 0.4;
      quad(paint(0xfbfbf7), local(p, out, eave, a), local(p, out, eave, b), local(p, 0, high, b), local(p, 0, high, a), 0, 0, 1, 1, 1500);
      block(p, (side * wide) / 2, 0, eave - 0.55, 0.1, 0.6, long + 0.8, colour, 0, 1300);
      block(p, (side * wide) / 2, 0, floor + 1, 0.06, 0.08, long, colour, 0, 420);
      for (let a = -long / 2; a <= long / 2 + 0.1; a += long / Math.round(long / 5)) block(p, (side * wide) / 2, a, floor, 0.22, eave - floor, 0.22, white, 0, 800);
      quad(paint(colour), local(p, -wide / 2 - 0.4, eave, side * b), local(p, wide / 2 + 0.4, eave, side * b), local(p, 0, high, side * b), local(p, 0, high, side * b), 0, 0, 1, 1, 1100);
      for (let d = -wide / 2; d <= wide / 2 + 0.1; d += wide / Math.round(wide / 5)) block(p, d, (side * long) / 2, floor, 0.22, eave - floor, 0.22, white, 0, 800);
    }
  }
}

// the blue track of the ride behind turn nineteen, traced on the picture of 2024: over the road of the visitors, once around,
// and at each end up a spike where the train turns back. the shadows in the picture give the height of the spikes.
function ride(ctx, ground) {
  const { beam } = ctx;
  const way = [
    [150, -407.5, 29], [146.5, -409.5, 26], [139, -413.5, 15], [131, -418, 6], [124, -424.5, 3], [122.5, -434, 4], [124.5, -446, 8], [126.5, -458, 12], [123, -470, 13.5], [114, -484, 13],
    [105, -495, 12], [92, -502.5, 14], [79, -500, 17], [69, -489, 17], [60, -476, 14], [50, -473, 11], [42.5, -482, 9], [41.5, -495, 7.5], [49, -504.5, 6.5], [60, -506, 5], [70, -511.5, 5.5], [78.5, -521, 11],
    [84, -528, 20], [87, -532, 29],
  ].map(([x, z, up]) => new T.Vector3(x, Math.max(ground(x, z), 154) + up, z));
  const curve = new T.CatmullRomCurve3(way, false, "centripetal"),
    blue = new T.MeshLambertMaterial({ color: 0x1f56a8, emissive: 0x040a16 });
  ctx.mesh(new T.TubeGeometry(curve, 220, 0.34, 6), blue, 0);
  // two rails above the pipe, and the ties that carry them.
  const steps = 220,
    rails = [[], []],
    up = new T.Vector3(0, 1, 0);
  for (let i = 0; i <= steps; i++) {
    const at = curve.getPointAt(i / steps),
      along = curve.getTangentAt(i / steps),
      out = new T.Vector3().crossVectors(along, up).normalize(),
      over = new T.Vector3().crossVectors(out, along).normalize();
    for (const side of [0, 1]) rails[side].push(at.clone().addScaledVector(out, side ? 0.62 : -0.62).addScaledVector(over, 0.72));
    if (i % 2 === 0) for (const side of [0, 1]) beam(at, rails[side][i], 0.09, 0x1f56a8, false, 520);
  }
  for (const rail of rails) ctx.mesh(new T.TubeGeometry(new T.CatmullRomCurve3(rail), 330, 0.1, 4), blue, 1300);
  // white posts, in pairs where the track is high.
  for (let i = 4; i < steps; i += 9) {
    const at = curve.getPointAt(i / steps),
      foot = ground(at.x, at.z),
      high = at.y - foot;
    if (high < 2.5) continue;
    const along = curve.getTangentAt(i / steps),
      out = new T.Vector3(-along.z, 0, along.x).normalize().multiplyScalar(high > 9 ? 0.24 * high : 0);
    for (const side of high > 9 ? [-1, 1] : [0]) beam(new T.Vector3(at.x, foot - 0.5, at.z).addScaledVector(out, side), at, 0.22, 0xe8ebec, true, 1500);
  }
}

export async function buildings(ctx, people, ground) {
  const glass = windows(ctx.texture);
  main(ctx, people, glass);
  await ctx.turn();
  pits(ctx, glass);
  await ctx.turn();
  tower(ctx);
  theatre(ctx, ground);
  await ctx.turn();
  bridges(ctx);
  lights(ctx, ground);
  tents(ctx, ground, glass);
  ride(ctx, ground);
  // the large flag beside turn six, as a photograph from the tower shows it.
  ctx.flags.hoist({ x: 992, y: ground(992, -256), z: -256, h: 0 }, 40, 12, "america", false, 2400);
  return scores(ctx);
}
