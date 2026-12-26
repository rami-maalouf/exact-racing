import { bleacher } from "../grandstands.js";
import { local } from "../kit.js";
import { stand } from "../sites.js";
import { terraces } from "../terraces.js";
import { below } from "./buildings.js";
import { oval } from "./oval.js";

// the stands are read from the picture of 2024, pulled straight along the road. each one is the middle of its front edge
// and looks at the road. the laser model of 2009 gives the height of the first row, of the last one and of the roofs.
// tools/land.py cuts the ground below them.
export const stands = [
  // left of the start: the four low ones before the main stand.
  { x: -16, z: -73.9, y: 182.1, turn: 5.7, length: 46, rows: 7, first: 1.1, rise: 0.4, seats: "steel" },
  { x: -10.1, z: -133.1, y: 182.4, turn: 5.6, length: 45, rows: 7, first: 1.1, rise: 0.4, seats: "steel" },
  { x: -5.7, z: -177.9, y: 182.6, turn: 5.7, length: 33, rows: 7, first: 1.1, rise: 0.4, seats: "steel" },
  { x: 0.1, z: -234.7, y: 182.9, turn: 5.8, length: 47, rows: 7, first: 1.1, rise: 0.4, seats: "steel" },
  // the main stand under its long roof.
  { x: -16.8, z: -153.7, y: 182.3, turn: 5.7, length: 220.6, rows: 13, first: 5.2, rise: 0.46, seats: "steel", roof: "white", room: 5.1 },
  // the next one, with the same roof.
  { x: 7.5, z: -398.1, y: 183.5, turn: 5.4, length: 73.8, rows: 13, first: 5, rise: 0.45, seats: "steel", roof: "white", room: 4.7 },
  { x: 14.4, z: -375.8, y: 183.4, turn: 5.5, length: 27, rows: 7, first: 1.1, rise: 0.4, seats: "steel" },
  { x: 18.4, z: -418.1, y: 183.6, turn: 5.3, length: 27.9, rows: 7, first: 1.1, rise: 0.4, seats: "steel" },
  // concrete steps after the tunnel.
  { x: 29.2, z: -508.8, y: 184.2, turn: 4.8, length: 80.8, rows: 13, first: 1.2, rise: 0.29, seats: "steel" },
  // on the old oval, right of the straight.
  { x: 85.5, z: -698.7, y: 184.6, turn: -173.7, length: 91.9, rows: 15, first: 4.1, rise: 0.38, seats: "steel" },
  { x: 104, z: -793, y: 184.9, turn: -167.9, length: 87.9, rows: 18, first: 4.2, rise: 0.33, seats: "steel" },
  { x: 125.5, z: -864.5, y: 185, turn: -160.1, length: 50, rows: 17, first: 4.2, rise: 0.33, seats: "steel" },
  // the big one outside turn 1.
  { x: 72.5, z: -1008, y: 186.6, turn: 3.9, length: 146.3, rows: 33, first: 1.9, rise: 0.27, seats: "steel" },
  // behind the escape road of turn 5.
  { x: 919.1, z: -1565.8, y: 190.6, turn: -157.6, length: 25.4, rows: 11, first: 1.6, rise: 0.36, seats: "steel" },
  // before turn 8.
  { x: 389.7, z: -742.2, y: 185.8, turn: 45.6, length: 33.9, rows: 11, first: 1.4, rise: 0.38, seats: "steel" },
  // after turn 10, on the inside.
  { x: 283.7, z: -401.6, y: 183.2, turn: 6.4, length: 52.1, rows: 13, first: 2.2, rise: 0.38, seats: "steel" },
  { x: 280.6, z: -354, y: 183, turn: 6.1, length: 31.1, rows: 13, first: 3.4, rise: 0.36, seats: "steel" },
  { x: 277.8, z: -322, y: 182.8, turn: 5.9, length: 21, rows: 13, first: 3.4, rise: 0.36, seats: "steel" },
  // the row along the last straight.
  { x: 268.3, z: 198.5, y: 180.4, turn: -174.2, length: 70.5, rows: 17, first: 2.1, rise: 0.37, seats: "steel" },
  { x: 261.4, z: 266.1, y: 180, turn: -174.2, length: 54.5, rows: 17, first: 2.1, rise: 0.37, seats: "steel" },
  { x: 256.5, z: 314.1, y: 179.8, turn: -174.2, length: 37, rows: 17, first: 2.1, rise: 0.37, seats: "steel" },
  { x: 252.5, z: 353.7, y: 179.6, turn: -174.2, length: 36.5, rows: 17, first: 2.1, rise: 0.37, seats: "steel" },
  { x: 248.5, z: 393.2, y: 179.5, turn: -174.3, length: 36, rows: 17, first: 2.1, rise: 0.37, seats: "steel" },
  // the white roof outside turn 11.
  { x: 238.7, z: 467.5, y: 179.4, turn: -174.5, length: 81.4, rows: 14, first: 1.7, rise: 0.38, seats: "green", roof: "white", room: 3.9 },
  // after turn 11, right.
  { x: 12.8, z: 214.5, y: 181, turn: -177.2, length: 58.2, rows: 12, first: 1.4, rise: 0.38, seats: "steel" },
  { x: 16.7, z: 161.9, y: 181.2, turn: -175.4, length: 39.1, rows: 12, first: 1.4, rise: 0.4, seats: "steel" },
  // after turn 11, left, with a roof.
  { x: -40.1, z: 125.9, y: 180.5, turn: 6, length: 146.1, rows: 11, first: 4, rise: 0.45, seats: "steel", roof: "white", room: 4.6 },
];

