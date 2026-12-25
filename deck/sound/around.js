// what stands beside the road, for the ear: walls and stands throw the sound back, a wood
// swallows it, a bridge closes over it, and people shout. metres of the lap.
const places = {
  spa: {
    // the wall of the pit lane, to the right of the straight and of the old one.
    pit: [[-90, 300], [517, 1024]],
    bridges: [149, 819, 1518, 2230, 2862, 4256, 4822, 5724, 6482],
    woods: [[1200, 1800], [2000, 2400], [3300, 3900], [4250, 4650], [5650, 6750]],
    // from, to and metres to the right of the middle of the road.
    people: [
      [13, 103, -20], [108, 198, -21], [362, 450, -55], [430, 506, -44], [603, 701, -35], [711, 805, -38],
      [862, 974, -37], [967, 1039, -13], [1104, 1198, -32], [1207, 1333, -50], [2421, 2499, -60],
      [2980, 3072, -36], [3714, 3870, 36], [3851, 4008, 71], [4515, 4589, -63], [6680, 6766, -56],
      [6888, 6940, -34],
    ],
    cuts: [1390, 2390, 20],
  },
  spielberg: {
    pit: [[-90, 300]],
    bridges: [148, 793, 1128, 1546, 2104, 2504, 3492, 3758],
    woods: [[3400, 3850]],
    people: [
      [-71, 347, -20], [-12, 250, 24], [340, 440, -46], [545, 610, -59], [611, 772, -53], [782, 934, -51],
      [931, 989, -60], [1016, 1130, -42], [1318, 1401, -53], [1381, 1511, -62], [1540, 1760, -40],
      [1892, 2190, -45], [2130, 2250, -72], [2300, 2424, -60], [3063, 3137, 61], [3897, 3996, -53],
    ],
    cuts: [0, 0, 0],
  },
  aurelia: {
    pit: [[-60, 90]],
    bridges: [0, 659, 1004, 1372, 2064],
    woods: [],
    people: [
      [-46, -6, -15], [4, 44, -15], [348, 388, -15], [657, 697, 15], [978, 1018, 15], [1340, 1380, -15],
      [2045, 2085, 15],
    ],
    cuts: [0, 0, 0],
  },
  montreal: {
    pit: [[-303, 61]],
    // two foot bridges and the high road bridge. the beams of steel tubes hold no sound.
    bridges: [483, 1930, 2240],
    woods: [[430, 1230], [1310, 1990], [2110, 2450]],
    people: [
      [-54, 7, 21], [8, 92, 22], [20, 262, -44], [186, 240, 24], [336, 368, -51], [378, 424, -36], [2140, 2168, -36],
      [2483, 2515, 26], [2619, 2687, -17], [2695, 2716, -93], [2719, 2785, -26], [2725, 2821, -55], [2909, 2979, -23],
      [2969, 3019, 22], [3885, 3930, 26],
    ],
    cuts: [0, 0, 0],
  },
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (v) => v * v * (3 - 2 * v);
// how far inside a stretch of road, from 0 at its ends to 1 a few metres further in.
const inside = (s, from, to, soft) => smooth(clamp(Math.min(s - from, to - s) / soft, 0, 1));

export function around(track, car, out) {
  const place = places[track.key], p = track.at(car.s);
  const s = ((car.s % track.length) + track.length) % track.length;
  // the same stretch may lie before or after the timing line.
  const lap = (from, to) => (s > to + track.length / 2 ? s - track.length : s < from - track.length / 2 ? s + track.length : s);
  let pit = 0, wood = 0, roof = 0;
  for (const [from, to] of place.pit) pit = Math.max(pit, inside(lap(from, to), from, to, 12));
  for (const [from, to] of place.woods) wood = Math.max(wood, inside(s, from, to, 60));
  for (const at of place.bridges) roof = Math.max(roof, 1 - Math.abs(lap(at, at) - at) / 9);
  // a line of people is as loud as the angle that it fills, divided by its distance.
  let left = 0, right = 0;
  for (const [from, to, side] of place.people) {
    const at = lap(from, to), away = Math.abs(side - car.offset);
    const loud = (Math.atan((to - at) / away) - Math.atan((from - at) / away)) / away;
    const ahead = clamp(at, from, to) - at;
    const turn = 0.5 + (0.5 * Math.sign(side) * away) / Math.hypot(away, ahead);
    left += loud * (1 - turn);
    right += loud * turn;
  }
  out.wallL = Math.max(0.8, p.left.wall + car.offset);
  out.wallR = Math.max(0.8, p.right.wall - car.offset);
  out.stone = Math.max(pit, clamp(6 * (left + right), 0, 0.6));
  out.wood = wood;
  out.roof = smooth(clamp(roof, 0, 1));
  // a steel rail gives back a part, the wall of the pits nearly everything. low concrete stands between them.
  const [rail, wall] = track.street ? [0.68, 0.24] : [0.42, 0.5];
  out.hardL = rail - 0.2 * wood + clamp(4 * left, 0, 0.3) + (track.pits < 0 ? wall * pit : 0);
  out.hardR = rail - 0.2 * wood + clamp(4 * right, 0, 0.3) + (track.pits > 0 ? wall * pit : 0);
  // the posts of the fence stand four metres apart.
  out.post = (s / 4) % 256;
  out.crowdL = Math.sqrt(left);
  out.crowdR = Math.sqrt(right);
  // they get up when a car comes.
  out.cheer = clamp(9 * (left + right), 0, 1) * clamp(car.speed / 30, 0, 1);
  const [from, to, cuts] = place.cuts;
  out.cuts = s > from && s < to ? cuts : 0;
}
