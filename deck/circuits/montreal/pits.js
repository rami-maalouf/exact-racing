import { local } from "../kit.js";
import { pitBoxes, team } from "../paddock.js";

const white = 0xe2e4e2,
  wood = 0xa67c50,
  pane = 0x31424b,
  ink = 0x1f252b,
  steel = 0x66767a,
  asphalt = 0x4f5154,
  concrete = 0xa7a49d;

// the lane is read from the open picture of 2018: metres from the middle of the road to the left, and the colour up to there.
const bands = [[9.5, 0x8b8983], [12.75, asphalt], [13.2, 0x2b2d30], [15.85, asphalt], [16, 0xdedcd4], [18.95, asphalt], [19.1, 0xdedcd4], [23.4, 0x98907f]];

function lane({ track, quad, paint, clear }) {
  const from = 4058 - track.length,
    to = 62,
    step = 4;
  for (let s = from; s < to; s += step) {
    const ends = [s, s + step].map((s) => {
      const p = track.at(s),
        foot = p.left.wall + 0.34;
      return (d) => local(p, -d, -p.bank * foot - 0.07);
    });
    const [p, q] = ends;
    let d = track.at(s).left.wall + 0.34;
    for (const [end, colour] of bands) {
      // behind the last garage the whole width is asphalt.
      quad(paint(s > 19 && end > 19.1 ? asphalt : colour), p(d), p(end), q(end), q(d), 0, 0, 1, 1, 900);
      d = end;
    }
    if (s % 20 < step) clear({ ...track.at(s), ...p(16) }, 16, 24);
  }
}

// the long house: garages below, two storeys of glass behind wooden posts and one flat white roof.
function house({ track, block, solid, clear, facade, glass, stone, random }) {
  const bay = 6.1;
  for (let i = 0, s = 4066; s < 4378; i++, s += bay) {
    const p = track.at(s),
      tint = team[Math.floor(i / 5) % team.length],
      open = i % 5 > 0;
    if (i % 4 === 0) clear({ ...p, x: p.x - 34 * Math.cos(p.h), z: p.z - 34 * Math.sin(p.h) }, 28, 26);
    block(p, -34.5, 0, -1, 23, 5.6, bay + 0.05, concrete, 0, 900);
    block(p, -22.95, 0, 0, 0.12, 3.5, 5.1, open ? ink : tint, 0, 700);
    block(p, -22.9, 0, 3.62, 0.24, 0.72, bay - 0.5, tint, 0, 700);
    block(p, -34, 0, 4.6, 26, 0.5, bay + 0.05, white, 0, 900);
    block(p, -35, 0, 5.1, 22, 3.7, bay + 0.05, pane, 0, 900);
    block(p, -34.4, 0, 8.8, 24.6, 0.45, bay + 0.05, white, 0, 900);
    block(p, -36.5, 0, 9.25, 18, 3.9, bay + 0.05, pane, 0, 900);
    block(p, -34, 0, 13.15, 27, 0.75, bay + 0.05, white, 0, 1300);
    facade(p, -23.94, 0, 5.1, bay + 0.05, 3.7, glass);
    facade(p, -27.44, 0, 9.25, bay + 0.05, 3.9, glass);
    for (const a of [-bay / 2, 0]) block(p, -23.2, a, 5.1, 0.24, 8.05, 0.24, wood, 0, 700);
    block(p, -21.2, 0, 6.1, 0.06, 0.07, bay, steel, 0, 420);
    block(p, -22.3, 0, 10.2, 0.06, 0.07, bay, steel, 0, 420);
    if (!open) continue;
    // a lamp, the carts of the team and its people in the door.
    block(p, -22.86, 0, 3.2, 0.06, 0.1, 4.2, 0xf4efdf, 0, 420);
    block(p, -22.2, 1.9, -0.1, 0.9, 1.25, 1.1, i % 2 ? tint : 0x2a2f34, 0, 380);
    for (const a of [-1.7, -0.6 + random() * 0.8]) {
      const side = -22.3 + random() * 1.1;
      block(p, side, a, -0.05, 0.3, 0.86, 0.36, ink, 0, 340);
      block(p, side, a, 0.8, 0.36, 0.66, 0.46, tint, 0, 340);
      solid(local(p, side, 1.6, a), 0.25, 0.31, 0.25, 0xc3957d, 0, 0, 0, 340, stone);
    }
  }
}

export function pits(ctx) {
  lane(ctx);
  house(ctx);
  pitBoxes(ctx, 4086, 4330);
}
