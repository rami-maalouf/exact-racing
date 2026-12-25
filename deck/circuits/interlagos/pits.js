import { team } from "../paddock.js";
import { local } from "../kit.js";

const concrete = 0xb9b8b2,
  white = 0xe6e6e1,
  ink = 0x23282d,
  steel = 0x6b7379,
  asphalt = 0x3d3f42,
  apron = 0x8f908c,
  green = 0x1f8f63;

// the pit lane, from the nose of tyres in the last bend to the back straight: the distance from the timing line, how far
// its two edges and the end of the asphalt lie to the left of the middle of the road, and how high it lies over it.
// the places are from the picture of 2020, the heights from the laser points.
const lane = [
  [-176, 25.4, 31.2, 36.5, -1.35], [-149, 23.7, 30, 36.5, -0.9], [-129, 17, 25, 36.5, -0.6], [-119, 14.5, 21.8, 36, -0.5],
  [-109, 12.5, 19, 31, -0.4], [-89, 12.5, 18, 24, -0.3], [-59, 12.5, 18, 21.2, 0], [-39, 12.5, 18, 21.2, 0.45],
  [-19, 12.5, 18, 21.2, 1.1], [1, 12.5, 18, 21.2, 1.7], [20, 12.5, 18, 21.2, 2.35], [36, 12.5, 18, 21.4, 2.55],
  [42, 12.5, 16.4, 25.4, 2.4], [70, 12.5, 16.4, 25.4, 1.5], [90, 12.5, 16.4, 25.4, 0.85], [120, 12.5, 16.4, 25.4, 0],
  [160, 12.5, 16.4, 25.4, -0.95], [200, 12.5, 16.4, 25.4, -1.45], [240, 12.5, 16.4, 25.4, -1.7], [310, 12.5, 16.4, 25.4, -2],
  [331, 12.5, 20, 25.4, -2.05], [345, 14, 27, 30, -2.65], [360, 19, 34, 37, -3.6], [371, 25, 37.5, 40, -3.85],
  [391, 26.5, 36, 39, -2.15], [411, 27.5, 35.6, 39, 0.25], [431, 23.4, 33, 36, 0.95], [451, 18.8, 26.6, 29, 1],
  [471, 16.9, 25.6, 28, 0.4], [481, 22.5, 32.5, 35, -0.4], [491, 32.5, 43, 45.5, -1.3], [511, 35.6, 43.7, 46, -1.65],
  [551, 36, 42.5, 44, -1.25], [591, 32.5, 37.5, 39, -1], [671, 22, 27, 28.5, -0.95], [711, 17.8, 22.5, 24, -0.9],
  [751, 14.7, 20, 21.5, -0.8], [791, 13, 18.4, 20, -0.6], [831, 11.3, 16.3, 18, -0.3], [851, 10.8, 15.8, 17, -0.3],
];
function measured(s) {
  const i = Math.max(1, lane.findIndex(([at]) => at >= s)),
    [a, b] = [lane[i - 1], lane[i]];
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
  const from = (s, up = measured(s)[4]) => {
    const p = track.at(s);
    return { ...p, h: p.h + Math.PI, y: p.y + up };
  };

  // the lane between its walls and lines. the asphalt before the tyres falls away from the road, the rest is level.
  const edges = (s) => {
    const [, a, b, end, up] = measured(s),
      p = from(s, 0),
      wall = track.at(s).left.wall + 0.4,
      high = (d) => (s < -90 ? (up * d) / ((a + b) / 2) : up) + 0.03;
    return [wall, Math.max(wall, a - 2), Math.max(wall, a - 0.15), a, b, b + 0.15, Math.min(end, b + 2), end]
      .map((d) => local(p, d, high(d)))
      .concat(local(p, end + 0.1, s < -94 ? -11 : up - 1.6));
  };
  const step = 4;
  let last = edges(-176);
  for (let s = -176 + step; s <= 848; s += step) {
    const next = edges(s),
      box = s > 40 && s < 332,
      strip = s < 40 || (s > 344 && s < 500) ? green : box ? apron : asphalt;
    const colours = [asphalt, box ? asphalt : strip, white, asphalt, white, strip, box ? apron : asphalt, concrete];
    colours.forEach((colour, i) => quad(paint(colour), last[i], next[i], next[i + 1], last[i + 1], 0, 0, 1, 1, 900));
    last = next;
    if (s % 20 === 0) {
      const [, a, b] = measured(s);
      clear({ ...local(from(s), (a + b) / 2), h: track.at(s).h }, b - a + 6, 24);
    }
  }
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
    back = 48.5,
    span = 12,
    middle = (front + back) / 2,
    depth = back - front;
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
