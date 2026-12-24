// what stands beside the road: the pits, the bridge, the cafe over the hairpin,
// the harbour, and the lanterns and flags of the event. all of it starts behind
// the barriers, and the bridge leaves nine metres of air over the road.
import { circuits } from "../track.js";
import { along, cell, tone } from "./built.js";
import { boat } from "./boats.js";

const track = circuits[0];
const { stone, iron, cream, white } = tone;
const coral = [226, 92, 62],
  aqua = [70, 158, 160];

// a point `side` metres to the right of the middle of the road, and the way of the road there.
export function beside(s, side) {
  const { x, z, h } = track.at((s + track.length) % track.length);
  return [x + side * Math.cos(h), z + side * Math.sin(h), h];
}
const row = (from, to, step, side) => {
  const count = Math.max(1, Math.round(Math.abs(to - from) / step));
  return Array.from({ length: count + 1 }, (_, i) => beside(from + ((to - from) * i) / count, side));
};

// a wall with vaults, each as wide as a shop. `line` runs with its open side on the right hand.
export function arcade(mason, line, high, { wide = 5.4, half = 1.75, foot = 2, deep = 1.3, front, backs, rail = true }) {
  const steps = 7;
  along(line, (long, at) => {
    const count = Math.max(1, Math.round(long / wide)),
      bay = long / count;
    for (let k = 0; k < count; k++) {
      const u0 = k * bay,
        middle = u0 + bay / 2,
        place = (u, y) => [...at(u, 0, y), u, y];
      mason.face([place(u0, 0), place(middle - half, 0), place(middle - half, high), place(u0, high)], front);
      mason.face([place(middle + half, 0), place(u0 + bay, 0), place(u0 + bay, high), place(middle + half, high)], front);
      const ring = Array.from({ length: steps + 1 }, (_, i) => {
        const a = Math.PI * (1 - i / steps);
        return [middle + half * Math.cos(a), foot + half * Math.sin(a)];
      });
      const vault = (points, toward) => mason.toward(points, toward, { ...front, fine: 1 });
      for (let i = 0; i < steps; i++) {
        const [p, q] = [ring[i], ring[i + 1]];
        mason.face([place(...p), place(...q), place(q[0], high), place(p[0], high)], front);
        const run = (i * Math.PI * half) / steps,
          next = ((i + 1) * Math.PI * half) / steps;
        vault([[...at(p[0], 0, p[1]), 0, run], [...at(q[0], 0, q[1]), 0, next], [...at(q[0], deep, q[1]), deep, next], [...at(p[0], deep, p[1]), deep, run]], [0, -1, 0]);
      }
      for (const side of [-1, 1]) {
        const u = middle + side * half,
          inward = at(0, 0, 0).map((v, i) => (at(1, 0, 0)[i] - v) * -side);
        vault([[...at(u, 0, 0), 0, 0], [...at(u, deep, 0), deep, 0], [...at(u, deep, foot), deep, foot], [...at(u, 0, foot), 0, foot]], inward);
      }
      const top = foot + half;
      mason.face(
        [[...at(middle - half, deep, 0), 0, 0], [...at(middle + half, deep, 0), half * 2, 0], [...at(middle + half, deep, top), half * 2, top], [...at(middle - half, deep, top), 0, top]],
        { skin: cell.plain, paint: cream, ...backs[(k * 5 + Math.round(long)) % backs.length], bay: half * 2, storey: top, fine: 1 },
      );
    }
    if (rail) {
      // a course of stone on top, and an iron railing for the people on the street.
      mason.band(at, long, -0.14, high - 0.02, high + 0.26, { skin: cell.slab, paint: stone, fine: 1 });
      railing(mason, at, long, high + 0.26);
    }
  });
}

function railing(mason, at, long, foot, paint = iron, step = 1.4) {
  const look = { skin: cell.plain, paint, fine: 0.5 };
  for (const [low, top] of [[0.95, 1.02], [0.5, 0.54]]) mason.band(at, long, 0.1, foot + low, foot + top, look, false);
  for (let u = step / 2; u < long; u += step) mason.band((v, d, y) => at(u + v, d, y), 0.05, 0.1, foot, foot + 1.04, look, false);
}

