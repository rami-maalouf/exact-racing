import { anchor, local } from "./kit.js";

const steel = 0x64707a,
  ink = 0x20262b,
  concrete = 0xbabbb8,
  white = 0xe8e7e0,
  scarlet = 0xba1e2b;
export const team = [
  0x1d334d, 0x95170e, 0x435163, 0xd36d19, 0xc7c9cc, 0x243031, 0x233465, 0x166460, 0x3b3842, 0x8a2637,
];

export function pitRoad(ctx, from, to, back) {
  const { track, quad, paint, clear } = ctx;
  const colours = [ink, 0x45474c, white, scarlet, 0x67696b, white, 0x67696b];
  for (let s = from; s < to; s += 2) {
    const p = track.at(s),
      q = track.at(s + 2);
    const a = p.right.wall + 0.34,
      b = q.right.wall + 0.34;
    const band = (d) => [d, d + 1.2, d + 5.92, d + 6.1, d + 7.46, d + 7.62, d + 7.79, Math.max(d + 8, back)];
    const start = band(a),
      end = band(b);
    const pavement = (r, x, d) => local(r, x, r.bank * d - 0.07);
    for (let i = 0; i < colours.length; i++) {
      quad(
        paint(colours[i]),
        pavement(p, start[i], a),
        pavement(q, end[i], b),
        pavement(q, end[i + 1], b),
        pavement(p, start[i + 1], a),
      );
    }
    const outside = pavement(p, start.at(-1), a),
      corner = pavement(q, end.at(-1), b);
    const below = (v) => {
      const point = v.clone();
      point.y -= 4;
      return point;
    };
    quad(paint(steel), outside, corner, below(corner), below(outside));
    if ((s - from) % 18 === 0) clear(anchor(p, (back + a) * 0.5), back - a, 20);
  }
}

// the pit lanes are closed in sprint sessions. keep the entry and exit
// tapers on the service side of the barrier, even around the hairpins.
export function approach(ctx, from, to, entry = false) {
  const { track, quad, paint, clear } = ctx;
  function section(s) {
    const p = track.at(s);
    const d = p.right.wall + 0.34;
    const t = (s - from) / (to - from);
    const width = 6.1 * Math.min(1, (entry ? t : 1 - t) * 3);
    const pos = (x) => local(p, d + x, p.bank * d - 0.07);
    const outer = pos(width);
    if ((s - from) % 14 === 0) clear(anchor(p, d + width / 2), width, 16);
    return [
      pos(0),
      pos(width * 0.12),
      pos(width * 0.15),
      pos(width * 0.94),
      pos(width * 0.97),
      outer,
      local(p, d + width, p.bank * d - 4),
    ];
  }
  const materials = [ink, white, 0x4d5055, white, ink, steel].map(paint);
  let previous = section(from);
  for (let s = from + 2; s <= to; s += 2) {
    const next = section(s);
    for (let j = 0; j < materials.length; j++)
      quad(materials[j], previous[j], next[j], next[j + 1], previous[j + 1]);
    previous = next;
  }
}

