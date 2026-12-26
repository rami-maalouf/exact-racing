import { mkdir } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { roadCars, vehicles } from "../deck/models.js";
import { circuits } from "../deck/track.js";
import { checkBarriers } from "./barriers.mjs";
import { createHash } from "node:crypto";

// only chassis and powertrain parameters affect the dry trajectory.
const setups = roadCars.map(({ label, short, asset, city, ...physics }) => physics);
const survey = circuits.slice(1).map(({ key, points, room }) => ({
  key,
  points,
  room,
  fingerprint: createHash("sha256").update(JSON.stringify([points, setups])).digest("hex"),
}));
if (process.argv.includes("--survey")) {
  await Bun.write(Bun.stdout, JSON.stringify(process.argv.includes("--cars") ? { survey, roadCars } : survey));
  process.exit(0);
}

// the lateral offset of the racing line at every station, for each car. the coast has none: the simulation finds its own.
async function racingLines({ key, points }) {
  const known = survey.find((road) => road.key === key);
  if (!known) return [];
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

// the tests of the simulation read the files in logic/roads. the page gets them packed.
const place = (folder, key) => new URL(`../${folder}/roads/${key}.road`, import.meta.url);
await mkdir(new URL("../logic/roads/", import.meta.url), { recursive: true });
for (const course of circuits) {
  const { key, length, points } = course;
  // on a street circuit the barrier stands at the edge of the road.
  checkBarriers(course);
  check(course);
  const file = road(course, await racingLines(course)),
    known = Bun.file(place("logic", key));
  if (!process.argv.includes("--check")) await Bun.write(known, file);
  else if (!(await known.exists()) || !file.equals(Buffer.from(await known.arrayBuffer())))
    throw Error("regenerate the circuits with bun tools/track.mjs");
  await Bun.write(place("deck", key), gzipSync(file, { level: 9 }));
  console.log(key, length.toFixed(2) + " m", points.length + " stations");
}
