import * as T from "../../three.js";
import { local } from "../kit.js";
import { team } from "../paddock.js";

const concrete = 0xb9b8b2,
  white = 0xe6e6e1,
  ink = 0x23282d,
  steel = 0x6b7379,
  asphalt = 0x3d3f42,
  apron = 0x8f908c,
  green = 0x1f8f63;

// the pit lane: the distance from the timing line, how far its two edges and the end of the asphalt lie to the left of
// the middle of the road, and how high it lies over it. the places are from the picture of 2020, the heights from the
// laser points. it begins at a nose of tyres in the last bend.
const lane = [
  [-176, 25.4, 31.2, 36.5, -1.35], [-149, 23.7, 30, 36.5, -0.9], [-129, 17, 25, 36.5, -0.6], [-119, 14.5, 21.8, 36, -0.5],
  [-109, 12.5, 19, 31, -0.4], [-89, 12.5, 18, 24, -0.3], [-59, 12.5, 18, 21.2, 0], [-39, 12.5, 18, 21.2, 0.45],
  [-19, 12.5, 18, 21.2, 1.1], [1, 12.5, 18, 21.2, 1.7], [20, 12.5, 18, 21.2, 2.35], [36, 12.5, 18, 21.4, 2.55],
  [42, 12.5, 16.4, 25.4, 2.4], [70, 12.5, 16.4, 25.4, 1.5], [90, 12.5, 16.4, 25.4, 0.85], [120, 12.5, 16.4, 25.4, 0],
  [160, 12.5, 16.4, 25.4, -0.95], [200, 12.5, 16.4, 25.4, -1.45], [240, 12.5, 16.4, 25.4, -1.7], [328, 12.5, 16.4, 25.4, -2.05],
];
// behind turns 1 and 2 the road bends too tightly to measure from it. there these are the two edges on the map: x, z, y.
const behind = [
  [94.2, 306.7, 780.8, 101.7, 303.3, 780.7], [97, 316.7, 781.5, 110, 306.7, 780.6], [101.7, 323.7, 781.4, 113, 314.7, 780.2],
  [109.2, 329.7, 780.9, 117.5, 318.8, 779.6], [118.3, 332.5, 780, 122.5, 320.3, 779], [130, 329.2, 778.6, 131.7, 317.5, 777.8],
  [146.7, 318.7, 776.2, 145, 308, 775.7], [163.7, 308, 773.7, 160, 299.7, 773.6], [176.7, 296.7, 771.7, 171.3, 288.7, 771.8],
  [190, 283.3, 770.2, 182.5, 275.3, 770.3], [202.5, 268.7, 768.7, 194.2, 264.7, 769.2], [213.3, 264.2, 767.9, 204.2, 258.7, 768.5],
  [224.2, 264.2, 767.3, 215.8, 256.3, 767.9], [240, 273.3, 766.6, 236.7, 263.3, 767], [260, 286.7, 766.2, 260, 276.7, 766],
  [280, 297.5, 765.4, 280, 287.8, 765.3], [300, 304.7, 764.9, 300, 298.3, 764.8],
];
// and this is the way back to the road along the straight behind them.
const back = [
  [600, 31.5, 36.4, 38, -1], [671, 22, 27, 28.5, -0.95], [711, 17.8, 22.5, 24, -0.9], [751, 14.7, 20, 21.5, -0.8],
  [791, 13, 18.4, 20, -0.6], [831, 11.3, 16.3, 18, -0.3], [851, 10.8, 15.8, 17, -0.3],
];
function measured(table, s) {
  const i = Math.max(1, table.findIndex(([at]) => at >= s)),
    [a, b] = [table[i - 1], table[i]];
  return a.map((v, k) => v + ((b[k] - v) * (s - a[0])) / (b[0] - a[0]));
}

// a house with a band of windows round each storey.
function storeys({ block, clear }, p, side, along, width, length, count, height, wall) {
  clear({ ...local(p, side, 0, along), h: p.h }, width, length);
  block(p, side, along, 0, width - 0.7, count * height, length - 0.7, 0x2c3c48, 0, 1400);
  // the ground falls by up to 10 m behind the lane, so the lowest band goes far down.
  block(p, side, along, -12, width, 12.8, length, wall, 0, 1400);
  for (let i = 1; i <= count; i++) block(p, side, along, i * height - 0.9, width, 1.5, length, wall, 0, 1400);
  for (let a = -length / 2 + 0.3; a <= length / 2; a += (length - 0.6) / Math.round(length / 5))
    for (const d of [-1, 1]) block(p, side + (d * (width - 0.4)) / 2, along + a, 0, 0.45, count * height, 0.5, wall, 0, 700);
  for (const a of [-1, 1])
    for (let d = -width / 2 + 0.3; d <= width / 2; d += (width - 0.6) / Math.round(width / 5))
      block(p, side + d, along + (a * (length - 0.4)) / 2, 0, 0.5, count * height, 0.45, wall, 0, 700);
}