// a stripe of cloth that lets a part of the sun through, seen from both sides.
function cloth(mason, corners, way, paint, glow = 90) {
  mason.toward(corners, way, { skin: cell.plain, paint, fine: 0.4, glow: glow / 3 });
  mason.toward(corners, way.map((v) => -v), { skin: cell.plain, paint, fine: 0.4, glow });
}

function lantern(mason, x, z, foot = 0) {
  const spin = (sides, rings, look) => mason.turned({ x, z, sides, rings: rings.map(([r, y]) => [r, foot + y]), fine: 0.3, skin: cell.plain, ...look });
  spin(5, [[0.13, 0], [0.06, 0.7], [0.045, 3.7]], { paint: iron });
  spin(4, [[0.09, 3.7], [0.2, 4.2]], { paint: [255, 240, 206], glow: 150 });
  spin(4, [[0.24, 4.2], [0.03, 4.5]], { paint: iron });
}

// a tall flag with a point, on a pole. `turn` is where its face looks.
function pennant(mason, x, z, turn, paint, foot = 0) {
  mason.turned({ x, z, sides: 3, rings: [[0.05, foot], [0.04, foot + 5.6]], skin: cell.plain, paint: white, fine: 0.3 });
  const c = Math.cos(turn),
    s = Math.sin(turn);
  const at = (u, y) => [x + u * c, foot + y, z + u * s, u, y];
  cloth(mason, [at(0.06, 2.2), at(0.5, 1.8), at(0.94, 2.2), at(0.94, 5.4), at(0.06, 5.4)], [s, 0, -c], paint, 110);
}

function parasol(mason, x, z, foot, paint) {
  mason.turned({ x, z, sides: 3, rings: [[0.035, foot], [0.035, foot + 2.3]], skin: cell.plain, paint: white, fine: 0.3 });
  const top = { skin: cell.plain, paint, fine: 0.4 };
  mason.turned({ x, z, sides: 8, rings: [[1.7, foot + 2.1], [0.04, foot + 2.75]], ...top });
  for (let k = 0; k < 8; k++) {
    const corner = (i) => [x + 1.7 * Math.sin((i * Math.PI) / 4 + 0.39), foot + 2.1, z + 1.7 * Math.cos((i * Math.PI) / 4 + 0.39), i, 0];
    mason.toward([corner(k), corner(k + 1), [x, foot + 2.72, z, k, 1.8]], [0, -1, 0], { ...top, glow: 120 });
  }
}

