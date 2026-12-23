import { cell } from "./built.js";

// the boats of this coast, each with its bow along `turn`. a yacht has a cabin, a mast with its ropes and a sail
// under a cover. a motor boat has a wheelhouse. a pointu is the small wooden boat of the fishermen.
const WATER = -2.8;
const white = [246, 243, 234],
  deck = [226, 214, 190],
  wood = [176, 128, 80],
  glass = [30, 38, 46],
  metal = [216, 216, 210],
  rope = [120, 122, 122];
const hulls = [white, white, [238, 230, 214], white, [34, 52, 82], white, [186, 206, 204]],
  covers = [[38, 62, 104], [226, 214, 188], [32, 60, 74], [132, 44, 40], [40, 74, 118]],
  // the upper planks and the lower ones.
  pointus = [[[52, 106, 148], white], [white, [52, 128, 126]], [[222, 178, 84], [52, 84, 124]], [[166, 66, 50], white], [white, [58, 96, 140]]];
// ribs from the stern to the bow, in parts of the length: where it stands, half its width at the deck and at the
// water, and the height of the deck over the water.
const shapes = {
  yacht: [[-0.5, 0.112, 0.085, 0.102], [-0.26, 0.148, 0.125, 0.1], [0, 0.16, 0.135, 0.104], [0.22, 0.134, 0.095, 0.112], [0.39, 0.074, 0.035, 0.124], [0.5, 0.006, 0, 0.138]],
  pointu: [[-0.5, 0.01, 0, 0.17], [-0.36, 0.13, 0.07, 0.135], [-0.1, 0.18, 0.14, 0.118], [0.15, 0.17, 0.12, 0.124], [0.36, 0.1, 0.045, 0.155], [0.5, 0.01, 0, 0.195]],
};

