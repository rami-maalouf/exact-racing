// the salt pans inside of the first corners: basins of still water between low banks, heaps of white salt, an old mill
// with its house, and flamingos. it knows nothing of three.js, like the rest of the plan.
import { circuits } from "../track.js";
import { cell, tone } from "./built.js";

// the level of the water, and how far the banks stand out of it.
export const PAN = -0.42;
const BANK = 0.26;
// the basins lie along the road to the hairpin. each is `size` metres across and along it.
const TURN = (227 * Math.PI) / 180;
export const basins = { middle: [142, -142], across: [Math.cos(TURN), Math.sin(TURN)], along: [Math.sin(TURN), -Math.cos(TURN)], size: [29, 43] };
// the wheel of the mill: the middle of its sails, the way that it looks, and how long a sail is.
export const wheel = { at: [0, 0, 0], way: (84 * Math.PI) / 180, reach: 6.4 };

// what stands around the pans is one picture on a round wall, seen from their middle: tools/coast/skyline.mjs records it.
export const RING = { x: 118, z: -142, eye: PAN + 0.36, wide: 150, tall: 0.34 };

const track = circuits[0];
const beside = (s, side) => {
  const { x, z, h } = track.at(s);
  return [x + side * Math.cos(h), z + side * Math.sin(h), h];
};
const mill = beside(703, 28);
wheel.at = [mill[0] + 3.25 * Math.sin(wheel.way), 8.3, mill[1] - 3.25 * Math.cos(wheel.way)];

const salt = [255, 251, 243],
  crust = [246, 236, 218];

// the parts of a straight line that lie inside of the edge, as pairs of metres from `from`.
function inside(edge, [x, z], [dx, dz]) {
  const cuts = [];
  for (let i = 0; i < edge.length; i++) {
    const [ax, az] = edge[i],
      [bx, bz] = edge[(i + 1) % edge.length],
      det = dx * (bz - az) - dz * (bx - ax);
    if (Math.abs(det) < 1e-9) continue;
    const u = ((ax - x) * (bz - az) - (az - z) * (bx - ax)) / det,
      v = ((ax - x) * dz - (az - z) * dx) / det;
    if (v >= 0 && v < 1) cuts.push(u);
  }
  cuts.sort((a, b) => a - b);
  return Array.from({ length: cuts.length >> 1 }, (_, i) => [cuts[i * 2], cuts[i * 2 + 1]]).filter(([a, b]) => b - a > 1);
}

// a low bank of pale stone from one place to another, white where the salt dries on it.
function bank(mason, [ax, az], [bx, bz], half, high) {
  const long = Math.hypot(bx - ax, bz - az),
    [tx, tz] = [(bx - ax) / long, (bz - az) / long];
  const at = (u, side, y) => [ax + tx * u - tz * side, PAN + y, az + tz * u + tx * side];
  const look = { skin: cell.slab, paint: crust, fine: 0.6, mirror: true };
  mason.toward([[...at(0, -half, high), 0, 0], [...at(long, -half, high), long, 0], [...at(long, half, high), long, half * 2], [...at(0, half, high), 0, half * 2]], [0, 1, 0], look);
  for (const side of [-1, 1])
    mason.toward([[...at(0, side * (half + 0.16), -0.1), 0, 0], [...at(long, side * (half + 0.16), -0.1), long, 0], [...at(long, side * half, high), long, 0.4], [...at(0, side * half, high), 0, 0.4]], [-tz * side, 0.2, tx * side], { ...look, skin: cell.rubble });
}

// salt, raked into a heap.
function heap(mason, x, z, foot, size, dice) {
  const rings = [[1.75, 0], [1.42, 0.42], [0.86, 0.95], [0.3, 1.34], [0.04, 1.42]].map(([r, y]) => [r * size, foot + y * size]);
  mason.turned({ x, z, turn: dice() * 6, sides: 9, rings, skin: cell.plain, paint: salt, fine: 0.8, mirror: true });
}

