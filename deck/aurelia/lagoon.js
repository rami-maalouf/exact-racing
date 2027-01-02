// the lagoon in the middle of the fields: a house on piles that lowers its net into the water, as fishermen build them on
// the adriatic coast, a narrow bridge to it, and flat boats. like the salt works it knows nothing of three.js.
import { cell } from "./built.js";
import { PAN } from "./saltworks.js";

// what stands around the lagoon, as one picture on a round wall. see RING in saltworks.js.
export const POND = { x: 256, z: 80, eye: PAN + 0.36, wide: 84, tall: 0.34 };

const wood = [150, 128, 104],
  pale = [186, 168, 142],
  rope = [96, 88, 78];

// a place that knows its own left, ahead and up.
const spot = (x, z, turn) => {
  const [s, c] = [Math.sin(turn), Math.cos(turn)];
  return (across, ahead, up) => [x + ahead * s + across * c, PAN + up, z - ahead * c + across * s];
};

// a flat boat with a high bow. nobody sits in it.
function punt(mason, x, z, turn, paint) {
  const at = spot(x, z, turn);
  const ribs = [[-2.5, 0.34, 0.5], [-1.3, 0.62, 0.36], [0.2, 0.7, 0.33], [1.6, 0.5, 0.42], [2.7, 0.07, 0.68]];
  const look = { skin: cell.boards, paint, fine: 0.8, mirror: true };
  const inner = { ...look, paint: wood };
  for (let i = 0; i + 1 < ribs.length; i++) {
    const [a, wideA, highA] = ribs[i],
      [b, wideB, highB] = ribs[i + 1];
    for (const side of [-1, 1]) {
      const wall = [at(side * wideA * 0.8, a, -0.1), at(side * wideB * 0.8, b, -0.1), at(side * wideB, b, highB), at(side * wideA, a, highA)];
      const way = at(side, 0, 0).map((v, k) => v - at(0, 0, 0)[k]);
      // the boards lie along the boat.
      const flat = (corners) => corners.map((p, k) => [...p, k > 1 ? 0.6 : 0, k === 1 || k === 2 ? b : a]);
      mason.toward(flat(wall), way, look);
      mason.toward(flat(wall), way.map((v) => -v), inner);
    }
    mason.toward([at(-wideA * 0.8, a, 0.06), at(wideA * 0.8, a, 0.06), at(wideB * 0.8, b, 0.06), at(-wideB * 0.8, b, 0.06)].map((p, k) => [...p, k % 3 ? 1 : 0, k > 1 ? 1 : 0]), [0, 1, 0], inner);
  }
  const [end, wide, high] = ribs[0];
  mason.toward([at(-wide * 0.8, end, -0.1), at(wide * 0.8, end, -0.1), at(wide, end, high), at(-wide, end, high)].map((p, k) => [...p, k % 3 ? 1 : 0, k > 1 ? 0.6 : 0]), at(0, -1, 0).map((v, k) => v - at(0, 0, 0)[k]), look);
}

