import { anchor, local } from "../kit.js";
import { approach, pitBoxes, pitRoad } from "../paddock.js";
import { screens, transport } from "../support.js";

const white = 0xe7e8e5,
  pale = 0xc9ccca,
  concrete = 0xaeb0ab,
  iron = 0x3a4147,
  ink = 0x1c2126;
const doors = [0xd7d9d6, 0x243a5c, 0x8f1f28, 0x2b3035, 0xd9822b, 0x1f6a63, 0xb9c0c4, 0x3b2f4a];

// the long white building beside the grid. garages lie below two floors with balconies, and one thin roof covers all.
// the straight falls three metres in a hundred, and the building falls with it.
function building(ctx) {
  const { track, solid, block, quad, glass, label, paint, clear } = ctx;
  const from = -17,
    to = 340,
    span = to - from,
    front = 27.6,
    back = 57;
  const p = anchor(track.at((from + to) / 2));
  const pitch = Math.atan(p.grade),
    bay = span / 50;
  const at = (side, along, y) => local(p, side, y + along * p.grade, along);
  const slab = (side, base, wide, high, color, long = span, along = 0) =>
    solid(at(side, along, base + high / 2), wide, high, long, color, p.h, pitch, 0, 1500);
  // the roof rises to the front, and all that stands on it follows.
  const rise = 0.05,
    middle = (front + back) / 2 - 0.9;
  const top = (side, over = 0) => 19.6 + (middle - side) * rise + over;
  const roof = (side, over, wide, high, color, long = span, along = 0) =>
    solid(at(side, along, top(side, over + high / 2)), wide, high, long, color, p.h, pitch, -rise, 1500);
  const pane = (material, side, low, high, u = 1) => {
    const a = -span / 2,
      b = span / 2;
    quad(material, at(side, b, low), at(side, a, low), at(side, a, high), at(side, b, high), 0, 0, u, 1, 1500);
  };
  clear({ ...local(p, (front + back) / 2), h: p.h }, back - front, span);
  slab((front + back) / 2 + 1.6, -4, back - front - 3.2, 22.4, 0x59626a);
  slab((front + back) / 2 + 0.6, 4.4, back - front, 0.5, concrete);
  slab(front + 0.35, 4.6, 0.6, 2.3, white);
  slab((front + back) / 2, 6.9, back - front + 0.6, 0.45, pale);
  slab((front + back) / 2, 12.5, back - front + 0.6, 0.5, white);
  roof(middle, -0.5, back - front + 3.4, 0.5, white);
  // the ceilings of the balconies lie in the shade, above grey tarmac.
  for (const y of [4.32, 6.82, 12.42]) slab(front + 2.4, y, 5.4, 0.06, 0x596168);
  roof(middle, -0.56, back - front + 3.2, 0.06, 0x7b848b);
  pane(glass, front + 2.9, 7.4, 12.5);
  pane(glass, front + 3.4, 13, 19.7);
  for (const y of [8.35, 14]) slab(front + 0.1, y, 0.07, 0.07, iron);
  // the names on the band above the garages.
  const names = [
    label("SUZUKA", "#e9eae7", "#1b2534", 12),
    label("EXACT  RACING", "#e9eae7", "#ab1b21", 12),
    label("V   E   L   A     SPORT", "#e9eae7", "#192030", 12),
  ];
  for (let i = 0; i < 12; i++) {
    const a = (i + 0.5) * (span / 12) - span / 2;
    quad(names[i % 3], at(front - 0.02, a + 12, 4.75), at(front - 0.02, a - 12, 4.75), at(front - 0.02, a - 12, 6.75), at(front - 0.02, a + 12, 6.75), 0, 0, 1, 1, 900);
  }
  for (let i = 0; i <= 50; i++) {
    const a = i * bay - span / 2,
      y = a * p.grade;
    block(p, front + 0.7, a, y - 1, 1, 5.5, 0.55, white, 0, 900);
    block(p, front + 0.5, a, y + 7.2, 0.26, 12.6, 0.26, white, 0, 900);
    block(p, front + 0.1, a, y + 7.3, 0.07, 1.1, 0.09, iron, 0, 400);
    block(p, front + 0.1, a, y + 12.9, 0.07, 1.1, 0.09, iron, 0, 400);
    if (i === 50) continue;
    const mid = a + bay / 2,
      m = mid * p.grade;
    // a garage is open and dark, or its door is down.
    const open = i % 5 !== 3;
    block(p, front + (open ? 1.5 : 1), mid, m - 0.6, 0.2, 5, bay - 0.7, open ? ink : pale, 0, 900);
    block(p, front + 1.1, mid, m + 3.6, 0.3, 0.75, bay - 0.7, doors[(i >> 2) % doors.length], 0, 900);
    if (open) {
      block(p, front + 1.3, mid - 2.2, m - 0.2, 0.2, 3.3, 0.5, white, 0, 500);
      block(p, front + 1.2, mid + 1.2, m - 0.1, 0.5, 0.9, 1.7, doors[(i >> 2) % doors.length], 0, 500);
      block(p, front + 1.35, mid, m + 3.2, 0.12, 0.09, bay * 0.6, 0xf6f2e2, 0, 500);
    }
  }
  // the round white edge along the rear and at both ends.
  const shell = paint(0xeff0ed),
    dark = paint(0x2a3238);
  const round = Array.from({ length: 7 }, (_, i) => [Math.cos((i / 6) * Math.PI - Math.PI / 2), Math.sin((i / 6) * Math.PI - Math.PI / 2)]);
  for (let i = 0; i < 6; i++) {
    const [a, b] = [round[i], round[i + 1]],
      out = (v) => back + v[0] * 2.4,
      high = (v) => 16.6 + v[1] * 2.9;
    quad(shell, at(out(a), -span / 2, high(a)), at(out(a), span / 2, high(a)), at(out(b), span / 2, high(b)), at(out(b), -span / 2, high(b)), 0, 0, 1, 1, 1500);
    for (const end of [-1, 1]) {
      const nose = (v, side) => at(side, end * (span / 2 + v[0] * 8 * (1 - ((side - front) / (back - front)) * 0.35)), 11.2 + v[1] * 8.2);
      const slit = i === 3;
      quad(slit ? dark : shell, nose(a, front - 2.4), nose(a, back), nose(b, back), nose(b, front - 2.4), 0, 0, 1, 1, 1500);
    }
  }
  for (const end of [-1, 1]) block(p, (front + back) / 2 + 0.5, end * (span / 2 + 0.2), (end * span * p.grade) / 2 - 4, back - front - 2, 8, 0.5, pale, 0, 1200);
  // machines on the roof, and three small houses that carry the tall black boxes of the screens.
  for (const s of [13, 120, 210, 300]) roof(41, 0, 26, 0.6, 0x59626a, 6, s - (from + to) / 2);
  return [72, 165, 255].map((s) => {
    const along = s - (from + to) / 2;
    slab(39, 19.2, 3.4, 2.9, pale, 12, along);
    slab(39, 22.1, 3.4, 10.4, ink, 12.4, along);
    const { x, y, z } = at(37.62, along, 21.3);
    return [x, z, p.h + Math.PI / 2, y, 0.76];
  });
}

