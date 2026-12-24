import { local, anchor } from "./kit.js";

export function banks(ctx, crowd, ground, trees) {
  const { spa, track, random } = ctx;
  const { hoist } = ctx.flags,
    home = spa ? "belgium" : "austria";
  // the spectator bank inside eau rouge has a short concrete terrace between
  // the service road and the catch fence, immediately below the steeper slope.
  if (spa) {
    for (let s = 967; s < 1039; s += 6) {
      const p = track.at(s);
      const base = anchor(p, -p.left.wall - 2.35);
      const before = track.at(s - 3),
        after = track.at(s + 3);
      const a = anchor(before, -before.left.wall - 2.35),
        b = anchor(after, -after.left.wall - 2.35);
      base.h = Math.atan2(b.x - a.x, a.z - b.z);
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      ctx.clear(base, 8, length);
      for (let j = 0; j < 6; j++) {
        const rise = 0.54 + 0.22 * j;
        ctx.block(base, -j * 0.9, 0, -2.8, 1.06, rise + 2.8, length + 0.19, 0x747475);
        for (let d = 0.31; d < length; d += 0.65) {
          if (random() < 0.13) continue;
          crowd.seat(base, -j * 0.9, d - length / 2, base.y + rise, 1.52 + 0.3 * random());
        }
      }
      if (s % 24 === 7) hoist({ ...local(base, -3.8, 1.4), h: base.h }, 4.35, 1.11, s === 991 ? "holland" : home);
    }
    crowd.finish(520);
  }
  // vary spacing along the slopes and leave service roads and forest clear.
  const slopes = spa
    ? [
        [1104, 1198, -1, 18, 45],
        [2980, 3072, -1, 21, 33],
        [3714, 3870, 1, 15, 36],
      ]
    : [
        [1016, 1130, -1, 22, 38],
        [1540, 1760, -1, 18, 35],
        [1892, 2190, -1, 19, 44],
      ];
  for (const [from, to, side, inner, outer] of slopes) {
    let count = 0,
      last = from;
    for (let s = from; s < to; s += 0.82) {
      const p = track.at(s);
      const wall = side < 0 ? p.left.wall : p.right.wall;
      const aisle = (s - from) % 29;
      if (aisle < 2.5) continue;
      for (let k = inner; k < outer; k += 1.29) {
        if (random() < 0.34) continue;
        const d = side * (wall + k + 0.75 * random());
        const q = local(p, d, 0, random() * 0.66);
        if (ctx.built(q.x, q.z) || trees(q.x, q.z) > 5) continue;
        q.y = ground(q.x, q.z);
        if (q.y < p.y + 0.4) continue;
        q.h = p.h + (random() - 0.5) * 0.45;
        crowd.seat(q, 0, 0, q.y - 0.05, 1.48 + 0.32 * random());
        count++;
        if (s - last > 24 && k < inner + 10) {
          hoist(q, 3.7 + random(), 1.35, random() < 0.36 ? "holland" : home);
          last = s;
        }
      }
    }
    if (count) crowd.finish(550);
  }
  if (!spa) {
    for (let i = 0; i < 7; i++) {
      const p = track.at(-12 + 43.4 * i);
      const roof = anchor(p, 22.12, (p.right.wall - 22.12) * p.bank + (i < 3 ? 10.85 : 12.87));
      hoist(roof, 5.3, 1.5, home, true);
    }
  }
}