// the fishing house. its net hangs from four long arms before its open side.
function trabocco(mason, x, z, turn, size, dice) {
  const at = spot(x, z, turn),
    pole = (a, b, r, paint = wood, thin = r) => mason.flock.push([[...at(...a), r], [...at(...b), thin], paint]);
  const box = (across, ahead, w, d, low, high, look) => {
    const [px, , pz] = at(across, ahead, 0);
    mason.box({ x: px, z: pz, w, d, turn, low: PAN + low, high: PAN + high, skin: cell.boards, paint: wood, fine: 0.8, mirror: true, ...look });
  };
  const [w, d, floor] = [5.4 * size, 4.6 * size, 1.7];
  // piles, each a little crooked, and two bars across.
  for (const u of [-0.5, -0.17, 0.17, 0.5]) for (const v of [-0.5, 0, 0.5]) pole([u * w * 1.1 + dice() * 0.3 - 0.15, v * d * 1.2, -0.3], [u * w * 1.05, v * d * 1.15, floor], 0.11);
  for (const v of [-0.6, 0.6]) pole([-w * 0.6, v * d, 0.9], [w * 0.6, v * d, 1.1], 0.06);
  box(0, 0, w * 1.3, d * 1.35, floor, floor + 0.16, { paint: pale });
  box(0, -0.5, w * 0.86, d * 0.72, floor + 0.16, floor + 2.5, { paint: [172, 150, 124] });
  // a window and a door on the side of the net, and a roof of old iron that looks out over them.
  const dark = { skin: cell.plain, paint: [38, 34, 32], fine: 0.8, mirror: true };
  const front = -0.5 + d * 0.36 + 0.03;
  for (const [from, to, low, high] of [[-w * 0.34, -w * 0.08, 1.05, 1.9], [w * 0.1, w * 0.3, 0.16, 2.0]])
    mason.toward([at(from, front, floor + low), at(to, front, floor + low), at(to, front, floor + high), at(from, front, floor + high)].map((p, k) => [...p, k % 3 ? 1 : 0, k > 1 ? 1 : 0]), at(0, 1, 0).map((v, k) => v - at(0, 0, 0)[k]), dark);
  for (const [a, b] of [[-0.5 - d * 0.46, -0.5], [-0.5 + d * 0.62, -0.5]])
    for (const way of [1, -1])
      mason.toward([at(-w * 0.5, a, floor + 2.36), at(w * 0.5, a, floor + 2.36), at(w * 0.5, b, floor + 3.3), at(-w * 0.5, b, floor + 3.3)].map((p, k) => [...p, k % 3 ? w : 0, k > 1 ? 2.4 : 0]), [0, way, 0], { skin: cell.plain, paint: [164, 112, 88], fine: 0.8, mirror: true });
  for (const u of [-1, 1]) mason.toward([[...at(u * w * 0.43, -0.5 - d * 0.36, floor + 2.4), 0, 2.24], [...at(u * w * 0.43, -0.5 + d * 0.36, floor + 2.4), d * 0.72, 2.24], [...at(u * w * 0.43, -0.5, floor + 3.24), d * 0.36, 3.08]], at(u, 0, 0).map((v, k) => v - at(0, 0, 0)[k]), { skin: cell.boards, paint: [172, 150, 124], fine: 0.8, mirror: true });
  // a rail around the floor.
  for (const u of [-1, 1]) pole([u * w * 0.63, -d * 0.6, floor + 1.05], [u * w * 0.63, d * 0.64, floor + 1.05], 0.035, pale);
  // the arms start at the foot of a mast and reach out over the water. ropes hold them.
  const reach = 11.5 * size,
    mast = [0, d * 0.55, floor + 7.4 * size],
    tips = [[-0.46, 0.18, 4.2], [0.46, 0.18, 4.2], [0.5, 1, 5.4], [-0.5, 1, 5.4]].map(([u, v, y]) => [u * reach, d * 0.7 + v * reach, y * size]);
  pole([0, d * 0.55, floor], mast, 0.12);
  for (const tip of tips) {
    pole([Math.sign(tip[0]) * w * 0.3, d * 0.6, floor + 0.2], tip, 0.085, wood, 0.045);
    pole(mast, tip, 0.02, rope);
  }
  for (const u of [-1, 1]) pole(mast, [u * w * 0.4, -d * 0.6, floor + 0.2], 0.02, rope);
  // the net: threads between the four arms that hang down in the middle.
  const cells = 7;
  const thread = (a, b) => {
    const mix = (p, q, t) => p.map((v, k) => v * (1 - t) + q[k] * t);
    const [p, q] = [mix(tips[0], tips[1], a), mix(tips[3], tips[2], a)],
      sag = 2.1 * size * (1 - (2 * a - 1) ** 2) * (1 - (2 * b - 1) ** 2) + 0.5 * size * (1 - Math.max((2 * a - 1) ** 2, (2 * b - 1) ** 2));
    const [u, v, y] = mix(p, q, b);
    return [u, v, y - sag];
  };
  for (let i = 0; i <= cells; i++)
    for (let k = 0; k < cells; k++) {
      pole(thread(i / cells, k / cells), thread(i / cells, (k + 1) / cells), 0.012, rope);
      pole(thread(k / cells, i / cells), thread((k + 1) / cells, i / cells), 0.012, rope);
    }
}

export function fishery(mason, dice) {
  trabocco(mason, 262, 77, 0.62, 1, dice);
  trabocco(mason, 322, 104, -0.4, 0.8, dice);
  // the bridge from the southern shore, two planks wide.
  const [ax, az, bx, bz] = [257, 114, 259.6, 80.6],
    long = Math.hypot(bx - ax, bz - az),
    turn = Math.atan2(bx - ax, az - bz),
    at = spot(ax, az, turn);
  mason.box({ x: (ax + bx) / 2, z: (az + bz) / 2, w: 1.1, d: long, turn, low: PAN + 1.02, high: PAN + 1.14, skin: cell.boards, paint: pale, fine: 0.6, mirror: true });
  for (let u = 1.5; u < long; u += 3.4) for (const side of [-0.5, 0.5]) mason.flock.push([[...at(side + dice() * 0.1, u, -0.3), 0.07], [...at(side, u, side > 0 ? 2.05 : 1.05), 0.06], wood]);
  for (let u = 1.5; u + 3.4 < long; u += 3.4) mason.flock.push([[...at(0.5, u, 2.0), 0.02], [...at(0.5, u + 3.4, 2.0), 0.02], rope]);
  for (const [x, z, a, paint] of [[251.5, 93, 0.5, [70, 128, 142]], [255, 98, 0.2, [214, 208, 190]], [226, 62, 2.2, [176, 74, 52]], [300, 70, 1.1, [60, 92, 128]], [330, 60, -0.7, [214, 208, 190]]]) punt(mason, x, z, a, paint);
  // poles to tie a boat to, in twos and threes along the deep water.
  for (const [x, z, count] of [[222, 60, 2], [240, 58, 3], [286, 62, 2], [306, 74, 3], [328, 54, 2], [204, 82, 2], [336, 92, 2]])
    for (let i = 0; i < count; i++) {
      const [px, pz] = [x + dice() * 1.4 - 0.7, z + dice() * 1.4 - 0.7];
      mason.flock.push([[px, PAN - 0.3, pz, 0.1], [px + dice() * 0.3 - 0.15, PAN + 1.7 + dice() * 0.9, pz, 0.08], wood]);
    }
}
