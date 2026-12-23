// what people built on this coast, as one list of flat faces. the light baker
// in tools/coast lays the same list, so its picture always fits the walls.
import { cell, Mason } from "./built.js";

// the street on the quay wall stands this many metres above the road.
const STREET = 4.3;

const stone = [255, 246, 228],
  iron = [38, 44, 48],
  cream = [240, 222, 186];

// walk along a line with the open side on the right hand. `at` places a point
// by metres along, metres into the wall, and height.
function along(line, tell) {
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = line[i],
      [bx, bz] = line[i + 1],
      long = Math.hypot(bx - ax, bz - az),
      [tx, tz] = [(bx - ax) / long, (bz - az) / long];
    tell(long, (u, deep, y) => [ax + tx * u + tz * deep, y, az + tz * u - tx * deep], [-tz, 0, tx]);
  }
}

// a wall with vaults, each as wide as a shop.
function arcade(mason, line, high) {
  along(line, (long, at, out) => {
    const count = Math.max(1, Math.round(long / 5.4)),
      wide = long / count,
      half = 1.75,
      foot = 2,
      deep = 1.3,
      steps = 7;
    const front = { skin: cell.ashlar, paint: stone, fine: 1.6 };
    for (let k = 0; k < count; k++) {
      const u0 = k * wide,
        middle = u0 + wide / 2,
        place = (u, d, y) => [...at(u, d, y), u, y];
      const flat = (points, look = front) => mason.face(points, look);
      flat([place(u0, 0, 0), place(middle - half, 0, 0), place(middle - half, 0, high), place(u0, 0, high)]);
      flat([place(middle + half, 0, 0), place(u0 + wide, 0, 0), place(u0 + wide, 0, high), place(middle + half, 0, high)]);
      const ring = Array.from({ length: steps + 1 }, (_, i) => {
        const a = Math.PI * (1 - i / steps);
        return [middle + half * Math.cos(a), foot + half * Math.sin(a)];
      });
      const vault = (points, toward) => mason.toward(points, toward, { ...front, fine: 1 });
      for (let i = 0; i < steps; i++) {
        const [p, q] = [ring[i], ring[i + 1]];
        flat([place(p[0], 0, p[1]), place(q[0], 0, q[1]), place(q[0], 0, high), place(p[0], 0, high)]);
        const run = (i * Math.PI * half) / steps,
          next = ((i + 1) * Math.PI * half) / steps;
        vault(
          [
            [...at(p[0], 0, p[1]), 0, run],
            [...at(q[0], 0, q[1]), 0, next],
            [...at(q[0], deep, q[1]), deep, next],
            [...at(p[0], deep, p[1]), deep, run],
          ],
          [0, -1, 0],
        );
      }
      for (const side of [-1, 1]) {
        const u = middle + side * half,
          inward = at(0, 0, 0).map((v, i) => (at(1, 0, 0)[i] - v) * -side);
        vault([[...at(u, 0, 0), 0, 0], [...at(u, deep, 0), deep, 0], [...at(u, deep, foot), deep, foot], [...at(u, 0, foot), 0, foot]], inward);
      }
      // behind the vaults: shops, boat sheds and doors.
      const shop = [cell.shop, cell.door, cell.shop + 1, cell.arch, cell.shop + 2, cell.portal, cell.garage][(k * 5 + Math.round(long)) % 7];
      mason.face(
        [
          [...at(middle - half, deep, 0), 0, 0],
          [...at(middle + half, deep, 0), half * 2, 0],
          [...at(middle + half, deep, foot + half), half * 2, foot + half],
          [...at(middle - half, deep, foot + half), 0, foot + half],
        ],
        { skin: shop, paint: cream, bay: half * 2, storey: foot + half, fine: 1 },
      );
    }
    // a course of stone on top, and an iron railing for the people on the street.
    band(mason, at, long, -0.14, high - 0.02, high + 0.26, { skin: cell.slab, paint: stone, fine: 1 });
    for (const [low, top] of [[0.95, 1.02], [0.5, 0.54]]) band(mason, at, long, 0.1, high + 0.26 + low, high + 0.26 + top, { skin: cell.plain, paint: iron, fine: 0.5 }, false);
    for (let u = 0.7; u < long; u += 1.4) band(mason, (v, d, y) => at(u + v, d, y), 0.05, 0.1, high + 0.26, high + 1.3, { skin: cell.plain, paint: iron, fine: 0.5 }, false);
  });
}