// one bird: two thin legs, a body, a neck in the form of an s, and a bent beak. who eats has the beak in the water.
function flamingo(flock, x, z, facing, size, eats, dice) {
  const [s, c] = [Math.sin(facing), Math.cos(facing)];
  const at = (ahead, side, y) => [x + (ahead * s + side * c) * size, PAN - 0.05 + y * size, z + (-ahead * c + side * s) * size];
  const pale = dice() * 26,
    pink = [246, 172 + pale, 158 + pale],
    deep = [232, 122 + pale, 112 + pale],
    leg = [214, 112, 108];
  const limb = (a, b, from, to, paint) => flock.push([[...at(...a), from * size], [...at(...b), to * size], paint]);
  limb([0.02, 0.05, 0], [-0.02, 0.04, 0.68], 0.012, 0.016, leg);
  limb([0.06, -0.05, 0], [0.0, -0.04, 0.68], 0.012, 0.016, leg);
  limb([-0.4, 0, 0.7], [-0.2, 0, 0.76], 0.025, 0.11, deep);
  limb([-0.21, 0, 0.76], [0.05, 0, 0.81], 0.11, 0.142, deep);
  limb([0.03, 0, 0.81], [0.24, 0, 0.87], 0.142, 0.06, pink);
  const neck = eats ? [[0.2, 0, 0.86], [0.36, 0, 0.74], [0.4, 0, 0.46], [0.36, 0, 0.2], [0.4, 0, 0.12]] : [[0.2, 0, 0.86], [0.33, 0, 0.98], [0.27, 0, 1.16], [0.24, 0, 1.32], [0.3, 0, 1.4]];
  for (let i = 0; i + 1 < neck.length; i++) limb(neck[i], neck[i + 1], 0.045 - i * 0.006, 0.04 - i * 0.006, pink);
  const [ahead, , y] = neck[4];
  limb([ahead - 0.02, 0, y], [ahead + 0.06, 0, y - 0.005], 0.036, 0.03, pink);
  limb([ahead + 0.06, 0, y - 0.005], [ahead + 0.12, 0, y - 0.09], 0.022, 0.012, [58, 44, 44]);
}

