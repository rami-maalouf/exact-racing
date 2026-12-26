import { local } from "../kit.js";
import { pitBoxes, team } from "../paddock.js";

const white = 0xe2e4e2,
  wood = 0xa67c50,
  pane = 0x31424b,
  ink = 0x1f252b,
  steel = 0x66767a,
  asphalt = 0x4f5154,
  concrete = 0xa7a49d,
  plinth = 0xd2d3cf,
  frame = 0xc9cecd;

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
// the survey of 2023 has its plan and its height: the roof goes from 4,060 to 4,370 m, and behind that the house is lower.
const bay = 6.1,
  first = 4066,
  bays = 50;
function house({ track, block, clear, facade, glass, random }, people) {
  for (let i = 0, s = first; i < bays; i++, s += bay) {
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
    // guests stand at the rails of both floors.
    const guest = (side, along, up) => people.wait({ ...local(p, side, 0, along), h: p.h }, p.y + up);
    for (const [side, floor, share] of [[-21.2, 5.1, 0.45], [-22.3, 9.25, 0.3]]) {
      for (const y of [0.55, 1.02]) block(p, side, 0, floor + y, 0.06, 0.07, bay, steel, 0, 420);
      for (let a = -bay / 2; a < bay / 2 - 0.1; a += bay / 3) {
        block(p, side, a, floor, 0.06, 1.05, 0.06, steel, 0, 420);
        if (random() < share) guest(side - 0.45 - random() * 0.5, a + random() * 1.2, floor);
      }
    }
    if (!open) continue;
    // a lamp, the carts of the team and its people in the door.
    block(p, -22.86, 0, 3.2, 0.06, 0.1, 4.2, 0xf4efdf, 0, 420);
    block(p, -22.2, 1.9, -0.1, 0.9, 1.25, 1.1, i % 2 ? tint : 0x2a2f34, 0, 380);
    for (const a of [-1.7, -0.6 + random() * 0.8]) guest(-22.3 + random() * 1.1, a, -0.05);
  }
}

// a wall across the end of a storey: panes between wooden posts. it looks along the road, forwards or backwards.
function gable({ block, quad, glass }, p, along, [near, far], foot, tall, posts) {
  const at = (side, y) => local(p, side, y, along),
    wide = far - near,
    face = Math.sign(along);
  quad(glass, at(near, foot), at(far, foot), at(far, foot + tall), at(near, foot + tall), 0, 0, 1, 1, 900);
  const count = Math.round(Math.abs(wide) / 2.2);
  for (let i = 0; i <= count; i++) block(p, near + (wide * i) / count, along + 0.05 * face, foot, 0.09, tall, 0.1, frame, 0, 520);
  block(p, near + wide / 2, along + 0.05 * face, foot + 0.95, Math.abs(wide), 0.09, 0.1, frame, 0, 520);
  for (let i = 0; posts && i <= count; i += 2) block(p, near + (wide * i) / count, along + 0.75 * face, foot, 0.24, tall + 0.05, 0.24, wood, 0, 800);
}

// a steel gate of slats, and a door with a lamp over it.
function gate({ block }, p, side, along, wide, tall) {
  const face = Math.sign(along);
  block(p, side, along, -0.6, wide + 0.3, tall + 0.75, 0.1, steel, 0, 700);
  block(p, side, along + 0.04 * face, -0.6, wide, tall + 0.6, 0.1, 0xb9bfbf, 0, 700);
  for (let y = 0.3; y < tall; y += 0.42) block(p, side, along + 0.1 * face, y, wide, 0.05, 0.05, 0x8d9596, 0, 260);
}
function door({ block }, p, side, along) {
  const face = Math.sign(along);
  block(p, side, along + 0.03 * face, -0.6, 1.25, 2.75, 0.1, 0x2c3a42, 0, 600);
  block(p, side, along + 0.1 * face, 2.45, 0.5, 0.14, 0.2, 0xf4efdf, 0, 420);
}

