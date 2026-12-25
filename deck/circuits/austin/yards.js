import { local } from "../kit.js";
import { eventVillage } from "../landmarks.js";
import { course, parked } from "../support.js";

// the paddock of austin and the places where people leave their cars. the picture of august 2024 gives the rows of white
// tents, the sea containers and the lots. how many cars stand there on the day of the race is a guess.
const degrees = Math.PI / 180;

// the teams of a race overseas live in containers behind the pits: metres after the line, and how many side by side.
const containers = [[77, 6], [116, 3], [140, 9], [176, 6], [220, 8], [249, 5], [283, 9], [318, 4]];
const paints = [0xe08f2d, 0xdfe1df, 0x2d6fae, 0xb0453b, 0xe9e9e4, 0x1f3b6c, 0x2b9ac6, 0x3f8a52];

// cars in rows: the middle of the lot, the direction of its rows from the east to the south, length, depth, and how full it is.
const lots = [
  [95, -143, 125.5, 44, 62, 0.85],
  [345, 85, 127.4, 90, 32, 0.6],
  [-190, 62, 127.4, 290, 112, 0.8],
  [832, 104, 27, 230, 84, 0.72],
  [690, -350, 100, 96, 60, 0.6],
];

export async function yards(ctx, ground) {
  const { track, block, random, turn } = ctx;
  // the straight in front of the pits gives the direction of every row.
  const behind = (s, side) => {
    const p = track.at(s);
    return { ...local(p, side), h: p.h };
  };
  for (const [from, to, side] of [[104, 196, -70], [208, 326, -70], [112, 158, -79]]) {
    const p = behind((from + to) / 2, side);
    eventVillage(ctx, ground, p.x, p.z, p.h, Math.round((to - from) / 7.5));
  }
  for (const [s, count] of containers)
    for (let i = 0; i < count; i++) {
      const p = behind(s + i * 2.75, -88 - random() * 0.5);
      p.y = ground(p.x, p.z);
      const colour = paints[Math.floor(random() * paints.length)];
      block(p, 0, 0, 0, 6.06, 2.6, 2.44, colour, 0, 900);
      block(p, 3.05, 0, 0.12, 0.05, 2.36, 0.09, 0x3a4147, 0, 220);
    }
  await turn();
  const road = course(track);
  for (const [x, z, degree, length, depth, share] of lots) {
    parked(ctx, ground, road, [x, z, degree * degrees, length, depth], share);
    await turn();
  }
}
