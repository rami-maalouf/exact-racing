import { cell, tone } from "./built.js";

// a boat that lies at `x, z` with its bow along `turn`: a hull of three planks to
// a side, a deck, a cabin, and a mast with a furled sail.
const WATER = -2.8;
const hulls = [[246, 244, 238], [246, 244, 238], [238, 232, 218], [36, 58, 92], [246, 244, 238], [150, 40, 34], [70, 116, 128]],
  covers = [[40, 74, 118], [226, 214, 188], [32, 60, 74], [150, 44, 40]];
export function boat(mason, { x, z, turn, dice, mast = dice() < 0.72 }) {
  const pick = (list) => list[Math.floor(dice() * list.length)];
  const long = mast ? 9 + dice() * 5 : 7 + dice() * 5,
    hull = pick(hulls),
    cover = pick(covers);
  const c = Math.cos(turn),
    s = Math.sin(turn),
    size = long / 10;
  // the water wants to know what stands on it.
  mason.afloat.push({ x, z, along: [s, -c], long, wide: 0.3 * long, high: 1.15 * size, paint: hull, mast: mast ? 1.32 * long : 0, thick: 0.09 });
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