// several small garages form one glazed, cantilevered paddock module.
function garages(ctx, s, span, d, index, old = false) {
  const { track, spa, glass, facade, block, beam, solid, clear, random } = ctx;
  const origin = track.at(s),
    p = anchor(origin, 0, origin.bank * origin.right.wall);
  const depth = old ? 10 : spa ? 23 : 25;
  const bays = old ? 3 : 6;
  const bay = span / bays,
    half = span * 0.5,
    centre = d + depth * 0.5;
  const floor = old ? 3.4 : 4.1;
  const high = old ? 7 : spa ? 12.1 : 10.4;
  const c = { ...local(p, centre), h: p.h };
  clear(c, depth + 3, span + 1);
  block(p, centre, 0, -4, depth, floor + 4, span, old ? steel : 0x676f74, 0, 950);
  block(p, centre, 0, floor - 0.24, depth + 2, 0.67, span + 0.08, concrete);
  block(p, centre, 0, floor + 0.36, depth - 0.1, high - floor - 0.54, span - 0.1, ink, 0, 960);
  for (let n = 0; n < bays; n++) {
    const a = (n + 0.5) * bay - half;
    const finish = team[(index + Math.floor(n / 3)) % team.length];
    block(p, d - 0.08, a, -0.37, 0.32, floor + 0.1, bay - 0.57, 0x1a1f23);
    block(p, d - 0.37, a, floor - 0.53, 0.36, 0.47, bay - 0.43, finish);
    block(p, d - 0.31, a - bay * 0.5, -0.74, 0.76, floor + 1, 0.46, concrete);
    block(p, d - 0.57, a, 0.45, 0.11, 0.35, bay - 0.78, 0x37393b);
    if ((n + index) % 4 === 2) {
      block(p, d - 0.48, a, 0, 0.21, floor - 0.56, bay - 0.58, spa ? ironDoor(index) : scarlet);
      for (let j = 1; j < 6; j++) block(p, d - 0.63, a, j * 0.55, 0.12, 0.056, bay - 0.6, 0x747a7c);
    } else {
      block(p, d - 0.51, a + 0.83, 1, 0.45, 0.62, 1.74, finish);
      block(p, d - 0.56, a - 2, 0.15, 0.14, 2.95, 0.67, white);
      block(p, d - 0.71, a, 3.12, 0.07, 0.085, bay * 0.45, 0xf2eddb);
      for (let j = 0; j < 3; j++) {
        const x = d - 1 - random() * 2.1;
        block(p, x, a - 2 + j * 0.64, 0.09, 0.48, 1.2, 0.45, j === 1 ? 0x262c33 : finish);
        solid(local(p, x, 1.41, a - 2 + j * 0.64), 0.27, 0.31, 0.28, 0xc3957d, 0, 0, 0, 340, ctx.stone);
      }
    }
    for (let j = 0; j < 3; j++) {
      const along = a + bay * (j / 3 - 0.5);
      beam(local(p, d - 0.91, floor + 0.22, along), local(p, d - 1.45, high, along), 0.104, silver(index));
    }
    if (!old) {
      for (const u of [0, 0.76]) block(p, d - 2.5, a, floor + 0.73 + u, 0.066, 0.072, bay, steel);
      block(p, d - 2.5, a - bay * 0.5, floor + 0.17, 0.11, 1.41, 0.11, white);
    }
  }
  facade(p, d - 0.81, 0, floor + 0.51, span - 0.16, high - floor - 0.52, glass, -0.52);
  block(p, d - 1.32, 0, floor + 0.36, 2.83, 0.26, span + 0.08, concrete);
  block(p, d - 1.44, 0, high - 0.36, 2.21, 0.56, span, old ? ink : concrete);
  if (old) {
    block(p, centre - 1, 0, high + 0.18, depth + 3, 0.26, span + 0.22, 0xa9afb2, -0.08);
    return;
  }
  if (spa) {
    block(p, d - 1.72, 0, 8.02, 1.45, 0.86, span, 0xa7adaf);
    block(p, d - 2.39, 0, 8.16, 0.23, 0.42, span, 0x333b42);
  } else {
    block(p, d - 1.29, 0, 6.63, 0.31, 0.21, span, scarlet);
    block(p, d - 1.42, 0, 8.76, 0.38, 1.35, span, concrete);
    block(p, d - 1.67, 0, 9.89, 0.12, 0.23, span, white);
  }
  if (spa || index > 2) {
    // folded roof panels with a recessed clerestory between each pair.
    for (const j of [-1, 1]) {
      const w = depth * 0.5 + 1.74;
      block(
        p,
        centre + j * (w / 2 - 0.16),
        0,
        high + 1.03,
        w + 0.09,
        0.49,
        span - 0.86,
        white,
        j * -0.131,
        1150,
      );
      block(p, centre + j * (w - 0.16), 0, high - 0.09, 0.26, 0.69, span - 1, white, 0, 1030);
      for (let a = -half + 1; a < half; a += 4.5)
        block(p, centre + j * (w / 2 - 0.16), a, high + 1.52, w, 0.073, 0.081, 0xbfc2c2, -j * 0.131);
    }
    block(p, centre, 0, high - 0.11, depth, 1.2, span - 0.42, concrete);
    block(p, d - 1.64, -half, high - 1.06, 0.86, 1.76, 0.77, ironDoor(index));
  } else {
    block(p, centre, 0, high + 0.15, depth + 4, 0.39, span + 0.1, white, 0, 1000);
    for (const f of [-1, 1]) block(p, centre - 2, f * 9, high + 0.54, 6, 1.96, 8, 0x989d9c);
  }
}

const silver = (i) => (i % 2 ? 0xa2aaae : 0x7c858a);
const ironDoor = (i) => (i % 2 ? 0x555d62 : 0x848e94);