// the pits look like an old harbour station: vaults below, a terrace with awnings above.
function pits(mason) {
  const north = 4.8,
    bays = 11,
    south = north + bays * 5.6,
    middle = (north + south) / 2,
    front = { skin: cell.plain, paint: [240, 214, 168], fine: 1.6 },
    // most garages are open, and dark inside.
    open = { skin: cell.plain, paint: [44, 46, 52] },
    shut = { skin: cell.garage, paint: [180, 190, 196] };
  arcade(mason, [[24.6, north], [24.6, south]], 4.9, { wide: 5.6, half: 2.1, foot: 1.9, deep: 2.6, front, backs: [open, open, shut, open, shut], rail: false });
  mason.box({ x: 30.4, z: middle, w: 11.6, d: south - north, low: 0, high: 4.9, sides: 7, top: false, ...front, fine: 1 });
  const slab = { skin: cell.slab, paint: stone, fine: 1 };
  mason.box({ x: 25.4, z: middle, w: 5.4, d: south - north + 1, low: 4.86, high: 5.16, ...slab });
  mason.toward([[22.7, 4.86, north - 0.5, 0, 0], [24.6, 4.86, north - 0.5, 1.9, 0], [24.6, 4.86, south + 0.5, 1.9, 62], [22.7, 4.86, south + 0.5, 0, 62]], [0, -1, 0], { ...slab, paint: cream });
  along([[22.7, north], [22.7, south]], (long, at) => railing(mason, at, long, 5.16, white, 1.4));
  // the ridge of the roof runs along the road.
  mason.house([32.2, middle, 8, south - north + 0.6, 0, 5.1, 10.6, 2, 0.46, 15, 1.2, 77, 8, [246, 228, 190], 0, 8]);
  for (let k = 0; k < bays; k++) {
    const from = north + k * 5.6 + 0.35;
    for (let i = 0; i < 7; i++) {
      const [a, b] = [from + i * 0.7, from + (i + 1) * 0.7];
      cloth(mason, [[28.1, 8.1, a, 0, 0], [28.1, 8.1, b, 0.7, 0], [23.6, 7.3, b, 0.7, 4.6], [23.6, 7.3, a, 0, 4.6]], [0, 1, 0], i % 2 ? white : [coral, aqua, [232, 178, 74]][k % 3]);
    }
  }
  // a clock tower without a clock marks the pits from every part of the lap.
  const tower = { x: 31, z: north - 3.1, w: 5.2, d: 5.2, turn: 0 };
  mason.box({ ...tower, low: 0, high: 13.4, top: false, ...front, fine: 1 });
  mason.box({ ...tower, w: 5.9, d: 5.9, low: 13.4, high: 13.8, ...slab });
  mason.box({ ...tower, w: 4.6, d: 4.6, low: 13.8, high: 17.6, top: false, ...front, skin: cell.arch, bay: 2.3, storey: 3.8 });
  mason.turned({ x: 31, z: north - 3.1, turn: 0, sides: 4, rings: [[4.1, 17.4], [0.1, 20.2]], skin: cell.tile, paint: [255, 255, 255], fine: 1 });
  // the ground in front, where the cars wait.
  mason.toward([[13.3, 0.03, north - 6, 0, 0], [24.8, 0.03, north - 6, 11.5, 0], [24.8, 0.03, 104, 11.5, 105], [13.3, 0.03, 104, 0, 105]], [0, 1, 0], { skin: cell.slab, paint: [118, 118, 120], fine: 0.7 });
}

// an old bridge of stone in one high vault, from the street on the quay into the fields.
function bridge(mason, s) {
  const { x, z, h } = track.at(s),
    c = Math.cos(h),
    n = Math.sin(h);
  // metres to the right, metres ahead, height.
  const at = (u, v, y) => [x + u * c + v * n, y, z + u * n - v * c];
  const half = 15.8,
    foot = 0.8,
    rise = 8.2,
    deep = 2.3,
    steps = 16;
  const deck = (u) => 11 - 0.0135 * u * u;
  const ring = Array.from({ length: steps + 1 }, (_, i) => {
    const a = Math.PI * (1 - i / steps);
    return [half * Math.cos(a), foot + rise * Math.sin(a), Math.cos(a), Math.sin(a)];
  });
  const look = { skin: cell.ashlar, paint: [255, 238, 206], fine: 1.6 },
    edge = { skin: cell.slab, paint: stone, fine: 1 };
  for (const side of [-1, 1]) {
    const way = [side * n, 0, -side * c],
      v = side * deep,
      flat = (points, more) => mason.toward(points.map(([u, y, d = v]) => [...at(u, d, y), u, y]), way, more);
    for (let i = 0; i < steps; i++) {
      const [p, q] = [ring[i], ring[i + 1]];
      flat([[p[0], p[1]], [q[0], q[1]], [q[0], deck(q[0])], [p[0], deck(p[0])]], look);
      // the stones of the vault stand out a little.
      const out = v + side * 0.09;
      flat([[p[0], p[1], out], [q[0], q[1], out], [q[0] + q[2] * 0.75, q[1] + q[3] * 0.75, out], [p[0] + p[2] * 0.75, p[1] + p[3] * 0.75, out]], edge);
    }
    for (const [from, to] of [[-20.6, -half], [half, 28.4]]) {
      const cut = Array.from({ length: 5 }, (_, i) => from + ((to - from) * i) / 4);
      for (let i = 0; i < 4; i++) flat([[cut[i], -0.2], [cut[i + 1], -0.2], [cut[i + 1], deck(cut[i + 1])], [cut[i], deck(cut[i])]], look);
    }
    for (let u = -26; u < 28; u += 3) {
      // the parapet follows the back of the bridge.
      const rail = v + side * 0.12;
      flat([[u, deck(u) - 0.25, rail], [u + 3, deck(u + 3) - 0.25, rail], [u + 3, deck(u + 3), rail], [u, deck(u), rail]], edge);
      flat([[u, deck(u)], [u + 3, deck(u + 3)], [u + 3, deck(u + 3) + 0.95], [u, deck(u) + 0.95]], look);
    }
  }
  for (let i = 0; i < steps; i++) {
    const [p, q] = [ring[i], ring[i + 1]],
      run = i * 1.9;
    mason.toward([[...at(p[0], -deep, p[1]), 0, run], [...at(q[0], -deep, q[1]), 0, run + 1.9], [...at(q[0], deep, q[1]), 2 * deep, run + 1.9], [...at(p[0], deep, p[1]), 2 * deep, run]], at(-(p[2] + q[2]), 0, -(p[3] + q[3])).map((a, k) => a - [x, 0, z][k]), { ...look, fine: 1 });
  }
  for (const side of [-1, 1]) {
    const u = side * half;
    mason.toward([[...at(u, -deep, -0.2), 0, 0], [...at(u, deep, -0.2), 2 * deep, 0], [...at(u, deep, foot), 2 * deep, 1], [...at(u, -deep, foot), 0, 1]], [-side * c, 0, -side * n], look);
  }
}

