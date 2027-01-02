// the lavender in the loop of the road, with an old farm between its rows. the road goes around it from the second stand to
// the bridge, so its furrows open and close beside the driver.
import { cell, tone } from "./built.js";
import { beside } from "./roadside.js";
import { inside } from "./saltworks.js";

const WAY = (18 * Math.PI) / 180;
const [dx, dz] = [Math.sin(WAY), -Math.cos(WAY)];
const GAP = 1.8;
// the length of the last plant of a row.
const TIP = 0.7;

// the field ends some metres before the barrier, behind the stand, and in the east before the wall of the town.
const edge = (first, last, step, side) => Array.from({ length: Math.floor((last - first) / step) + 1 }, (_, i) => beside(first + i * step, side).slice(0, 2));
const border = () => [...edge(588, 642, 9, -20.5), ...edge(650, 704, 27, -37), ...edge(713, 983, 9, -20.5), [296.5, -90], [290.5, -118], [284.5, -146]];
// a round hill carries the field, and the farm stands on its level top. tools/coast/near.py shapes the same hill.
const FARM = { x: 247, z: -58, turn: 0.42, foot: 4.6 };
const rise = (x, z) => {
  const t = Math.min(1, Math.max(0, (52 - Math.hypot(x - FARM.x, z - FARM.z)) / 35));
  return FARM.foot * t * t * (3 - 2 * t);
};
// the yard of the farm, and the lane that leads to it.
const spot = (u, v) => [FARM.x + u * Math.cos(FARM.turn) - v * Math.sin(FARM.turn), FARM.z + u * Math.sin(FARM.turn) + v * Math.cos(FARM.turn)];
const yards = [
  [[-17, -14], [18, -14], [18, 13], [-17, 13]].map(([u, v]) => spot(u, v)),
  [[17, 3], [42, 3], [42, 8], [17, 8]].map(([u, v]) => spot(u, v)),
];

// the parts of a line that lie in the field and in no yard.
function free(field, from) {
  let parts = inside(field, from, [dx, dz]);
  for (const yard of yards)
    for (const [low, high] of inside(yard, from, [dx, dz]))
      parts = parts.flatMap(([a, b]) => (high < a || low > b ? [[a, b]] : [[a, low], [high, b]]));
  // nobody plants a row of two bushes.
  return parts.filter(([a, b]) => b - a > 8);
}

function rows(mason, dice) {
  const field = border(),
    across = field.map(([x, z]) => -x * dz + z * dx),
    [first, last] = [Math.min(...across), Math.max(...across)];
  // stems below and flowers above on both sides of a row, flowers alone on its top.
  const bush = { skin: cell.lavender, fine: 0.6, glow: 64, bay: 2.8, storey: 3.1 };
  for (let v = first + 1; v < last; v += GAP) {
    const from = [-dz * v, dx * v],
      tone = 0.8 + dice() * 0.2;
    // no two rows have the same colour: one is younger and greener, one has more flowers.
    bush.paint = [226, 226 - dice() * 16, 236].map((c) => Math.round(c * tone));
    for (const [a, b] of free(field, from)) {
      const count = Math.round((b - a - 2 * TIP) / 3.4) + 2,
        slip = dice() * 2.8;
      // the plants grow a little unevenly, and the row is round like they are: a foot, a shoulder and a ridge. its two ends go
      // down to the ground, because the driver looks along some rows.
      const posts = Array.from({ length: count + 1 }, (_, i) => ({
        u: i === 0 ? a : i === count ? b : a + TIP + ((b - a - 2 * TIP) * (i - 1)) / (count - 2),
        high: 0.5 + dice() * 0.18,
        half: 0.46 + dice() * 0.14,
        lean: dice() * 0.16 - 0.08,
      }));
      for (const end of [posts[0], posts[count]]) Object.assign(end, { high: 0.1, half: end.half * 0.4 });
      const at = ({ u, lean }, side, y) => {
        const [x, z] = [from[0] + dx * u - dz * (side + lean), from[1] + dz * u + dx * (side + lean)];
        return [x, y + rise(x, z), z];
      };
      for (let i = 0; i < count; i++) {
        const [p, q] = [posts[i], posts[i + 1]],
          [near, far] = [p.u - a + slip, q.u - a + slip];
        const foot = ({ half }, side) => [side * half, 0.02],
          shoulder = ({ half, high }, side) => [side * half * 0.76, high * 0.72],
          ridge = ({ high }) => [0, high];
        for (const side of [-1, 1])
          for (const [low, up, from, to, rises] of [[foot, shoulder, 0, 0.5, 0.5], [shoulder, ridge, 1.41 + side * 0.31, 1.41, 1]])
            mason.toward([[...at(p, ...low(p, side)), near, from], [...at(q, ...low(q, side)), far, from], [...at(q, ...up(q, side)), far, to], [...at(p, ...up(p, side)), near, to]], [-dz * side, rises, dx * side], bush);
      }
    }
  }
}