// the old oval lies on the ground, so tools/land.py keeps the ground below it: rows of five places across it.
export const slabs = Object.values(oval).map((rows) =>
  rows.map(([ix, iz, ox, oz, ...tall]) => tall.map((y, i) => [ix + ((ox - ix) * i) / 4, iz + ((oz - iz) * i) / 4, y])),
);

// stone steps on the grass inside turn 11: where along the lap, then front and back in metres from the middle of the road.
const steps = [
  { side: 1, seat: 0xa9adab, full: 0.6, edge: [[4900, 19.3, 27.4], [5060, 19.3, 27.4], [5100, 19.6, 28.6], [5168, 19, 28]] },
  { side: 1, seat: 0xb9a792, full: 0.55, edge: [[5418, 15, 20.8], [5500, 14.6, 20.4]] },
  { side: 1, seat: 0x8f989d, full: 0.55, edge: [[5421, 21.8, 25.8], [5500, 21.8, 25.8]] },
];

const concrete = 0xc4c3bb,
  boards = [0, 1, 2, 3, 4, 1];

export async function seating(ctx, people, ground, palette) {
  const { block, quad, turn } = ctx;
  for (const site of stands) {
    await turn();
    const p = stand(ctx.track, site),
      { length, depth, first, rows, rise, room } = p;
    bleacher(ctx, people, p);
    // the big stand outside turn 1 carries a row of flags on its upper edge.
    if (rows > 30)
      for (let i = 0; i < 15; i++) ctx.flags.hoist({ ...local(p, -depth - 0.3, 0, ((i - 7) / 7) * (length / 2 - 2)), h: p.h }, first + rows * rise + 3.6, 1.5, "italy", false, 700);
    if (!p.roof) continue;
    const top = first + rows * rise + room,
      front = 3.5;
    block(p, (2 - depth) / 2, 0, top + (2 - depth) * 0.0225 - 0.05, depth + 4.6, 0.05, length + 0.4, below, 0.045, 900);
    // the hall below the seats is closed, and the back wall ends an arm below the roof.
    block(p, 0.35, 0, -2, 0.35, 1.5 + first, length, concrete, 0, 1100);
    block(p, -depth - 0.4, 0, -2, 0.35, top - 0.4, length, 0x8d9290, 0, 1100);
    for (const end of [-1, 1]) block(p, -depth / 2, (end * length) / 2, -2, depth, 1.4 + first, 0.35, concrete, 0, 1100);
    // a row of names hangs along the front of the roof, and that is what a driver sees of it first.
    const count = Math.round(length / 9.2),
      wide = length / count,
      y = top + 0.02;
    for (let i = 0; i < count; i++) {
      const a = -length / 2 + i * wide,
        at = (along, up) => local(p, front + 0.24, y + up, along);
      quad(palette[boards[i % boards.length]], at(a, -0.55), at(a + wide, -0.55), at(a + wide, 0.6), at(a, 0.6), 0, 0, 1, 1, 1500);
    }
  }
  await terraces(ctx, people, ground, steps);
}
