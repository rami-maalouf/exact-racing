import { mkdir } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { roadCars, vehicles } from "../deck/models.js";
import { checkBarriers } from "./barriers.mjs";
import { circuits } from "./courses.js";
import { createHash } from "node:crypto";

// only chassis and powertrain parameters affect the dry trajectory.
const setups = roadCars.map(({ label, short, asset, city, ...physics }) => physics);
const survey = circuits.map(({ key, points, room }) => ({
  key,
  points,
  room,
  fingerprint: createHash("sha256").update(JSON.stringify([points, setups])).digest("hex"),
}));
if (process.argv.includes("--survey")) {
  await Bun.write(Bun.stdout, JSON.stringify(process.argv.includes("--cars") ? { survey, roadCars } : survey));
  process.exit(0);
}

// the lateral offset of the racing line at every station, for each car.
async function racingLines({ key, points }) {
  const known = survey.find((road) => road.key === key);
  const { lines } = await import(`../deck/survey/apex/${key}.js`);
  if (lines.fingerprint !== known.fingerprint) {
    throw Error("track or car parameters changed, run uv run tools/apex.py " + key + " before regenerating circuits");
  }
  return vehicles.map(({ id }) => {
    const line = lines[id];
    if (line.length !== points.length || line.some((d, i) => !Number.isFinite(d) || Math.abs(d) >= points[i].half))
      throw Error("invalid racing line for " + key);
    return line.map((d) => +d.toFixed(6));
  });
}

function check({ key, start, sectors, length, points }) {
  if (!(start >= 0 && start < sectors[0] && sectors[0] < sectors[1] && sectors[1] < length)) {
    throw Error("invalid timing lines on " + key);
  }
  for (const { x, z, h, bend, y, grade, sag, bank, half, left, right } of points) {
    // the tightest bend is the hairpin of monaco, a half circle with a radius of ten metres.
    if ([x, z, h, bend, y, grade, sag, bank, half].some((v) => !Number.isFinite(v)) || half < 4 || Math.abs(bend) > 0.105)
      throw Error(key + " invalid segment");
    for (const side of [left, right]) {
      if (side.wall < half + 0.5 || side.paved > side.wall) throw Error(key + " invalid barrier");
      if (!(side.rise >= 0 && side.rise <= side.kerb && side.rise <= 0.1)) {
        throw Error(key + " invalid kerb height");
      }
      if (!(side.strip >= 0 && half + side.kerb + side.strip <= side.paved + 1e-6)) {
        throw Error(key + " gravel strip extends beyond the apron");
      }
    }
  }
}

// the road of a circuit as the simulation reads it, in logic/src/course.rs: the name in 16 bytes, then numbers of four
// bytes. first a few about the lap, then one column after the other over all stations.
const middle = ["x", "z", "h", "bend", "y", "grade", "sag", "bank", "half"];
const verge = ["wall", "kerb", "rise", "paved", "gravel", "strip"];
function road({ key, step, start, sectors, ease, cut, wide, points }, lines) {
  const columns = [
    ...middle.map((name) => points.map((p) => p[name])),
    ...["left", "right"].flatMap((side) => verge.map((name) => points.map((p) => p[side][name]))),
  ];
  const lap = [points.length, lines.length, step, start, ...sectors, ease, cut, +wide];
  const numbers = [...lap, ...columns.flat()].map((v) => +v.toFixed(8));
  const file = Buffer.alloc(16 + 4 * (numbers.length + lines.length * points.length));
  file.write(key);
  [...numbers, ...lines.flat()].forEach((v, i) => file.writeFloatLE(v, 16 + 4 * i));
  return file;
}

// the lap as one line for the menu and the small map. it has corners only where it needs them to stay within a metre of the road.
function outline(points) {
  const n = points.length,
    kept = [];
  const reach = (i) => Math.hypot(points[i].x - points[0].x, points[i].z - points[0].z);
  function draw(from, to) {
    const { x, z } = points[from],
      { x: ex, z: ez } = points[to % n],
      long = Math.hypot(ex - x, ez - z);
    let far = 1,
      corner;
    for (let i = from + 1; i < to; i++) {
      const p = points[i],
        away = Math.abs((p.x - x) * (ez - z) - (p.z - z) * (ex - x)) / long;
      if (away > far) [far, corner] = [away, i];
    }
    if (!corner) return kept.push([x, z].map(Math.round));
    draw(from, corner);
    draw(corner, to);
  }
  const half = points.reduce((best, _, i) => (reach(i) > reach(best) ? i : best), 0);
  draw(0, half);
  draw(half, n);
  const steps = kept.map(([x, z], i) => (i ? [x - kept[i - 1][0], z - kept[i - 1][1]] : [x, z]));
  return ("M" + steps[0].join(" ") + "l" + steps.slice(1).flat().join(" ") + "z").replaceAll(" -", "-");
}

// what the page knows about a circuit before its road is here.
function card({ key, name, country, length, step, start, corners, pits, street, points }) {
  const [x, z] = ["x", "z"].map((way) => points.map((p) => p[way])),
    [west, north] = [Math.min(...x), Math.min(...z)];
  const box = [west, north, Math.max(...x) - west, Math.max(...z) - north].map((v) => +v.toFixed(1)),
    gate = [x[0], z[0], points[0].h].map((v) => +v.toFixed(3));
  return { key, name, country, length, step, start, corners, pits, street, outline: outline(points), box, gate };
}
const cards =
  "// made by tools/track.mjs from the surveys: every circuit as the menu, the history and the records need it. box is the ground of\n" +
  "// the outline as [west, north, wide, deep], and gate is the start of the lap as [east, south, heading].\n" +
  `export const cards = [\n${circuits.map((course) => "  " + JSON.stringify(card(course)) + ",\n").join("")}];\n`;

// what is made has to be the same as what is kept in git, or it takes its place.
async function keep(file, made) {
  const known = Bun.file(file);
  if (!process.argv.includes("--check")) await Bun.write(known, made);
  else if (!(await known.exists()) || !Buffer.from(made).equals(Buffer.from(await known.arrayBuffer())))
    throw Error("regenerate the circuits with bun tools/track.mjs");
}

// the tests of the simulation read the files in logic/roads. the page gets them packed.
const place = (folder, key) => new URL(`../${folder}/roads/${key}.road`, import.meta.url);
await mkdir(new URL("../logic/roads/", import.meta.url), { recursive: true });
for (const course of circuits) {
  const { key, length, points } = course;
  // on a street circuit the barrier stands at the edge of the road.
  checkBarriers(course);
  check(course);
  const file = road(course, await racingLines(course));
  await keep(place("logic", key), file);
  await Bun.write(place("deck", key), gzipSync(file, { level: 9 }));
  // the garage and the circuit guide share the same in-game photographs.
  const preview = Bun.file(new URL(`../docs/circuits/${key}.webp`, import.meta.url));
  await Bun.write(new URL(`../deck/roads/${key}.webp`, import.meta.url), preview);
  console.log(key, length.toFixed(2) + " m", points.length + " stations");
}
await keep(new URL("../deck/cards.js", import.meta.url), cards);