export function boat(mason, { x, z, turn, dice, kind = dice() < 0.72 ? "yacht" : "motor", long = { yacht: 9 + dice() * 5, motor: 7 + dice() * 5, pointu: 5 + dice() * 1.6 }[kind] }) {
  const pick = (list) => list[Math.floor(dice() * list.length)];
  const [upper, lower] = kind === "pointu" ? pick(pointus) : [pick(hulls), pick([[36, 58, 92], [60, 72, 80], [120, 40, 36]])];
  const cover = pick(covers),
    ribs = shapes[kind === "pointu" ? "pointu" : "yacht"];
  const c = Math.cos(turn),
    s = Math.sin(turn),
    tall = kind === "yacht" ? 1.32 * long : kind === "pointu" ? 2.6 : 0;
  // the water wants to know what stands on it.
  mason.afloat.push({ x, z, along: [s, -c], long, wide: 0.3 * long, high: 0.115 * long, paint: upper, mast: tall, thick: 0.09 });
  // a place on the boat in parts of its length, with the height in metres over the water.
  const at = (ahead, side, y) => [x + (ahead * s + side * c) * long, WATER + y, z + (side * s - ahead * c) * long];
  const look = (paint) => ({ skin: cell.plain, paint, fine: 0.5 });
  // four corners as [ahead, side, height], seen from `way` in the same measure.
  const sheet = (corners, way, paint) => {
    const [px, py, pz] = [...at(way[0], way[1], 0)].map((v, i) => v - at(0, 0, 0)[i]);
    const [a, b, , d] = corners.map((p) => at(...p));
    const run = Math.hypot(...a.map((v, i) => v - b[i])),
      rise = Math.hypot(...a.map((v, i) => v - d[i]));
    const placed = corners.map((p, i) => [...at(...p), i === 1 || i === 2 ? run : 0, i > 1 ? rise : 0]);
    // at the bow two corners meet in one.
    const apart = placed.filter((p, i) => Math.hypot(...[0, 1, 2].map((k) => p[k] - placed[(i + 3) % 4][k])) > 0.01);
    if (apart.length > 2) mason.toward(apart, [px, py + (way[2] ?? 0), pz], look(paint));
  };
  // a cabin: its ends, half its width behind and in front, its foot, its roof, and how far the front leans back.
  const cabin = (back, front, wide, narrow, low, high, lean, paint) => {
    const top = front - lean;
    for (const side of [-1, 1]) sheet([[back, side * wide, low], [front, side * narrow, low], [top, side * narrow * 0.9, high], [back, side * wide * 0.9, high]], [0, side], paint);
    sheet([[front, -narrow, low], [front, narrow, low], [top, narrow * 0.9, high], [top, -narrow * 0.9, high]], [1, 0], paint);
    sheet([[back, -wide, low], [back, wide, low], [back, wide * 0.9, high], [back, -wide * 0.9, high]], [-1, 0], paint);
    sheet([[back, -wide * 0.9, high], [back, wide * 0.9, high], [top, narrow * 0.9, high], [top, -narrow * 0.9, high]], [0, 0, 1], paint);
  };
  const line = 0.022 * long + 0.06,
    floor = kind === "pointu" ? 0.055 * long : null;
  for (let i = 0; i + 1 < ribs.length; i++) {
    const [p, q] = [ribs[i], ribs[i + 1]];
    const middle = ([, d, w, y]) => w + (d - w) * (kind === "pointu" ? 0.62 : line / (y * long));
    const mark = ([, , , y]) => (kind === "pointu" ? y * long * 0.6 : line);
    for (const side of [-1, 1]) {
      sheet([[p[0], side * p[2], -0.1], [q[0], side * q[2], -0.1], [q[0], side * middle(q), mark(q)], [p[0], side * middle(p), mark(p)]], [0, side], lower);
      sheet([[p[0], side * middle(p), mark(p)], [q[0], side * middle(q), mark(q)], [q[0], side * q[1], q[3] * long], [p[0], side * p[1], p[3] * long]], [0, side], upper);
      // the inside of an open boat.
      if (floor) sheet([[p[0], side * p[1], p[3] * long], [q[0], side * q[1], q[3] * long], [q[0], side * q[2], floor], [p[0], side * p[2], floor]], [0, -side], wood);
    }
    const lay = floor ? [p[2], q[2], floor, floor] : [p[1], q[1], p[3] * long - 0.03, q[3] * long - 0.03];
    sheet([[p[0], -lay[0], lay[2]], [p[0], lay[0], lay[2]], [q[0], lay[1], lay[3]], [q[0], -lay[1], lay[3]]], [0, 0, 1], floor ? wood : deck);
  }
  const [a, d, w, y] = ribs[0];
  if (!floor) sheet([[a, -w, -0.1], [a, w, -0.1], [a, d, y * long], [a, -d, y * long]], [-1, 0], upper);
  const tube = (from, to, r, paint, q = r) => mason.tubes.push([[...at(...from), r], [...at(...to), q], paint]);
  if (kind === "pointu") {
    if (dice() < 0.45) cabin(-0.2, 0.06, 0.09, 0.08, 0.1 * long, 0.1 * long + 1.05, 0.02, white);
    else for (const bench of [-0.22, 0.1]) sheet([[bench - 0.03, -0.15, 0.105 * long], [bench + 0.03, -0.15, 0.105 * long], [bench + 0.03, 0.15, 0.105 * long], [bench - 0.03, 0.15, 0.105 * long]], [0, 0, 1], deck);
    tube([0.18, 0, 0.3], [0.17, 0, tall], 0.045, wood, 0.03);
    tube([0.17, 0, tall], [0.49, 0, 0.19 * long], 0.008, rope);
    return;
  }
  const foot = 0.104 * long;
  if (kind === "motor") {
    cabin(-0.2, 0.24, 0.115, 0.08, foot - 0.05, foot + 0.55, 0.05, white);
    cabin(-0.18, 0.17, 0.104, 0.082, foot + 0.55, foot + 1.12, 0.09, glass);
    cabin(-0.24, 0.1, 0.112, 0.09, foot + 1.12, foot + 1.24, 0, white);
    tube([-0.06, 0, foot + 1.2], [-0.1, 0, foot + 2.2], 0.03, white);
  } else {
    cabin(-0.1, 0.24, 0.094, 0.05, foot - 0.05, foot + 0.045 * long, 0.03, white);
    for (const side of [-1, 1]) sheet([[-0.04, side * 0.0915, foot + 0.17], [0.16, side * 0.0625, foot + 0.17], [0.16, side * 0.0595, foot + 0.032 * long], [-0.04, side * 0.0885, foot + 0.032 * long]], [0, side], glass);
    sheet([[-0.42, -0.07, foot], [-0.42, 0.07, foot], [-0.12, 0.08, foot], [-0.12, -0.08, foot]], [0, 0, 1], [120, 86, 54]);
    // a hood of cloth over the way down into the cabin.
    cabin(-0.15, -0.04, 0.085, 0.075, foot + 0.02 * long, foot + 0.085 * long, 0.045, cover);
    const step = 0.07;
    tube([step, 0, foot], [step - 0.01, 0, tall], 0.075, metal, 0.05);
    tube([step, 0, foot + 0.085 * long], [-0.36, 0, foot + 0.092 * long], 0.17, cover, 0.12);
    tube([0.49, 0, 0.14 * long], [step, 0, tall * 0.95], 0.055, [236, 230, 216], 0.03);
    tube([-0.5, 0, 0.1 * long], [step - 0.01, 0, tall], 0.01, rope);
    for (const side of [-1, 1]) {
      tube([step - 0.02, side * 0.155, 0.1 * long], [step - 0.004, side * 0.075, tall * 0.55], 0.01, rope);
      tube([step - 0.004, side * 0.075, tall * 0.55], [step - 0.008, 0, tall * 0.93], 0.01, rope);
    }
    tube([step - 0.004, -0.075, tall * 0.55], [step - 0.004, 0.075, tall * 0.55], 0.025, metal);
  }
  // wires along both sides, so that nobody falls into the sea.
  for (const side of [-1, 1])
    for (const [i, j] of [[0, 2], [2, 4], [4, 5]]) {
      const [p, q] = [ribs[i], ribs[j]];
      tube([p[0], side * p[1] * 0.97, p[3] * long + 0.6], [q[0], side * q[1] * 0.97, q[3] * long + 0.6], 0.012, metal);
      tube([p[0], side * p[1] * 0.97, p[3] * long], [p[0], side * p[1] * 0.97, p[3] * long + 0.6], 0.014, metal);
    }
}