// a long house of field stone, a barn, a tower for doves, a well and the washing of the day.
function farm(mason, dice) {
  const wall = [236, 206, 160],
    turn = FARM.turn;
  const house = (u, v, w, d, high, kind, slope, skin, paint, more = {}) => {
    const [x, z] = spot(u, v);
    mason.house([x, z, w, d, turn + (more.turn ?? 0), FARM.foot - 0.4, FARM.foot + high, kind, slope, 15, 1.4, more.dice ?? 23, skin, paint, 5, more.street ?? 0]);
  };
  house(-4, -5, 15, 8.4, 7.1, 1, 0.36, 8, wall, { street: 4, dice: 61 });
  house(7.6, -5.6, 8.4, 7, 5.0, 1, 0.36, 0, [240, 214, 172], { street: 4, dice: 37 });
  house(-14, 1.5, 6.6, 12, 5.2, 2, 0.4, cell.rubble, [255, 240, 214]);
  const round = (u, v, rings, look) => {
    const [x, z] = spot(u, v);
    mason.turned({ x, z, turn, sides: 12, rings: rings.map(([r, y]) => [r, FARM.foot + y]), fine: 1.2, ...look });
  };
  round(13.4, 2.4, [[2.5, -0.5], [2.3, 7.6]], { skin: cell.rubble, paint: [255, 240, 214] });
  round(13.4, 2.4, [[2.42, 7.0], [2.42, 7.25], [2.3, 7.25]], { skin: cell.slab, paint: tone.stone });
  round(13.4, 2.4, [[2.85, 7.5], [0.05, 9.6]], { skin: cell.oldTile, paint: [255, 255, 255] });
  // the well: a ring of stone, two posts and a beam.
  round(4, 5.5, [[0.85, -0.4], [0.85, 0.85], [0.6, 0.85], [0.6, 0.3]], { skin: cell.ashlar, paint: tone.stone });
  const pole = (a, b, r, paint = tone.iron) => mason.tubes.push([[...a, r], [...b, r], paint]);
  const post = (u, v, y) => {
    const [x, z] = spot(u, v);
    return [x, FARM.foot + y, z];
  };
  for (const u of [3.25, 4.75]) pole(post(u, 5.5, 0.8), post(u, 5.5, 2.3), 0.04);
  pole(post(3.1, 5.5, 2.3), post(4.9, 5.5, 2.3), 0.04);
  // sheets on a line, white and blue, with the sun behind them.
  pole(post(-9, 8, 0), post(-9, 8, 2.2), 0.05, [150, 128, 104]);
  pole(post(-0.5, 8, 0), post(-0.5, 8, 2.2), 0.05, [150, 128, 104]);
  pole(post(-9, 8, 2.1), post(-0.5, 8, 2.1), 0.012);
  [[-8.4, 1.7, 1.5, [250, 248, 240]], [-6.5, 1.5, 1.3, [96, 128, 186]], [-4.7, 1.6, 1.6, [250, 248, 240]], [-2.8, 1.1, 1.0, [226, 120, 92]]].forEach(([u, wide, deep, paint]) => {
    const sway = dice() * 0.24 - 0.12;
    const cloth = [[...post(u, 8, 2.08), 0, deep], [...post(u + wide, 8, 2.08), wide, deep], [...post(u + wide, 8 + sway, 2.08 - deep), wide, 0], [...post(u, 8 + sway, 2.08 - deep), 0, 0]];
    for (const side of [-1, 1]) mason.toward(cloth, [-Math.sin(turn) * side, 0, Math.cos(turn) * side], { skin: cell.plain, paint, fine: 1.4, glow: 90 });
  });
  // a low wall of dry stone around the yard, open at the lane.
  const wallTo = (a, b) => {
    const [ax, az] = spot(...a), [bx, bz] = spot(...b);
    mason.box({ x: (ax + bx) / 2, z: (az + bz) / 2, w: Math.hypot(bx - ax, bz - az), d: 0.5, turn: Math.atan2(bz - az, bx - ax), low: FARM.foot - 0.9, high: FARM.foot + 0.85, skin: cell.dry, paint: tone.stone, fine: 1.2 });
  };
  wallTo([-17, 13], [18, 13]);
  wallTo([18, 13], [18, 8.2]);
  wallTo([18, 2.8], [18, -14]);
}

export function lavender(mason, dice) {
  rows(mason, dice);
  farm(mason, dice);
}