// a pit wall can stand on a level of its own, and to the left of the road. there it is turned round to face the race.
export function pitBoxes(ctx, from, to, level) {
  const { track, block, random } = ctx;
  for (let i = 0, s = from; s <= to; i++, s += 22.5) {
    const p = track.at(s),
      box = anchor(p, track.pits < 0 ? -p.left.wall - 1.67 : p.right.wall + 1.67);
    if (level) box.y = level;
    if (track.pits < 0) box.h += Math.PI;
    const tint = team[i % team.length];
    block(box, 0, 0, -0.46, 2, 1.35, 8.87, 0x373c42);
    block(box, 0, 0, 2.51, 2.76, 0.22, 9.03, ink);
    block(box, -1.25, 0, 2.1, 0.25, 0.54, 9.1, tint);
    block(box, -1.39, 0, 2.52, 0.055, 0.065, 8.33, white);
    for (const end of [-4.33, 0, 4.33]) block(box, 0, end, 0.4, 0.26, 2.15, 0.13, silver(i));
    for (let j = 0; j < 5; j++) {
      const a = j * 1.54 - 3.1;
      block(box, -0.51, a, 1.17, 0.13, 0.54, 0.95, 0x101b26);
      block(box, -0.61, a, 1.22, 0.05, 0.41, 0.76, j % 2 ? 0x426072 : 0x566269);
      block(box, 0.12, a, 0.78, 0.53, 0.63, 0.52, j % 3 ? tint : ink);
      block(box, 0.09, a, 1.41, 0.24, 0.25 + random() * 0.08, 0.24, 0xae8067);
    }
  }
}

function control(ctx) {
  const { track, block, sign, facade, glass } = ctx;
  if (ctx.spa) {
    const p = anchor(track.at(283), 0, -0.36);
    block(p, 44, 0, -0.73, 7.8, 15.8, 7.48, scarlet, 0, 1110);
    block(p, 40.26, 0, 14.45, 2.4, 0.44, 7.56, ink);
    block(p, 43, 0, 15.12, 6, 0.16, 5, white);
    for (let i = 1; i < 5; i++) block(p, 39.23, 0, 3 * i, 0.12, 0.135, 7.38, white);
    const t = anchor(track.at(12), 0, 0.17);
    block(t, 33, -4, -2, 20, 12.8, 35, steel);
    facade(t, 22.81, -4, 5, 34.93, 4.9, glass, -1.22);
    block(t, 31.5, -4, 10.8, 22.1, 0.59, 36.4, white);
    for (let a = -20; a < 15; a += 3.5)
      ctx.beam(local(t, 22.66, 5, a), local(t, 21.47, 10.4, a), 0.12, white);
  } else {
    const p = anchor(track.at(315), 20, -0.29);
    block(p, 0, 0, -1, 3.26, 28.13, 3.26, 0x35404d, 0, 1220);
    for (let i = 0; i < 9; i++) {
      block(p, 0, 0, 1 + i * 2.7, 3.36, 0.17, 3.36, steel);
      block(p, 0, -1.7, 12.15 + 1.36 * i, 2.54, 0.86, 0.08, i % 2 ? ink : 0x121922);
      block(p, -0.73, -1.76, 12.33 + 1.36 * i, 0.64, 0.51, 0.06, team[i]);
      block(p, 0.42, -1.76, 12.47 + 1.36 * i, 1.12, 0.23, 0.05, white);
    }
    block(p, 0, 0, 24.38, 3.46, 3.4, 3.46, 0xa0adb0, 0, 1080);
    sign(p, 0, -1.76, 25.1, 3.32, 1.9, ctx.label("AT", "#142540", "#fff", 1.8));
    block(p, 0, 0, 27.74, 0.14, 3.76, 0.14, ink);
  }
}

export function paddock(ctx) {
  const { spa } = ctx;
  const entry = spa ? -92 : -176,
    exit = spa ? 310 : 352;
  approach(ctx, spa ? -194 : -422, entry, true);
  pitRoad(ctx, entry, exit, spa ? 32 : 26);
  approach(ctx, exit, spa ? 362 : 430);
  const n = spa ? 6 : 7;
  for (let i = 0; i < n; i++)
    garages(ctx, spa ? 55 + i * 41 : -12 + i * 43.4, spa ? 41 : 43.4, spa ? 26.9 : 21.35, i);
  pitBoxes(ctx, -10, 251);
  control(ctx);
  if (spa) {
    approach(ctx, 436, 644, true);
    pitRoad(ctx, 644, 1000, 25);
    approach(ctx, 1000, 1240);
    for (let i = 0; i < 15; i++) garages(ctx, 676 + i * 22, 21.92, 18.08, i, true);
    pitBoxes(ctx, 665, 932);
  }
}
