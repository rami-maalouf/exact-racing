import { bleacher } from "../grandstands.js";
import { local } from "../kit.js";
import { stand } from "../sites.js";
import { terraces } from "../terraces.js";

// the stands are read from the picture from the air, and their height from the survey of the ground.
// two of them stand above the pits and have a roof. tools/land.py cuts the ground below them.
export const stands = [
  { s: 96.5, side: -36.5, up: 4.5, length: 193, rows: 24, first: 2.2, seats: "steel", roof: "white" },
  { s: 232.5, side: -36.5, up: 8.5, length: 65, rows: 24, first: 2.2, seats: "steel", roof: "white" },
];

const white = 0xd3d6d5,
  green = 0x2f7f5c,
  blue = 0x2b63a8,
  grey = 0x8d9b94;
// the others are steps on the slopes: where along the lap, then front and back in metres from the middle of the road.
const steps = [
  { side: -1, seat: white, full: 0.6, edge: [[60, 28.5, 33.4], [100, 27, 33.4], [200, 24.5, 33.4], [245, 20.5, 33.4], [262, 20.5, 33.4], [266, 20.5, 39], [300, 20.5, 38]] },
  { side: -1, seat: green, full: 0.5, edge: [[375, 22, 38], [420, 22, 40], [450, 23, 33], [490, 23.5, 27]] },
  { side: -1, seat: blue, full: 0.5, edge: [[498, 28, 38], [533, 28, 38]] },
  { side: -1, seat: green, full: 0.4, edge: [[580, 27, 38], [673, 27, 38]] },
  { side: -1, seat: white, full: 0.3, edge: [[580, 45, 60], [673, 45, 60]] },
  { side: -1, seat: grey, full: 0.3, edge: [[783, 42, 55], [810, 42, 55]] },
  { side: -1, seat: green, full: 0.35, edge: [[813, 48, 78], [865, 50, 78]] },
  { side: -1, seat: green, full: 0.4, edge: [[867, 55, 65], [905, 36, 62], [930, 40, 70], [960, 45, 82], [1000, 57, 92], [1050, 65, 97], [1100, 70, 98], [1130, 72, 92], [1160, 60, 78], [1180, 42, 60]] },
  { side: -1, seat: white, full: 0.35, edge: [[1275, 37, 62], [1345, 37, 62]] },
  { side: -1, seat: white, full: 0.45, edge: [[1370, 40, 53], [1385, 36, 58], [1400, 33, 62], [1420, 29, 58], [1440, 27, 48], [1460, 26.5, 44], [1500, 27, 44], [1530, 33, 47], [1560, 36, 48], [1625, 37, 50]] },
  { side: -1, seat: blue, full: 0.3, edge: [[1612, 55, 75], [1642, 55, 75]] },
  { side: -1, seat: white, full: 0.4, edge: [[1665, 55, 72], [1700, 52, 71], [1725, 47, 70], [1750, 41, 66], [1775, 34, 58], [1800, 28, 49], [1830, 25, 42], [1850, 24, 41], [1900, 22, 36]] },
  { side: 1, seat: white, full: 0.35, edge: [[2590, 22, 33], [2700, 22, 33]] },
  { side: 1, seat: blue, full: 0.5, edge: [[2787, 30, 42], [2830, 30, 42]] },
  { side: 1, seat: blue, full: 0.5, edge: [[2947, 25, 36], [2975, 25, 36]] },
  { side: 1, seat: grey, full: 0.45, edge: [[2987, 24, 38], [3045, 24, 38]] },
  { side: 1, seat: blue, full: 0.4, edge: [[3072, 25, 36], [3105, 25, 36]] },
  { side: -1, seat: white, full: 0.4, edge: [[5000, 36, 47], [5133, 36, 47]] },
  { side: -1, seat: blue, full: 0.4, edge: [[5001, 48, 62], [5055, 48, 62]] },
  { side: -1, seat: blue, full: 0.4, edge: [[5060, 48, 57], [5133, 48, 57]] },
  { side: -1, seat: white, full: 0.4, edge: [[5460, 75, 90], [5497, 72, 88]] },
  { side: -1, seat: white, full: 0.5, edge: [[5499, 55, 75], [5525, 50, 70], [5553, 38, 58], [5580, 30, 45]] },
  { side: -1, seat: white, full: 0.6, edge: [[5592, 23.5, 45], [5627, 31, 55], [5672, 41, 60]] },
  { side: -1, seat: white, full: 0.6, edge: [[5685, 36, 56], [5742, 27.5, 50]] },
];

// between the wall and the seats of the straight the bank is paved: from and to along the lap, and how far out.
const paved = [[-60, -2, 30], [-2, 60, 28.5], [60, 100, 28], [100, 200, 26], [200, 245, 22.5], [245, 300, 20.5], [300, 375, 24], [375, 490, 22.5], [490, 580, 28], [580, 660, 27]];

export async function seating(ctx, people, ground) {
  const { track, block, turn, quad, paint } = ctx;
  const tar = paint(0x5d5f61);
  for (const [from, to, out] of paved)
    for (let s = from; s < to; s += 4) {
      const [p, q] = [track.at(s), track.at(Math.min(to, s + 4))];
      const at = (r, t) => {
        const near = r.left.wall + 1.2,
          v = local(r, -(near + (out - near) * t));
        v.y = ground(v.x, v.z) + 0.07;
        return v;
      };
      for (let k = 0; k < 4; k++) quad(tar, at(p, k / 4), at(q, k / 4), at(q, (k + 1) / 4), at(p, (k + 1) / 4));
    }
  for (const site of stands) {
    await turn();
    const p = stand(track, site),
      { length, depth, first, rows } = p,
      top = first + rows * 0.39 + 5.1;
    bleacher(ctx, people, p);
    // walls close the hall below the seats. white ribs carry the rear half of the roof.
    block(p, 0.35, 0, -7, 0.4, 7.4 + first - 0.9, length, 0xc9cbc8, 0, 1000);
    block(p, -depth - 0.6, 0, -7, 0.4, 6.4 + top, length, 0xb9bcba, 0, 1000);
    for (const end of [-1, 1]) block(p, -depth / 2, (end * length) / 2, -7, depth, 7 + first, 0.4, 0xb9bcba, 0, 1000);
    const count = Math.round(length / 7.7);
    for (let i = 0; i <= count; i++) block(p, -depth * 0.72, (i / count - 0.5) * (length - 0.6), top - 0.35, depth * 0.62, 0.62, 0.34, 0xe6e8e6, 0.045, 1000);
  }
  // the hall of glass at the end of the second stand.
  const end = stand(track, { ...stands[1], s: 268, length: 6 });
  block(end, -9, 0, -7, 16, 14.5, 5, 0x5d7079, 0, 900);
  await terraces(ctx, people, ground, steps);
}