// a strip along a wall, `deep` metres into it, with a top if somebody can see it.
function band(mason, at, long, deep, low, high, look, top = true) {
  mason.face([[...at(0, deep, low), 0, 0], [...at(long, deep, low), long, 0], [...at(long, deep, high), long, high - low], [...at(0, deep, high), 0, high - low]], look);
  if (top) mason.face([[...at(0, deep, high), 0, 0], [...at(long, deep, high), long, 0], [...at(long, 0.5, high), long, 0.5 - deep], [...at(0, 0.5, high), 0, 0.5 - deep]], look);
}

// the bell tower of the old town: a square shaft, a storey of arches, an
// octagon and a small dome.
function belfry(mason, x, z, turn, foot) {
  const shaft = { skin: cell.plain, paint: [236, 206, 158], fine: 1 },
    ledge = { skin: cell.slab, paint: stone, fine: 1 };
  const box = (w, low, high, look, top = false) => mason.box({ x, z, w, d: w, turn, low, high, top, ...look });
  box(7.4, foot, 55, shaft);
  box(8.2, 55, 55.7, ledge, true);
  box(6.7, 55.7, 64.4, { ...shaft, skin: cell.arch, bay: 3.35, storey: 8.7 });
  box(7.6, 64.4, 65.1, ledge, true);
  mason.turned({ x, z, turn, sides: 8, rings: [[2.7, 65.1], [2.7, 71.6]], ...shaft, skin: cell.arch, bay: 2.07, storey: 6.5 });
  mason.turned({ x, z, turn, sides: 8, rings: [[3.2, 71.6], [3.2, 72.1], [2.5, 72.1]], ...ledge });
  mason.turned({ x, z, turn, sides: 8, rings: [[2.6, 72.1], [2.3, 74], [1.5, 75.6], [0.5, 76.5], [0.45, 78], [0.06, 78.6], [0.06, 80.6]], ...ledge, skin: cell.oldTile });
}

// the lighthouse on the point.
function lighthouse(mason, x, z, foot, size) {
  const white = { skin: cell.plain, paint: [244, 238, 224], fine: 2 },
    red = { ...white, paint: [178, 52, 38] };
  const spin = (rings, look) => mason.turned({ x, z, turn: 0.2, sides: 16, rings: rings.map(([r, y]) => [r * size, foot + y * size]), ...look });
  spin([[4.2, 0], [4.2, 1.2], [3.1, 1.2], [2.35, 9]], white);
  spin([[2.35, 9], [2.05, 13]], red);
  spin([[2.05, 13], [1.8, 17.4], [2.7, 18.2], [2.7, 18.6], [1.5, 18.6]], white);
  spin([[1.35, 18.6], [1.35, 21.2]], { ...white, skin: cell.modern, paint: [255, 236, 190], bay: (1.35 * Math.PI) / 8, storey: 2.6 });
  spin([[1.8, 21.2], [1.7, 21.5], [0.7, 22.7], [0.12, 23], [0.05, 24.6]], red);
}