// everything here lies on the left of the road, so a place counts from the middle of the road to the left.
export function pits(ctx) {
  const { track, block, beam, quad, paint, facade, glass, clear } = ctx;
  // the road seen from its other end: its left side is then the right one of the kit.
  const from = (s, up = measured(lane, s)[4]) => {
    const p = track.at(s);
    return { ...p, h: p.h + Math.PI, y: p.y + up };
  };

  // one cut across the lane: the ground before its right line, the lane between its lines, the ground behind, a skirt.
  const step = 4;
  const cut = (a, b, before, after, deep, colours, rail) => {
    const way = b.clone().sub(a),
      width = way.length(),
      at = (d) => a.clone().addScaledVector(way, d / width),
      end = at(width + after);
    const points = [at(-before), at(-Math.min(before, 2)), at(-0.15), a, b, at(width + 0.15), at(width + Math.min(after, 2)), end];
    for (const p of points) p.y += 0.04;
    return { points: [...points, end.clone().setY(end.y - deep)], colours, rail };
  };
  const beside = (table, s, kind) => {
    const [, a, b, end, up] = measured(table, s),
      p = from(s, 0),
      // the asphalt before the tyres falls away from the road, the rest is level.
      high = (d) => (s < -90 ? (up * d) / ((a + b) / 2) : up);
    return cut(local(p, a, high(a)), local(p, b, high(b)), Math.max(0.2, a - track.at(s).left.wall - 0.4), end - b, s < -94 ? 9 : 1.6, ...kind);
  };
  const plain = [asphalt, asphalt, white, asphalt, white, asphalt, asphalt, concrete],
    painted = [asphalt, green, white, asphalt, white, green, asphalt, concrete],
    boxes = [asphalt, asphalt, white, asphalt, white, apron, apron, concrete];
  const along = (table, first, last, kind) =>
    Array.from({ length: Math.round((last - first) / step) + 1 }, (_, i) => beside(table, first + i * step, kind));
  const cuts = [
    ...along(lane, -176, 36, [painted]),
    ...along(lane, 40, 328, [boxes]),
    ...behind.map(([x, z, y, u, w, v]) => cut(new T.Vector3(x, y, z), new T.Vector3(u, v, w), 2.2, 2.2, 1.6, painted, true)),
    ...along(back, 600, 848, [plain, true]),
  ];
  cuts.slice(1).forEach(({ points, colours, rail }, i) => {
    const last = cuts[i].points;
    colours.forEach((colour, k) => quad(paint(colour), last[k], points[k], points[k + 1], last[k + 1], 0, 0, 1, 1, 900));
    if (rail) {
      const [a, b] = [last[7], points[7]];
      quad(paint(steel), a, b, b.clone().setY(b.y + 0.95), a.clone().setY(a.y + 0.95));
    }
    const p = points[3].clone().lerp(points[4], 0.5),
      way = points[4].clone().sub(points[3]);
    clear({ x: p.x, z: p.z, h: Math.atan2(way.z, way.x) }, way.length() + 5, 14);
  });
  // before the last bend the lane lies on a wall of concrete, 8 m above the tyres of laranjinha.
  for (let s = -260; s < -96; s += step) {
    const [p, q] = [from(s, 0), from(s + step, 0)];
    quad(paint(concrete), local(p, 36.8, -1), local(q, 36.8, -1), local(q, 36.9, -11), local(p, 36.9, -11), 0, 0, 1, 1, 900);
    quad(paint(white), local(p, 36.7, -1), local(q, 36.7, -1), local(q, 36.7, -0.2), local(p, 36.7, -0.2), 0, 0, 1, 1, 900);
  }
  // where the lane lies above the road, the wall between them is as high as the lane and a rail more.
  for (let s = -40; s < 120; s += step) {
    const [p, q] = [from(s), from(s + step)],
      [a, b] = [track.at(s).left.wall + 0.5, track.at(s + step).left.wall + 0.5];
    quad(paint(concrete), local(p, a, -3), local(q, b, -3), local(q, b, 1.1), local(p, a, 1.1));
    quad(paint(white), local(p, a, 1.1), local(q, b, 1.1), local(q, b + 0.35, 1.1), local(p, a + 0.35, 1.1));
  }

  // the stands of the teams at the wall.
  for (let i = 0; i < 11; i++) {
    const s = 56 + i * 25,
      p = from(s),
      d = track.at(s).left.wall + 1.9,
      tint = team[i % team.length];
    block(p, d, 0, 0, 1.9, 0.9, 8.6, 0x373c42);
    block(p, d, 0, 2.6, 2.7, 0.2, 9, ink);
    block(p, d + 1.25, 0, 2.2, 0.2, 0.5, 9, tint);
    for (const end of [-4.2, 0, 4.2]) block(p, d, end, 0.9, 0.2, 1.7, 0.13, steel);
    for (let j = 0; j < 5; j++) block(p, d - 0.4, j * 1.54 - 3.1, 1.2, 0.12, 0.5, 0.95, 0x101b26);
  }

  // the building: garages below, two storeys of glass behind white blades, and a roof that rises towards the road.
  const front = 25.4,
    depth = 23,
    span = 12,
    middle = front + depth / 2;
  for (let i = 0; i < 24; i++) {
    const p = from(42 + (i + 0.5) * span);
    clear({ ...local(p, middle), h: p.h }, depth, span);
    block(p, middle, 0, -4, depth, 8, span + 0.1, 0xc9c9c4, 0, 1200);
    block(p, middle, 0, 4, depth - 1.6, 7.4, span + 0.1, 0x343a40, 0, 1200);
    for (const y of [4, 7.7]) block(p, middle - 0.8, 0, y - 0.25, depth + 1.8, 0.4, span + 0.1, white, 0, 1100);
    for (const y of [4.4, 8.1]) facade(p, front + 0.6, 0, y, span, 3.1, glass, 0, 1, -1);
    // the roof lies higher at the front, where it hangs over the lane.
    block(p, middle - 2.2, 0, 12.4, depth + 7, 0.55, span + 0.1, white, 0.12, 1300);
    block(p, front - 4.6, 0, 13.2, 0.5, 1.1, span + 0.1, white, 0, 1300);
    for (let a = -span / 2 + 1; a < span / 2; a += 2) block(p, front - 0.5, a, 4.2, 0.9, 7.6, 0.16, white, 0, 620);
    beam(local(p, front - 0.6, 4.2, -span / 2), local(p, front - 4.4, 13, -span / 2), 0.26, steel, false, 700);
    const tint = team[Math.floor(i / 2) % team.length];
    for (const a of [-2.9, 2.9]) {
      block(p, front - 0.12, a, 0, 0.3, 3.5, 5, 0x15191d, 0, 700);
      block(p, front - 0.3, a, 3.45, 0.4, 0.42, 5.4, tint, 0, 700);
      block(p, front - 0.35, a + 2.9, 0, 0.6, 3.9, 0.5, white, 0, 700);
      block(p, front - 0.4, a - 1.5, 0, 0.3, 1.5, 1.4, tint, 0, 420);
    }
  }

  // the race control at the line: a high house, a higher one behind it, and a lower one towards the garages.
  const wall = 0xd2d2cd;
  storeys(ctx, from(8.5), 37.5, 0, 19.5, 30, 4, 3.7, wall);
  storeys(ctx, from(8.5), 53.5, 0, 8, 30, 5, 3.5, white);
  storeys(ctx, from(33), 37.5, 0, 19.5, 17, 3, 4.1, wall);
  // this hall is in the picture of 2020 but not in the laser points of 2017, so its height is an estimate.
  storeys(ctx, from(-46), 32, 0, 15, 32, 1, 4, 0xb4b7b8);

  // the footbridge at the end of the straight: a closed box 6.4 m over the road, with stairs on the right.
  const p = track.at(322);
  block(p, -12, 0, 6.5, 62, 0.45, 4.2, concrete, 0, 1300);
  block(p, -12, 0, 10.4, 62, 0.3, 4.6, white, 0, 1300);
  for (const a of [-2, 2]) {
    beam(local(p, -43, 8.2, a), local(p, 19, 8.2, a), 0.14, steel, false, 900);
    for (let x = -43; x < 19; x += 3.1) {
      beam(local(p, x, 6.9, a), local(p, x + 3.1, 10.4, a), 0.12, white, false, 700);
      beam(local(p, x, 6.9, a), local(p, x, 10.4, a), 0.14, white, false, 700);
    }
  }
  for (const side of [-24, 14.5]) block(p, side, 0, -3, 1, 9.6, 3, concrete, 0, 1000);
  beam(local(p, 19, 6.8), local(p, 30, 2), 2.2, concrete, false, 700);

  // beside the stands: the house with the terraces of the guests, below a grey roof.
  const guests = track.at(111);
  storeys(ctx, { ...guests, y: guests.y - 1.5 }, 27.5, 0, 21, 63, 4, 3.75, 0xa9adb0);
  block({ ...guests, y: guests.y - 1.5 }, 27, 0, 15.4, 25, 0.4, 65, 0x8e9396, 0.025, 1400);
}
