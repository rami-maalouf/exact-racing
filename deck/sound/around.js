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
  vegas: {
    pit: [[-90, 300]],
    bridges: [92, 435, 545, 2573, 3148, 3563, 4453, 4568, 5128, 5283, 5733],
    woods: [],
    people: [
      [-152, 270, 22], [620, 680, -48], [1470, 1530, 24], [1655, 1845, 24], [2295, 2460, -24], [3082, 3138, 24],
      [5390, 5450, 24], [5930, 5990, 24],
    ],
    cuts: [0, 0, 0],
  },
  monaco: {
    pit: [[-240, 90]],
    bridges: [1400, 3048],
    tunnel: [1510, 1875],
    woods: [],
    people: [
      [-160, 90, -16], [120, 215, -30], [820, 960, 26], [1215, 1290, 22], [2120, 2330, -14], [2385, 2520, 14],
      [2560, 2690, 16], [2740, 2890, -12], [2905, 2960, 16], [3040, 3120, -15],
    ],
    cuts: [0, 0, 0],
  },
  silverstone: {
    // the wing on the hamilton straight, and the old pits before copse.
    pit: [[-50, 380], [2640, 3040]],
    bridges: [152, 1625, 2866, 3515, 4508, 5372],
    woods: [],
    people: [
      [-34, 72, -45], [225, 420, -40], [583, 819, -60], [1698, 1740, 34], [1932, 1953, 45], [2196, 2262, -55],
      [2265, 2405, -42], [2412, 2593, -46], [2657, 2752, -66], [2969, 3057, -52], [3068, 3310, -58],
      [3470, 3700, -22], [4095, 4174, -66], [4660, 4818, -24], [5650, 5780, -52],
    ],
    cuts: [0, 0, 0],
  },
  suzuka: {
    pit: [[-173, 396]],
    // the finish, the start, the road above between turns 9 and 10, three more and the bridge before the chicane.
    bridges: [41, 322, 2556, 3385, 4412, 4526, 5342],
    woods: [[2590, 2760], [3510, 3640], [4180, 4500]],
    people: [
      [-110, 300, -34], [372, 465, -30], [496, 550, -37], [580, 680, -36], [716, 960, -52], [950, 1190, -68],
      [1300, 1620, -36], [1745, 1895, -30], [2590, 2700, 31], [2947, 3050, 32], [3070, 3105, 30],
      [4995, 5135, -36], [5527, 5580, -34], [5590, 5690, -36],
    ],
    cuts: [0, 0, 0],
  },
  interlagos: {
    // the pits lie on the left, and the high wall of the stands stands on the right from the climb to the line.
    pit: [[-170, 355]],
    bridges: [325],
    woods: [[1050, 1330], [3480, 3700]],
    people: [
      [-590, -40, 22], [-40, 310, 22], [1072, 1392, 26],
    ],
    cuts: [0, 0, 0],
  },
  austin: {
    pit: [[-117, 424]],
    // the start gantry, the light gantries and the two foot bridges.
    bridges: [323, 763, 1139, 1583, 2413, 3383, 4497],
    woods: [],
    people: [
      [-80, 480, 42], [600, 760, 52], [2080, 2230, 40], [2900, 3000, -35], [3680, 3830, 95], [4330, 4480, -48],
      [4560, 4700, -70], [5330, 5440, 60],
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
  monza: {
    pit: [[-95, 348]],
    // the start gantry, two foot bridges, a bridge of the park and the old oval.
    bridges: [2002, 3608, 4438, 4729],
    woods: [[1130, 1500], [2010, 2140], [2320, 3590], [3620, 3930], [3990, 4110], [5190, 5420]],
    people: [
      [45, 262, -31], [360, 434, -31], [468, 550, -25], [657, 749, 26], [752, 896, 38], [985, 1134, -45],
      [2255, 2278, 46], [3932, 3957, 23], [4280, 4397, 31], [4870, 5118, -25], [4900, 5160, 24], [5130, 5190, -34],
      [5417, 5500, 20], [5549, 5650, 24], [5594, 5738, -40],
    ],
    // the road runs in a cut between the woods from turn 7 to turn 8.
    cuts: [2990, 3790, 14],
  },
  miami: {
    pit: [[-300, 380]],
    // the board over the start, nine foot bridges and three ramps of the motorway.
    bridges: [148, 275, 605, 860, 1451, 1744, 2296, 2592, 3018, 3380, 3517, 3570, 3649, 4585, 5299],
    woods: [],
    people: [
      [-10, 218, -21], [334, 408, -24], [940, 1130, 12], [1020, 1130, -12], [1160, 1210, -30], [1566, 1622, 62], [2080, 2120, 45], [3230, 3330, 24],
      [4988, 5054, 17], [5062, 5160, 38],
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
  if (place.tunnel) roof = Math.max(roof, inside(s, ...place.tunnel, 10));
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
