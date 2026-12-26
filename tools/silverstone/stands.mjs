// prints the stands of silverstone for deck/circuits/sites.js from the measured roofs of deck/survey/silverstone-roofs.js.
// an open stand rises towards its back in the laser survey, and that slope is the slope of its rows. of a covered stand
// the survey only knows the roof: the rows below it are an estimate that fills the room.
import { roofs, newer } from "../../deck/survey/silverstone-roofs.js";
import { circuit } from "../../deck/track.js";
import { local } from "../../deck/circuits/kit.js";

const open = [238, 500, 690, 864, 5406, 5642];
const covered = [264, 304, 384, 908, 2318, 2448, 2484, 2552, 2708, 3136, 3186, 3986, 5702, 5768];
const tread = 0.81,
  room = 3.1;
const track = circuit("silverstone");
const round = (v, n = 2) => +v.toFixed(n);

const nearest = (x, z) => {
  const away = (p) => Math.hypot(p.x - x, p.z - z);
  return track.points.reduce((best, p, i) => (away(p) < away(track.points[best]) ? i : best), 0) * track.step;
};

export const stands = [];
function add([x, z, h, length, depth, , ...rest], s, seats, roof) {
  const heights = rest.slice(0, 4),
    ground = rest.at(-1),
    p = track.at(s || nearest(x, z));
  // it looks to the right of its direction, so that side has to be the side of the road.
  if ((p.x - x) * Math.cos(h) + (p.z - z) * Math.sin(h) < 0) h += Math.PI;
  const rows = Math.floor((depth - (roof ? 2 : 0)) / tread);
  const place = {
    x: round(x + (Math.cos(h) * depth) / 2 - (roof ? 1.5 * Math.cos(h) : 0)),
    z: round(z + (Math.sin(h) * depth) / 2 - (roof ? 1.5 * Math.sin(h) : 0)),
    y: ground,
    turn: round((Math.atan2(Math.sin(h), Math.cos(h)) * 180) / Math.PI, 1),
    length: round(length, 1),
    rows,
    seats,
  };
  if (roof) {
    const top = Math.max(...heights);
    Object.assign(place, { roof: "silver", room, first: 1.7, rise: round(Math.min(0.39, (top - room - 1.7 - 0.9) / rows), 3) });
  } else {
    const slope = Math.max(0.15, ((heights[3] - heights[0]) / (0.75 * depth)));
    Object.assign(place, { first: round(Math.max(0.9, heights[0] - (slope * depth) / 8)), rise: round(slope * tread, 3) });
  }
  stands.push(place);
}
for (const row of roofs) {
  const s = row[10];
  if (open.includes(s) && row[3] > 20) add(row, s, ["steel", "blue"][stands.length % 2], false);
  if (covered.includes(s)) add(row, s, ["blue", "steel", "red"][stands.length % 3], true);
}
// stands that the map of 2026 has at another size than the survey of 2019. it gives their outline, and their heights are an estimate.
for (const [x, z, roof] of [[-34, -29, true], [808, -1240, true], [114, -808, false], [952, -177, false]]) {
  const row = newer.find((p) => Math.hypot(p[0] - x, p[1] - z) < 3);
  const heights = roof ? [12, 12, 12, 12] : [2.4, 4.4, 6.4, 8.4].map((h) => (h * row[4]) / 22 + 0.6);
  add([...row.slice(0, 5), 1, ...heights, row[5]], 0, "blue", roof);
}
// at stowe one long stand of 2026 took the place of three. it stands on their fronts, joins them, and is deeper.
const stowe = roofs.filter((r) => [5030, 5078, 5120].includes(r[10]) && r[3] > 20);
for (const row of stowe) {
  const [x, z, h, length, depth] = row;
  const more = 9,
    away = Math.sign((x - track.at(row[10]).x) * Math.cos(h) + (z - track.at(row[10]).z) * Math.sin(h));
  add([x + (away * Math.cos(h) * more) / 2, z + (away * Math.sin(h) * more) / 2, h, length, depth + more, 1, 2.6, 5.6, 8.6, 11.6, row[12]], row[10], "blue", false);
}
// a roof reaches over the barrier, but no seat stands before it. a few rows go from the front. a newer stand, whose barrier
// of 2026 nobody measured, moves back as a whole.
const between = 1.3;
for (const place of stands) {
  const h = (place.turn * Math.PI) / 180;
  let short = 0;
  for (let a = -place.length / 2; a <= place.length / 2; a += 2) {
    const q = local({ x: place.x, y: 0, z: place.z, h }, 0, 0, a),
      p = track.at(nearest(q.x, q.z)),
      side = (q.x - p.x) * Math.cos(p.h) + (q.z - p.z) * Math.sin(p.h),
      wall = side < 0 ? p.left.wall : p.right.wall;
    if (Math.abs(side) < 90) short = Math.max(short, wall + between - Math.abs(side));
  }
  const rows = Math.ceil(short / tread);
  if (rows <= 0) continue;
  const whole = rows > place.rows / 4;
  console.error("// front", place.x, place.z, "stood", round(short - between), "m before the barrier,", whole ? "it moves" : rows + " rows go");
  place.x = round(place.x - Math.cos(h) * rows * tread);
  place.z = round(place.z - Math.sin(h) * rows * tread);
  if (whole) continue;
  place.rows -= rows;
  // the back stays as high as it was.
  place.first = round(place.first + rows * place.rise * 0.5);
}
stands.sort((a, b) => a.z - b.z);
if (import.meta.main) {
  console.log("  silverstone: [");
  for (const place of stands)
    console.log("    { " + Object.entries(place).map(([k, v]) => k + ": " + JSON.stringify(v)).join(", ") + " },");
  console.log("  ],");
}
