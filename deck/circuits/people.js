import { sun } from "../light.js";
import { local } from "./kit.js";

// who watches at spa and at the ring. a stand or a slope knows its places, and here somebody takes them.
// each row is a person for deck/crowd.js.
export function audience({ random, track, built }, set) {
  const rows = [];
  const pick = (kinds) => kinds[Math.floor(random() * kinds.length)];
  const loose = (size) => (random() - 0.5) * 2 * size;

  // a place in a stand. p looks along its rows, and the people look to its right.
  function seat(p, side, along, foot, bright = 1, sky = 1) {
    const { x, z } = local(p, side, 0, along);
    // at every moment some of them stand, and a few have a flag.
    const kinds = random() < 0.03 ? set.fans : random() < 0.12 ? set.stand : set.sit;
    rows.push([x, foot, z, p.h + Math.PI / 2 + loose(0.3), pick(kinds), bright, sky, 0]);
  }

  // the sun below a roof between `back` and `front`, for a seat this far under it.
  function under(p, side, along, high, front, back, half) {
    const t = high / sun.y,
      reach = side + t * (sun.x * Math.cos(p.h) + sun.z * Math.sin(p.h)),
      run = along + t * (sun.x * Math.sin(p.h) - sun.z * Math.cos(p.h));
    return reach < back || reach > front || Math.abs(run) > half ? 1 : 0;
  }

  // friends on the grass. they come in groups, with ways between them, and fewer come to the ends and to the top.
  function slope([from, to, side, inner, outer], ground, wood) {
    const places = [];
    for (let s = from; s < to; s += 2.4)
      for (let k = inner; k < outer; k += 2.2) {
        const full =
          Math.min(1, (s - from) / 30, (to - s) / 30) * (1.1 - (0.7 * (k - inner)) / (outer - inner));
        const patch = 0.6 + 0.4 * Math.sin(s * 0.13 + 2 * Math.sin(k * 0.31 + from));
        if ((s - from) % 29 < 2.6 || random() > full * patch) continue;
        const count = 1 + Math.floor(5 * random() ** 1.6),
          sits = random() < 0.45;
        for (let i = 0; i < count; i++) {
          const p = track.at(s + (i - (count - 1) / 2) * 0.68 + loose(0.15));
          const wall = side < 0 ? p.left.wall : p.right.wall;
          const { x, z } = local(p, side * (wall + k + (i % 3 === 2 ? 0.8 : 0) + loose(0.3)));
          const foot = ground(x, z);
          if (built(x, z) || wood(x, z) || foot < p.y + 0.4) continue;
          const facing = p.h - (side * Math.PI) / 2 + loose(random() < 0.2 ? 1.4 : 0.35);
          rows.push([
            x,
            foot,
            z,
            facing,
            pick(random() < 0.05 ? set.fans : sits ? set.sit : set.stand),
            -1,
            1,
            0,
          ]);
          places.push({ x, y: foot, z });
        }
      }
    return places;
  }
  return { rows, seat, under, slope };
}