// the terrace of a cafe over the hairpin.
// where people sit at the cafe: the middle of each table, and a seat on two to four of its sides.
export const tables = () =>
  Array.from({ length: 11 }, (_, i) => {
    const [x, z, h] = beside(749 + i * 4.7, 19.6 + (i % 2) * 2.6);
    const seats = [0, 1, 2, 3].flatMap((k) => {
      const a = h + 0.6 + i * 0.7 + (k * Math.PI) / 2;
      return (i * 7 + k * 3) % 5 < 3 ? [[x + 0.82 * Math.sin(a), z - 0.82 * Math.cos(a), a + Math.PI]] : [];
    });
    return { x, z, seats };
  });

// a chair of the cafe, for somebody who looks along `facing`.
function chair(mason, [x, z, facing], foot, paint) {
  const s = Math.sin(facing),
    c = Math.cos(facing);
  const at = (side, ahead, y) => [x + side * c + ahead * s, foot + y, z + side * s - ahead * c];
  const look = { skin: cell.plain, paint, fine: 0.4 };
  mason.toward([[...at(-0.2, -0.2, 0.45), 0, 0], [...at(0.2, -0.2, 0.45), 0.4, 0], [...at(0.2, 0.2, 0.45), 0.4, 0.4], [...at(-0.2, 0.2, 0.45), 0, 0.4]], [0, 1, 0], look);
  for (const way of [1, -1]) mason.toward([[...at(-0.2, -0.22, 0.6), 0, 0], [...at(0.2, -0.22, 0.6), 0.4, 0], [...at(0.2, -0.27, 0.88), 0.4, 0.3], [...at(-0.2, -0.27, 0.88), 0, 0.3]], [s * way, 0, -c * way], look);
  for (const side of [-0.19, 0.19]) {
    mason.tubes.push([[...at(side, 0.19, 0), 0.014], [...at(side, 0.17, 0.45), 0.014], paint]);
    mason.tubes.push([[...at(side, -0.24, 0), 0.014], [...at(side, -0.26, 0.88), 0.014], paint]);
  }
}