// the tower of numbers at the exit of the pits: black lattice, rows of amber lamps and a black head with a white panel.
function tower(ctx) {
  const { track, block, beam, label, sign } = ctx;
  const p = anchor(track.at(373), 11, -0.2);
  const w = 1.25;
  for (let i = 0; i < 9; i++)
    for (const [a, b] of [[[-w, -w], [w, -w]], [[w, -w], [w, w]], [[w, w], [-w, w]], [[-w, w], [-w, -w]]]) {
      const y = i * 1.35;
      beam(local(p, a[0], y, a[1]), local(p, b[0], y + 1.35, b[1]), 0.09, ink, false, 700);
      beam(local(p, a[0], y, a[1]), local(p, b[0], y, b[1]), 0.09, ink, false, 700);
    }
  for (const x of [-w, w]) for (const z of [-w, w]) block(p, x, z, 0, 0.2, 30, 0.2, ink, 0, 1400);
  block(p, 0, 0, 12.2, 2.9, 17.2, 2.9, 0x14181c, 0, 1400);
  for (let i = 0; i < 12; i++)
    for (const face of [-1, 1]) {
      block(p, -0.75, face * 1.5, 12.9 + i * 1.36, 0.6, 0.86, 0.06, 0xffb02e, 0, 700);
      block(p, 0.45, face * 1.5, 13 + i * 1.36, 1.1, 0.62, 0.06, i % 3 ? 0xe79a22 : 0xffc65a, 0, 700);
    }
  block(p, 0, 0, 27.6, 3.9, 6, 3.9, 0x14181c, 0, 1400);
  for (const h of [0, 1, 2, 3]) sign({ ...p, h: p.h + (h * Math.PI) / 2 }, 0, -1.98, 30.1, 3.3, 3, label("SUZUKA", "#f0f1ee", "#ab1b21", 1.1));
  for (const face of [-1, 1]) block(p, 0, face * 1.98, 28.5, 2.9, 0.7, 0.06, 0xe79a22, 0, 700);
}

export function pits(ctx, ground) {
  const { track, block } = ctx;
  approach(ctx, -150, -60, true);
  pitRoad(ctx, -60, 344, 27.6);
  pitBoxes(ctx, 4, 300);
  const houses = building(ctx);
  tower(ctx);
  // the cabin of the starter hangs at the right leg of the gantry.
  const start = track.at(322);
  block(start, 11.4, 0.2, 5.2, 3.2, 3.5, 2.9, ink, 0, 900);
  block(start, 11.4, 0.2, 6.6, 3.3, 1.35, 3, 0x6d8791, 0, 900);
  // the lorries of the teams stand behind the building.
  for (const [s, count] of [[50, 9], [120, 13], [190, 9], [262, 12], [315, 7]]) {
    const q = local(track.at(s), 67);
    transport(ctx, ground, q.x, q.z, track.at(s).h + Math.PI / 2, count);
  }
  // the screens on the roof look at the stands.
  return screens(ctx, ground, houses);
}