// the photographs show the south end, and nobody has one of the north end: it gets the same parts.
function ends(ctx) {
  const { track, block, beam, quad, paint, clear, facade, glass } = ctx;
  const north = track.at(first),
    a = -bay / 2 - 0.05;
  // the roof and the floors reach over the walls.
  block(north, -34, a - 1.25, 13.15, 27, 0.75, 2.5, white, 0, 1300);
  for (const [y, tall, side, wide] of [[4.6, 0.5, -34, 26], [8.8, 0.45, -34.4, 24.6]]) block(north, side, a - 0.6, y, wide, tall, 1.2, white, 0, 900);
  block(north, -34.5, a - 0.04, -1, 23, 5.6, 0.1, plinth, 0, 900);
  gable(ctx, north, a - 0.03, [-24, -46], 5.1, 3.7, true);
  gable(ctx, north, a - 0.03, [-27.5, -45.5], 9.25, 3.9, true);
  for (const side of [-26.6, -31.4]) gate(ctx, north, side, a - 0.1, 3.7, 3.4);
  for (const side of [-35.4, -43.4]) door(ctx, north, side, a - 0.1);
  block(north, -39.4, a - 0.1, 0.9, 5, 2.1, 0.1, pane, 0, 700);

  // the last roof ends on two pairs of white legs over a terrace, and beside it stands a lower house with grass on top.
  const last = track.at(first + (bays - 1) * bay),
    b = bay / 2 + 0.05;
  block(last, -34, b + 1, 13.15, 27, 0.75, 2, white, 0, 1300);
  gable(ctx, last, b + 0.03, [-27.5, -45.5], 9.25, 3.9, false);
  gable(ctx, last, b + 0.03, [-24, -29.6], 5.1, 3.7, false);
  const south = track.at(first + (bays - 1) * bay + b + 9),
    deep = 18;
  clear({ ...south, ...local(south, -34) }, 28, deep + 2);
  // a corner of glass below the terrace, and a rail of glass round it.
  block(south, -26.3, 0, -1, 6.6, 5.6, deep, pane, 0, 900);
  facade(south, -22.98, 0, 0, deep, 4.6, glass);
  gable(ctx, south, deep / 2 + 0.02, [-23, -29.6], 0, 4.6, false);
  for (let i = 0; i <= 9; i++) block(south, -22.95, -deep / 2 + i * 2, 0, 0.1, 4.6, 0.09, frame, 0, 520);
  for (const y of [0.1, 2.5]) block(south, -22.95, 0, y, 0.1, 0.09, deep, frame, 0, 520);
  block(south, -26, 0.2, 4.6, 7.4, 0.5, deep + 0.6, white, 0, 900);
  block(south, -22.5, 0.2, 5.1, 0.05, 1.05, deep + 0.4, 0x9fb7ba, 0, 520);
  block(south, -26, deep / 2 + 0.4, 5.1, 7, 1.05, 0.05, 0x9fb7ba, 0, 520);
  for (const [side, top] of [[-22, 0.35], [-27.4, 0.35]]) beam(local(south, -24.8, 5.1, -4.4), local(south, side, 13.2, top - 9), 0.42, white, true, 900);
  // the lower house: a white foot, a dark band of glass and a white edge round the grass and the panels for the sun.
  const m = -37.9,
    wide = 16.6;
  block(south, m, 0, -1, wide, 5.6, deep, plinth, 0, 900);
  block(south, m, 0, 4.6, wide + 0.3, 0.5, deep + 0.3, white, 0, 900);
  block(south, m, 0, 5.1, wide - 0.2, 3.7, deep - 0.2, 0x1b2930, 0, 900);
  gable(ctx, south, deep / 2 + 0.02, [-29.8, -46], 5.1, 3.7, false);
  block(south, m, 0, 8.8, wide + 0.3, 0.5, deep + 0.3, white, 0, 1300);
  for (const side of [m - wide / 2, m + wide / 2]) block(south, side, 0, 9.3, 0.35, 0.95, deep + 0.3, white, 0, 900);
  for (const along of [-deep / 2, deep / 2]) block(south, m, along, 9.3, wide, 0.95, 0.35, white, 0, 900);
  block(south, m, 0, 9.3, wide - 0.4, 0.35, deep - 0.4, 0x6d7b45, 0, 700);
  for (let i = 0; i < 3; i++)
    quad(paint(0x1c2742), local(south, -33, 9.9, 1.2 - i * 2.6), local(south, -42.6, 9.9, 1.2 - i * 2.6), local(south, -42.6, 10.9, -0.8 - i * 2.6), local(south, -33, 10.9, -0.8 - i * 2.6), 0, 0, 1, 1, 700);
  gate(ctx, south, -40.6, deep / 2 + 0.05, 4.4, 3);
  for (const side of [-32.4, -34.6, -45]) door(ctx, south, side, deep / 2 + 0.05);
}

export function pits(ctx, people) {
  lane(ctx);
  house(ctx, people);
  ends(ctx);
  pitBoxes(ctx, 4086, 4330);
}