// a stand for the race: steps of wood on a frame of white tubes, under a striped awning that lets the light through.
export const stands = [
  { s: 677, side: -1, width: 44, sun: 0.9 },
  { s: 998, side: 1, width: 46, sun: 1 },
];
export const step = (row) => 1.4 + row * 0.62;
const STEPS = 10;
function stand(mason, { s, side, width }) {
  const { x, z, h } = track.at(s),
    c = Math.cos(h),
    n = Math.sin(h);
  // metres away from the road, metres ahead, height.
  const at = (u, v, y) => [x + side * u * c + v * n, y, z + side * u * n - v * c];
  const toRoad = [-c * side, 0, -n * side],
    half = width / 2;
  const wood = { skin: cell.plain, paint: [196, 164, 122], fine: 0.7 },
    cream_ = { skin: cell.plain, paint: [236, 226, 204], fine: 0.7 };
  const quad = (a, b, way, look, long = width, rise = 1) =>
    mason.toward([[...at(a[0], -half, a[1]), 0, 0], [...at(a[0], half, a[1]), long, 0], [...at(b[0], half, b[1]), long, rise], [...at(b[0], -half, b[1]), 0, rise]], way, look);
  for (let row = 0; row < STEPS; row++) {
    const u = 16.2 + row,
      y = step(row);
    quad([u, y], [u + 1, y], [0, 1, 0], wood);
    quad([u, row ? step(row - 1) : 0], [u, y], toRoad, row ? wood : cream_, width, row ? 0.62 : 1.4);
    // a bench along the back of each step.
    quad([u + 0.5, y + 0.46], [u + 0.86, y + 0.46], [0, 1, 0], { ...cream_, paint: [250, 246, 236] }, width, 0.36);
    quad([u + 0.5, y + 0.38], [u + 0.5, y + 0.46], toRoad, { ...cream_, paint: [250, 246, 236] }, width, 0.1);
  }
  const back = 16.2 + STEPS,
    top = step(STEPS - 1);
  for (const [end, way] of [[-half, [-n, 0, c]], [half, [n, 0, -c]]])
    mason.toward([[...at(16.2, end, 0), 0, 0], [...at(back, end, 0), 10, 0], [...at(back, end, top + 1), 10, top + 1], [...at(16.2, end, step(0) + 0.9), 0, 2.3]], way, cream_);
  for (const way of [1, -1]) quad([back, 0], [back, top + 1.1], toRoad.map((v) => v * way), cream_, width, top + 1.1);
  // the awning: a band of colour and a band of cream, each two metres wide, with a short edge that hangs down in front.
  const count = Math.round(width / 2),
    [front, high, low] = [14.6, top + 4.6, top + 3.3];
  const strip = (i, a, b, way, look) => {
    const [v, w] = [-half + (i * width) / count, -half + ((i + 1) * width) / count];
    mason.toward([[...at(a[0], v, a[1]), 0, 0], [...at(a[0], w, a[1]), 2, 0], [...at(b[0], w, b[1]), 2, 4], [...at(b[0], v, b[1]), 0, 4]], way, look);
  };
  for (let i = 0; i < count; i++) {
    const paint = i % 2 ? [250, 244, 230] : s < 800 ? coral : aqua;
    for (const way of [1, -1]) {
      const look = { skin: cell.plain, paint, fine: 0.4, glow: way < 0 ? 105 : 0 };
      strip(i, [front, high], [back + 0.8, low], [0, way, 0], look);
      strip(i, [front, high], [front - 0.05, high - 0.55], toRoad.map((v) => v * way), look);
    }
  }
  const tube = (a, b, r) => mason.tubes.push([[...at(...a), r], [...at(...b), r], white]);
  for (let i = 0; i <= 4; i++) {
    const v = -half + (i * width) / 4;
    tube([15.7, v, 0], [15.7, v, high - 0.15], 0.07);
    tube([back + 0.3, v, 0], [back + 0.3, v, low + 0.05], 0.07);
    tube([front, v, high], [back + 0.8, v, low], 0.05);
    tube([15.7, v, high - 1.9], [front + 4, v, high - 0.45], 0.035);
  }
  tube([front, -half, high], [front, half, high], 0.05);
  // a rail in front of the first row.
  for (const y of [0.55, 1]) tube([16.25, -half, step(0) + y], [16.25, half, step(0) + y], 0.03);
}