// a boat that lies at `x, z` with its bow along `turn`: a hull of three planks to
// a side, a deck, a cabin, and a mast with a furled sail.
const WATER = -2.8;
function boat(mason, { x, z, turn, long, hull, cover, mast = true }) {
  const c = Math.cos(turn),
    s = Math.sin(turn),
    size = long / 10;
  const at = (ahead, side, y) => [x + ahead * s + side * c, WATER + y, z - ahead * c + side * s];
  // how far ahead, half its width at the deck and at the water, height of the deck.
  const ribs = [[0.5, 0.03, 0.0, 1.35], [0.28, 0.115, 0.075, 1.2], [-0.05, 0.16, 0.13, 1.08], [-0.48, 0.12, 0.09, 1.05]].map(([a, b, w, y]) => [a * long, b * long, w * long, y * size]);
  const paint = { skin: cell.plain, paint: hull, fine: 0.7 },
    wood = { ...paint, paint: [206, 168, 118] },
    white = { ...paint, paint: [246, 243, 234] };
  for (let i = 0; i < 3; i++) {
    const [p, q] = [ribs[i], ribs[i + 1]],
      run = p[0] - q[0];
    for (const side of [-1, 1])
      mason.toward([[...at(p[0], side * p[2], -0.1), 0, 0], [...at(q[0], side * q[2], -0.1), run, 0], [...at(q[0], side * q[1], q[3]), run, q[3]], [...at(p[0], side * p[1], p[3]), 0, p[3]]], [side * c, 0, side * s], paint);
    mason.toward([[...at(p[0], -p[1], p[3]), 0, 0], [...at(p[0], p[1], p[3]), 2 * p[1], 0], [...at(q[0], q[1], q[3]), 2 * q[1], run], [...at(q[0], -q[1], q[3]), 0, run]], [0, 1, 0], wood);
  }
  const [a, b, w, y] = ribs[3];
  mason.toward([[...at(a, -w, -0.1), 0, 0], [...at(a, w, -0.1), 2 * w, 0], [...at(a, b, y), 2 * b, y], [...at(a, -b, y), 0, y]], [-s, 0, c], paint);
  const box = (ahead, wide, deep, low, high, look) => {
    const [px, , pz] = at(ahead, 0, 0);
    mason.box({ x: px, z: pz, w: wide, d: deep, turn, low: WATER + low, high: WATER + high, ...look });
  };
  if (!mast) {
    // a motor boat: a dark band of glass under a white roof.
    box(-0.03 * long, 0.22 * long, 0.36 * long, 1.0 * size, 1.55 * size, white);
    box(-0.03 * long, 0.2 * long, 0.32 * long, 1.55 * size, 2.05 * size, { ...paint, paint: [34, 42, 50] });
    box(-0.05 * long, 0.23 * long, 0.4 * long, 2.05 * size, 2.2 * size, white);
    return;
  }
  box(0.02 * long, 0.17 * long, 0.34 * long, 1.0 * size, 1.6 * size, white);
  const [mx, , mz] = at(0.07 * long, 0, 0);
  mason.turned({ x: mx, z: mz, sides: 3, rings: [[0.1, WATER + size], [0.075, WATER + 1.32 * long]], ...white, paint: [226, 222, 212] });
  box(-0.13 * long, 0.045 * long, 0.4 * long, 1.95 * size, 2.35 * size, { ...paint, paint: cover });
}

// boats at the quay of the harbour with their sterns to the promenade, and some at anchor.
function fleet(mason) {
  let seed = 17;
  const dice = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const hulls = [[246, 244, 238], [246, 244, 238], [238, 232, 218], [36, 58, 92], [246, 244, 238], [150, 40, 34], [70, 116, 128]],
    covers = [[40, 74, 118], [226, 214, 188], [32, 60, 74], [150, 44, 40]];
  const pick = (list) => list[Math.floor(dice() * list.length)];
  const moor = (x, z, turn, mast = dice() < 0.72) => boat(mason, { x, z, turn, long: mast ? 9 + dice() * 5 : 7 + dice() * 5, hull: pick(hulls), cover: pick(covers), mast });
  for (let z = -238; z < -62; z += 4.7 + dice() * 0.8) moor(-36 - dice() * 2, z, -Math.PI / 2 + (dice() - 0.5) * 0.06);
  for (let z = -226; z < -110; z += 5.2) for (const side of [-1, 1]) moor(-84 + side * 8.5, z, (side * Math.PI) / 2 + (dice() - 0.5) * 0.08);
  mason.box({ x: -84, z: -168, w: 2.4, d: 130, low: WATER - 0.5, high: WATER + 0.55, skin: cell.slab, paint: stone, fine: 0.5 });
  for (const [x, z] of [[598, -78], [640, -24], [576, -8], [690, -96], [622, 58], [586, 122], [720, 30], [-92, 66], [-138, 10], [-70, 168], [-168, 120], [74, 268], [18, 262], [96, 322], [404, 262], [452, 236]]) moor(x + dice() * 8, z, 4.3 + (dice() - 0.5) * 0.7, dice() < 0.8);
}

export function lay({ houses, quay, terraces }) {
  const mason = new Mason();
  for (const house of houses) mason.house(house);
  arcade(mason, quay, STREET);
  belfry(mason, 81.5, -386.6, 0.28, 26);
  lighthouse(mason, 294, 390, 0, 1);
  fleet(mason);
  // olives stand on low terraces, each held by a wall of dry stone.
  for (const [step, ...line] of terraces) {
    const points = [];
    for (let i = 0; i < line.length; i += 2) points.push([line[i], line[i + 1]]);
    along(points, (long, at) =>
      mason.face([[...at(0, 0, step * 1.25 - 0.2), 0, 0], [...at(long, 0, step * 1.25 - 0.2), long, 0], [...at(long, 0, step * 1.25 + 1.4), long, 1.6], [...at(0, 0, step * 1.25 + 1.4), 0, 1.6]], { skin: cell.dry, paint: stone, fine: 1 }),
    );
  }
  return mason;
}
