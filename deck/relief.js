// the small shapes of the ground that no survey holds: kerbs and their teeth, joints,
// long waves and loose stones. the wheels climb them, the sound rings at them and the
// road can draw them, so all of them agree on the same block.

// a fixed row of random numbers from 0 to 1. a place on the circuit always feels the same.
const row = new Float32Array(256);
for (let i = 0, seed = 7; i < row.length; i++) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  row[i] = seed / 4294967296;
}

// costa aurelia has one precast slab for each station, at its full height only where
// the road bends. [metres from the white line, height in metres]
const slab = [[0, 0.006], [0.19, 0.021], [1.06, 0.067], [1.24, 0.065], [1.3, 0.003]];

// height above the road at a distance from the white line, without the teeth.
export function kerbRise(track, bend, verge, edge) {
  if (edge <= 0 || edge >= verge.kerb) return 0;
  if (track.key !== "aurelia") {
    const top = 0.64 * verge.kerb;
    return verge.rise * (edge < top ? edge / top : (verge.kerb - edge) / (verge.kerb - top));
  }
  let i = 1;
  while (slab[i][0] < edge) i++;
  const [from, low] = slab[i - 1], [to, high] = slab[i];
  const height = low + ((high - low) * (edge - from)) / (to - from);
  return height * (Math.abs(bend) >= 0.004 ? 1 : 0.46);
}

// metres from one tooth to the next, and how deep a rolling tyre falls between two.
// a tyre bridges the open joint of a slab, so it feels far less than its full depth.
const teeth = { spa: [1 / 3, 0.011], spielberg: [1 / 3, 0.007], aurelia: [2, 0.008], vegas: [1 / 2, 0.006], monaco: [1 / 3, 0.005], silverstone: [1 / 2, 0.009], suzuka: [1 / 3, 0.008], interlagos: [1 / 3, 0.009], austin: [1 / 2, 0.008], montreal: [1 / 3, 0.008], monza: [1 / 3, 0.007], miami: [1 / 2, 0.006] };
export const kerbTeeth = (track) => teeth[track.key];

// the height under a rolling tyre, from 0 in the groove to 1 on the crown. x counts
// teeth along the road. no two of them are cast or worn alike, and that is what
// a wheel feels at speed, when it cannot follow each one.
export function tooth(x) {
  const i = Math.floor(x), t = x - i;
  return 4 * t * (1 - t) * (0.62 + 0.76 * row[i & 255]);
}

// where one resurfaced section meets the next, read from the aerial pictures.
export const seams = {
  spa: [1627, 1655, 1848, 3655, 4182, 5310, 5435, 6422],
  spielberg: [803, 1149, 1361],
  aurelia: [],
  // the joints between the new asphalt of the race and the paving of the streets at the crossings.
  vegas: [],
  monaco: [],
  // the whole lap got one new surface in 2019, after the laser survey.
  silverstone: [],
  // the new surface of 2025 begins before turn 1 and ends before turn 8. the one of 2026 goes from turn 7 to turn 17.
  suzuka: [620, 1735, 5485],
  interlagos: [],
  austin: [376, 1038, 2119, 2257, 2708, 3815, 4404, 5157],
  montreal: [],
  // the whole lap got one new surface in 2024.
  monza: [],
  // the whole lap has one surface, laid new before the race of 2023.
  miami: [],
};
// how far along the way from a to b a tyre meets a seam, from 0 to 1, or -1.
export function seam(track, a, b) {
  const lap = Math.floor(a / track.length) * track.length;
  for (const joint of seams[track.key]) {
    if (a < joint + lap && b >= joint + lap) return (joint + lap - a) / (b - a);
  }
  return -1;
}

// the long waves of a good road, a little smoother than class a of iso 8608. each fits
// the lap a whole number of times, so nothing jumps at the timing line. the two sides
// of the car ride on different phases, so the body also rolls a little.
const swell = [[31, 0.0019, 0], [17.3, 0.0014, 1.3], [9.1, 0.001, 4.1], [5.3, 0.0007, 2.2]];
export function waves(track, s, lane) {
  let height = 0;
  for (const [metres, tall, phase] of swell) {
    const turns = Math.round(track.length / metres);
    height += tall * Math.sin((2 * Math.PI * turns * s) / track.length + phase + lane);
  }
  return height;
}

// loose stones or clods, from 0 to 1. x counts them along the road.
export function stones(x) {
  const i = Math.floor(x), t = x - i;
  const a = row[i & 255], b = row[(i + 1) & 255];
  return a + (b - a) * t * t * (3 - 2 * t);
}