function cafe(mason) {
  const high = 2.5,
    front = row(800, 744, 7, 17),
    back = row(800, 744, 7, 31);
  arcade(mason, front.map(([x, z]) => [x, z]), high, { wide: 4.6, half: 0.95, foot: 0.85, deep: 0.6, front: { skin: cell.rubble, paint: stone, fine: 1.4 }, backs: [{ skin: cell.door }, { skin: cell.ivy, paint: [140, 158, 120] }, { skin: cell.arch }, { skin: cell.ivy, paint: [140, 158, 120] }] });
  for (let i = 0; i + 1 < front.length; i++) {
    const [a, b, c, d] = [front[i], front[i + 1], back[i + 1], back[i]];
    mason.toward([[a[0], high, a[1], 0, 0], [b[0], high, b[1], 7, 0], [c[0], high, c[1], 7, 14], [d[0], high, d[1], 0, 14]], [0, 1, 0], { skin: cell.cobble, paint: stone, fine: 0.7 });
  }
  for (const end of [0, front.length - 1]) {
    const [a, b] = [front[end], back[end]],
      way = end ? [Math.sin(a[2]) * -1, 0, Math.cos(a[2])] : [Math.sin(a[2]), 0, -Math.cos(a[2])];
    mason.toward([[a[0], -0.2, a[1], 0, 0], [b[0], -0.2, b[1], 14, 0], [b[0], high, b[1], 14, high], [a[0], high, a[1], 0, high]], way, { skin: cell.rubble, paint: stone, fine: 1 });
  }
  const paints = [coral, white, [240, 200, 120], white];
  tables().forEach(({ x, z, seats }, i) => {
    parasol(mason, x, z, high, paints[i % 4]);
    mason.turned({ x, z, sides: 8, rings: [[0.46, high + 0.7], [0.46, high + 0.74], [0.02, high + 0.745]], skin: cell.plain, paint: white, fine: 0.4 });
    for (const seat of seats) chair(mason, seat, high, i % 2 ? [70, 128, 130] : [236, 230, 216]);
  });
  for (const [s, w, tall, paint, shutter] of [[760, 13, 3.9, [238, 160, 128], 0], [777, 11, 7, [246, 214, 150], 1]]) {
    const [x, z, h] = beside(s, 27.6);
    mason.house([x, z, w, 6.4, h - Math.PI / 2, high - 0.05, high + tall + 1.2, 1, 0.38, 15, 1.4, 33 + w, 0, paint, shutter, 1]);
  }
  // a pergola in front of the house, with flowers on it.
  const posts = row(753, 785, 4, 23.6);
  for (let i = 0; i < posts.length; i++) {
    const [x, z, h] = posts[i];
    mason.turned({ x, z, sides: 4, rings: [[0.12, high], [0.12, high + 2.7]], skin: cell.plain, paint: white, fine: 0.4 });
    if (!i) continue;
    const [px, pz] = posts[i - 1],
      deep = [Math.cos(h) * 1.6, Math.sin(h) * 1.6],
      top = high + 2.7;
    const roof = [[px - deep[0], top, pz - deep[1], 0, 0], [x - deep[0], top, z - deep[1], 4, 0], [x + deep[0], top + 0.1, z + deep[1], 4, 3.2], [px + deep[0], top + 0.1, pz + deep[1], 0, 3.2]];
    for (const way of [1, -1]) mason.toward(roof, [0, way, 0], { skin: i % 3 ? cell.bloom : cell.ivy, paint: [168, 184, 150], fine: 0.6, glow: way < 0 ? 70 : 0 });
    mason.toward([[px - deep[0], top - 0.7, pz - deep[1], 0, 0], [x - deep[0], top - 0.35, z - deep[1], 4, 0], [x - deep[0], top + 0.3, z - deep[1], 4, 0.8], [px - deep[0], top + 0.3, pz - deep[1], 0, 0.8]], [-deep[0], 0, -deep[1]], { skin: cell.bloom, paint: [255, 255, 255], fine: 0.6, glow: 40 });
  }
}

