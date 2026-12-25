import { team } from "../paddock.js";
import { local } from "../kit.js";

const concrete = 0xb9b8b2,
  white = 0xe6e6e1,
  ink = 0x23282d,
  steel = 0x6b7379,
  asphalt = 0x3d3f42;

// the pit lane is flatter than the road. how high it lies over the middle of the road, from the laser points.
const levels = [
  [-319, -1.3], [-239, -1.4], [-179, -0.9], [-109, -0.45], [-59, 0], [-19, 1.1], [20, 2.4], [60, 1.9], [110, 0.3],
  [180, -1.15], [230, -1.6], [290, -1.9], [330, -2.2], [345, -2.5], [372, -2.9],
];
function level(s) {
  const i = Math.max(1, levels.findIndex(([at]) => at >= s)),
    [a, low] = levels[i - 1],
    [b, high] = levels[i];
  return low + ((high - low) * (s - a)) / (b - a);
}

// everything here lies on the left of the road, so a place counts from the wall to the left.
export function pits(ctx) {
  const { track, block, beam, quad, paint, facade, glass, clear } = ctx;
  // the road seen from its other end: its left side is then the right one of the kit.
  const from = (s) => {
    const p = track.at(s);
    return { ...p, h: p.h + Math.PI, y: p.y + level(s) };
  };

  // the lane between its walls, the line, the place where the cars stop, and the edge of the land below.
  const bands = [
    [0.4, ink], [1.6, asphalt], [6.4, white], [6.55, 0x55575a], [10.6, white], [10.75, 0x8f908c], [15.2, concrete],
  ];
  const lane = (s) => {
    const p = from(s),
      wall = track.at(s).left.wall,
      // before the grid the lane comes in from the road, and there it is only a road.
      open = Math.min(1, Math.max(0, (s + 319) / 70));
    return bands.map(([d]) => local(p, wall + d * open)).concat(local(p, wall + 15.4 * open + 0.2, -5));
  };
  let last = lane(-318);
  for (let s = -314; s <= 370; s += 4) {
    const next = lane(s);
    for (let i = 0; i + 1 < next.length; i++) quad(paint(bands[i][1]), last[i], next[i], next[i + 1], last[i + 1]);
    last = next;
    if (s % 20 === 2) clear({ ...local(from(s), 18), h: track.at(s).h }, 26, 24);
  }
  // where the lane lies above the road, the wall between them is as high as the lane and a rail more.
  for (let s = -40; s < 120; s += 4) {
    const [p, q] = [from(s), from(s + 4)],
      [a, b] = [track.at(s).left.wall + 0.5, track.at(s + 4).left.wall + 0.5];
    quad(paint(concrete), local(p, a, -3), local(q, b, -3), local(q, b, 1.1), local(p, a, 1.1));
    quad(paint(white), local(p, a, 1.1), local(q, b, 1.1), local(q, b + 0.35, 1.1), local(p, a + 0.35, 1.1));
  }

  // the stands of the teams at the wall.
  for (let i = 0; i < 11; i++) {
    const s = 92 + i * 21,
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
    back = 47.5,
    span = 20;
  for (let i = 0; i < 12; i++) {
    const s = 95 + (i + 0.5) * span,
      p = from(s),
      middle = (front + back) / 2,
      depth = back - front;
    clear({ ...local(p, middle), h: p.h }, depth, span);
    block(p, middle, 0, -4, depth, 8, span + 0.1, 0xc9c9c4, 0, 1200);
    block(p, middle, 0, 4, depth - 1.6, 7.4, span + 0.1, 0x343a40, 0, 1200);
    for (const y of [4, 7.7]) block(p, middle - 0.8, 0, y - 0.25, depth + 1.8, 0.4, span + 0.1, white, 0, 1100);
    for (const y of [4.4, 8.1]) facade(p, front + 0.6, 0, y, span, 3.1, glass, 0, 1, -1);
    // the roof lies higher at the front, where it hangs over the lane.
    block(p, middle - 2.2, 0, 12.4, depth + 7, 0.55, span + 0.1, white, 0.12, 1300);
    block(p, front - 4.6, 0, 13.2, 0.5, 1.1, span + 0.1, white, 0, 1300);
    for (let a = -span / 2 + 1; a < span / 2; a += 2) block(p, front - 0.5, a, 4.2, 0.9, 7.6, 0.16, white, 0, 620);
    for (const a of [-span / 2, 0]) beam(local(p, front - 0.6, 4.2, a), local(p, front - 4.4, 13, a), 0.26, steel, false, 700);
    for (let n = 0; n < 3; n++) {
      const a = (n - 1) * 6.6,
        tint = team[(i + Math.floor(n / 2)) % team.length];
      block(p, front - 0.12, a, 0, 0.3, 3.5, 5.7, 0x15191d, 0, 700);
      block(p, front - 0.3, a, 3.45, 0.4, 0.42, 6.2, tint, 0, 700);
      block(p, front - 0.35, a + 3.3, 0, 0.6, 3.9, 0.5, white, 0, 700);
      block(p, front - 0.4, a - 1.5, 0, 0.3, 1.5, 1.4, tint, 0, 420);
    }
  }

  // the race control stands at the line, and a low hall beside it.
  const line = from(4),
    hall = from(62);
  clear({ ...local(line, 38), h: line.h }, 23, 52);
  block(line, 38, 0, -4, 21.5, 17, 50, 0xd2d2cd, 0, 1300);
  block(line, 37, 0, 13, 25, 0.5, 52, white, 0, 1300);
  for (const y of [4.6, 8.6]) facade(line, 27.2, 0, y, 48, 3, glass, 0, 1, -1);
  for (let a = -24; a <= 24; a += 4) block(line, 27, a, 0, 0.5, 13, 0.4, white, 0, 700);
  clear({ ...local(hall, 38), h: hall.h }, 20, 58);
  block(hall, 38, 0, -4, 19, 8.1, 58, 0xc4c4bf, 0, 1000);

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
}