export function saltworks(mason, edge, dice) {
  // the edge of the pans: a course of stone that the path runs along.
  const wall = { skin: cell.slab, paint: crust, fine: 0.8 };
  for (let i = 0; i < edge.length; i++) {
    const [ax, az] = edge[i],
      [bx, bz] = edge[(i + 1) % edge.length],
      long = Math.hypot(bx - ax, bz - az),
      [tx, tz] = [(bx - ax) / long, (bz - az) / long];
    // `deep` metres out of the water.
    const at = (u, deep, y) => [ax + tx * u + tz * deep, y, az + tz * u - tx * deep];
    mason.toward([[...at(0, 0, -0.8), 0, 0], [...at(long, 0, -0.8), long, 0], [...at(long, 0, 0.03), long, 0.8], [...at(0, 0, 0.03), 0, 0.8]], [-tz, 0, tx], { ...wall, skin: cell.rubble, mirror: true });
    mason.toward([[...at(-0.3, 0, 0.03), 0, 0], [...at(long + 0.3, 0, 0.03), long, 0], [...at(long + 0.3, 1.1, 0.03), long, 1.1], [...at(-0.3, 1.1, 0.03), 0, 1.1]], [0, 1, 0], wall);
    mason.toward([[...at(-0.3, 1.1, -0.5), 0, 0], [...at(long + 0.3, 1.1, -0.5), long, 0], [...at(long + 0.3, 1.1, 0.03), long, 0.53], [...at(-0.3, 1.1, 0.03), 0, 0.53]], [tz, 0, -tx], wall);
  }
  // the banks between the basins. every third one is broad enough for a cart.
  const { middle, across, along, size } = basins;
  const lines = [];
  for (let k = -5; k <= 5; k++) {
    lines.push([[middle[0] + across[0] * k * size[0], middle[1] + across[1] * k * size[0]], along, k % 3 ? 0.45 : 1.3, BANK]);
    lines.push([[middle[0] + along[0] * k * size[1], middle[1] + along[1] * k * size[1]], across, 0.55, BANK - 0.03]);
  }
  for (const [from, way, half, high] of lines)
    for (const [a, b] of inside(edge, from, way)) bank(mason, [from[0] + way[0] * a, from[1] + way[1] * a], [from[0] + way[0] * b, from[1] + way[1] * b], half, high);
  // salt dries in rows on the broad banks, and beside the mill.
  for (const k of [0, -3]) {
    const from = [middle[0] + across[0] * k * size[0], middle[1] + across[1] * k * size[0]];
    for (const [a, b] of inside(edge, from, along)) for (let u = a + 5; u < b - 4; u += 5.4) if (Math.abs(((u / size[1]) % 1) - 0.5) > 0.12) heap(mason, from[0] + along[0] * u, from[1] + along[1] * u, PAN + BANK, 0.72 + dice() * 0.2, dice);
  }
  for (const [s, side, big] of [[689, 21, 1.1], [689.5, 25, 1.25], [690, 29.4, 1.15], [691, 33.6, 1], [695, 20.4, 1.2], [700.5, 20.2, 1]]) heap(mason, ...beside(s, side).slice(0, 2), -0.05, big, dice);
  // the mill: a round tower of pale stone under a red hood that turns into the wind.
  const [x, z] = mill,
    stone = { skin: cell.rubble, paint: [250, 238, 214], fine: 2, mirror: true };
  const round = (rings, look, sides = 14) => mason.turned({ x, z, turn: wheel.way, sides, rings, ...stone, ...look });
  round([[3.7, -0.1], [3.7, 0.5], [3.25, 0.5]], { paint: tone.stone });
  round([[3.2, 0.5], [2.75, 4], [2.4, 7.1]], {});
  round([[2.4, 7.1], [2.72, 7.25], [2.72, 7.5], [2.45, 7.5]], { skin: cell.slab, paint: tone.stone, fine: 1 });
  round([[2.6, 7.5], [2.5, 8.2], [1.75, 9.5], [0.7, 10.4], [0.08, 10.7]], { skin: cell.plain, paint: [156, 62, 44], fine: 1 });
  // the axle of the sails, a door and two windows.
  const [ws, wc] = [Math.sin(wheel.way), Math.cos(wheel.way)];
  mason.tubes.push([[x + ws * 1.8, 8.3, z - wc * 1.8, 0.2], [x + ws * 3.7, 8.3, z - wc * 3.7, 0.16], [74, 54, 42]]);
  const opening = (turn, radius, low, high, wide, look) => {
    const [s, c] = [Math.sin(turn), Math.cos(turn)];
    const at = (u, y, r) => [x + r * s + u * c, y, z - r * c + u * s, u + wide / 2, y - low];
    mason.toward([at(-wide / 2, low, radius[0]), at(wide / 2, low, radius[0]), at(wide / 2, high, radius[1]), at(-wide / 2, high, radius[1])], [s, 0, -c], { ...stone, bay: wide, storey: high - low, ...look });
  };
  const dark = { skin: cell.plain, paint: [40, 36, 34], fine: 1 };
  opening(wheel.way + 0.5, [3.24, 2.95], 0.5, 2.7, 1.3, { skin: cell.door });
  opening(wheel.way - 0.35, [2.86, 2.79], 3.6, 4.5, 0.7, dark);
  opening(wheel.way + 0.1, [2.62, 2.54], 5.5, 6.3, 0.6, dark);
  // the house where the salt is ground, low and white.
  const [hx, hz, hh] = beside(716, 27.5);
  mason.house([hx, hz, 10, 5.4, hh - Math.PI / 2 + 0.12, -0.05, 3.5, 1, 0.42, 15, 1.4, 41, 16, [252, 240, 216], 5, 15]);
  // flamingos stand together in the shallow water before the third corner.
  for (const [s, side, count, wide] of [[612, 33, 13, 6.5], [566, 44, 7, 4.5], [300, 58, 8, 5]]) {
    const [mx, mz] = beside(s, side);
    for (let i = 0; i < count; i++) {
      const a = i * 2.399963,
        r = wide * Math.sqrt((i + 0.4) / count);
      flamingo(mason.flock, mx + r * Math.cos(a) + dice() - 0.5, mz + r * Math.sin(a) + dice() - 0.5, 1.2 + dice() * 3.4, 0.95 + dice() * 0.25, dice() < 0.4, dice);
    }
  }
}