// the harbour behind the last corners: a quay with boats, and a mole with its small light.
function harbour(mason, dice) {
  const quay = row(2084, 2262, 8, 14.2),
    walls = row(2084, 2262, 8, 21.2);
  for (let i = 0; i + 1 < quay.length; i++) {
    const [a, b, c, d] = [quay[i], quay[i + 1], walls[i + 1], walls[i]];
    mason.toward([[a[0], 0.04, a[1], 0, i * 8], [b[0], 0.04, b[1], 0, i * 8 + 8], [c[0], 0.04, c[1], 7, i * 8 + 8], [d[0], 0.04, d[1], 7, i * 8]], [0, 1, 0], { skin: cell.cobble, paint: stone, fine: 0.7 });
  }
  // walls hold the land over the water, and the ground behind them is paved.
  const block = { skin: cell.ashlar, paint: [232, 220, 198], fine: 0.7 },
    paved = { skin: cell.slab, paint: [238, 226, 204], fine: 0.5 };
  for (const line of [row(2262, 2084, 8, -17.4), [[-19.4, -246], [-19.4, -114], [-19.4, 18], [-19.4, 149]]]) along(line, (long, at) => mason.band(at, long, 0, -4.4, 0.04, block));
  const inner = row(2084, 2262, 8, -13.2),
    outer = row(2084, 2262, 8, -17.4);
  for (let i = 0; i + 1 < inner.length; i++) {
    const [a, b, c, d] = [inner[i], inner[i + 1], outer[i + 1], outer[i]];
    mason.toward([[a[0], 0.04, a[1], 0, i * 8], [b[0], 0.04, b[1], 0, i * 8 + 8], [c[0], 0.04, c[1], 4.2, i * 8 + 8], [d[0], 0.04, d[1], 4.2, i * 8]], [0, 1, 0], paved);
  }
  // the promenade follows the barrier on one side and the straight edge of the water on the other.
  const walk = row(2262, track.length + 246, 26, -13.2).map(([x, z], i) => [x, i ? z : 149]);
  for (let i = 0; i + 1 < walk.length; i++) {
    const [[ax, az], [bx, bz]] = [walk[i], walk[i + 1]];
    mason.toward([[-19.4, 0.04, az, 0, 149 - az], [ax, 0.04, az, ax + 19.4, 149 - az], [bx, 0.04, bz, bx + 19.4, 149 - bz], [-19.4, 0.04, bz, 0, 149 - bz]], [0, 1, 0], paved);
  }
  for (let s = 2078; s < 2258; s += 4.2 + dice() * 1.2) {
    // the small boats of the fishermen lie between the yachts, close to the wall.
    const small = dice() < 0.55,
      [x, z, h] = beside(s, small ? -21.6 : -25.4 - dice() * 1.4);
    boat(mason, { x, z, turn: h - Math.PI / 2 + (dice() - 0.5) * 0.1, dice, ...(small && { kind: "pointu" }) });
  }
  const mole = [[146, 296], [92, 276], [30, 262], [-34, 236]];
  for (let i = 0; i + 1 < mole.length; i++) {
    const [[ax, az], [bx, bz]] = [mole[i], mole[i + 1]];
    mason.box({ x: (ax + bx) / 2, z: (az + bz) / 2, w: Math.hypot(bx - ax, bz - az) + 2, d: 5, turn: Math.atan2(bz - az, bx - ax), low: -4, high: -1.5, skin: cell.rubble, paint: stone, fine: 0.5 });
  }
  const spin = (rings, paint) => mason.turned({ x: -34, z: 236, sides: 10, rings: rings.map(([r, y]) => [r, y - 1.5]), skin: cell.plain, paint, fine: 1 });
  spin([[2.6, 0], [2.6, 0.5], [1.2, 0.5], [0.95, 6.4], [1.5, 6.7], [1.5, 7]], white);
  mason.afloat.push({ x: -34, z: 236, along: [1, 0], long: 3, wide: 3, high: 8, paint: white, mast: 0, thick: 0 });
  spin([[0.8, 7], [0.8, 8.5], [1, 8.6], [0.1, 9.6]], [40, 130, 92]);
}

