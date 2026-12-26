import { pond } from "../pond.js";

// the lake beside descida do lago. its shore comes from the picture of 2020, its level from the laser points of 2017.
const shore = [
  [520, -752], [592, -764], [636, -736], [620, -672], [604, -608], [584, -560], [556, -520], [528, -496], [500, -480],
  [468, -496], [456, -512], [468, -560], [488, -608], [500, -656], [508, -704],
];
const level = 737;

export function lake(ctx) {
  // the water goes on a little under its bank.
  const middle = shore.reduce(([a, b], [x, z]) => [a + x / shore.length, b + z / shore.length], [0, 0]);
  const wider = shore.map(([x, z]) => [middle[0] + (x - middle[0]) * 1.06, middle[1] + (z - middle[1]) * 1.05]);
  return pond(ctx, wider, level);
}