// iron for the ropes of the boats.
function bollard(mason, x, z) {
  mason.turned({ x, z, sides: 6, rings: [[0.14, 0], [0.09, 0.07], [0.09, 0.22], [0.16, 0.27], [0.12, 0.33], [0.01, 0.35]], skin: cell.plain, paint: [92, 88, 78], fine: 0.6 });
}

// a low way on arches through the sea, to the rock of the lighthouse.
function causeway(mason, from, to, wide = 2.6) {
  const look = { skin: cell.ashlar, paint: stone, fine: 1 };
  const [foot, crown, top, steps] = [-3, -0.55, 0.22, 8];
  along([from, to], (long, at) => {
    const origin = at(0, 0, 0),
      inward = at(0, 1, 0).map((v, i) => v - origin[i]);
    const count = Math.max(1, Math.round(long / 6.4)),
      bay = long / count,
      half = bay / 2 - 0.7;
    for (let k = 0; k < count; k++) {
      const middle = (k + 0.5) * bay;
      const ring = Array.from({ length: steps + 1 }, (_, i) => [middle - half * Math.cos((Math.PI * i) / steps), foot + (crown - foot) * Math.sin((Math.PI * i) / steps)]);
      for (const [deep, way] of [[0, inward.map((v) => -v)], [wide, inward]]) {
        const put = (...points) => mason.toward(points.map(([u, y]) => [...at(u, deep, y), u, y]), way, look);
        put([k * bay, -4.5], [middle - half, -4.5], [middle - half, top], [k * bay, top]);
        put([middle + half, -4.5], [(k + 1) * bay, -4.5], [(k + 1) * bay, top], [middle + half, top]);
        for (let i = 0; i < steps; i++) put(ring[i], ring[i + 1], [ring[i + 1][0], top], [ring[i][0], top]);
      }
      for (let i = 0; i < steps; i++) {
        const [[u, y], [v, w]] = [ring[i], ring[i + 1]];
        mason.toward([[...at(u, 0, y), 0, i], [...at(v, 0, w), 0, i + 1], [...at(v, wide, w), wide, i + 1], [...at(u, wide, y), wide, i]], [0, -1, 0], look);
      }
    }
    mason.toward([[...at(0, 0, top), 0, 0], [...at(long, 0, top), long, 0], [...at(long, wide, top), long, wide], [...at(0, wide, top), 0, wide]], [0, 1, 0], { ...look, skin: cell.slab });
    railing(mason, (u, d, y) => at(u, d + 0.05, y), long, top, white, 2.6);
    railing(mason, (u, d, y) => at(u, wide - 0.15 + d, y), long, top, white, 2.6);
  });
}

export function roadside(mason, dice) {
  pits(mason);
  bridge(mason, 1078);
  cafe(mason);
  for (const place of stands) stand(mason, place);
  harbour(mason, dice);
  causeway(mason, [292.4, 351], [292.4, 382]);
  // the promenade: lanterns between the palms, and bollards for the boats along its edge.
  for (let z = 120; z > -240; z -= 32) lantern(mason, -16.8, z);
  for (let z = 142; z > -244; z -= 14) bollard(mason, -18.9, z);
  for (const [x, z] of row(2090, 2258, 14, -16.9)) bollard(mason, x, z);
  for (const [s, side] of [[752, 18.2], [772, 18.2], [792, 18.2]]) lantern(mason, ...beside(s, side).slice(0, 2), 2.5);
  for (let s = 2092; s < 2262; s += 28) lantern(mason, ...beside(s, 15.4).slice(0, 2));
  // flags of the event along the straight, over the hairpin and at the bay.
  const paints = [coral, white, aqua];
  let k = 0;
  const flags = (from, to, step, side) => {
    for (const [x, z, h] of row(from, to, step, side)) pennant(mason, x, z, h, paints[k++ % 3]);
  };
  flags(28, 196, 14, 15.6);
  flags(700, 738, 9, 16.4);
  flags(1326, 1374, 12, 15.8);
  flags(1836, 1872, 9, 15.8);
}
