// the mesh that the game builds, written down for the light baker.
//   COAST_DATA=<folder> bun tools/coast/dump.mjs
import { lay } from "../../deck/aurelia/plan.js";
import { surveyed } from "../../deck/track.js";

// the plan asks the road where it stands.
await surveyed("aurelia");
const read = async (name) => JSON.parse(await Bun.file(new URL(`../../deck/aurelia/${name}.json`, import.meta.url)).text());
const mason = lay({ ...(await read("town")), ...(await read("ground")) });
const mesh = mason.finish(512);
// for each face its place in the picture of the light, and how one texel steps through the world.
const charts = [];
let first = 0;
for (const { corners, spot, chart, low, span, paint, skin } of mason.faces) {
  const [u, v] = [0, 1].map((k) => (corner) => (span[k] ? ((corner[3 + k] - low[k]) / span[k]) * (chart[k] - 1) : 0));
  const [a, b, c] = corners,
    det = (u(b) - u(a)) * (v(c) - v(a)) - (u(c) - u(a)) * (v(b) - v(a));
  const right = [0, 1, 2].map((i) => (det ? ((b[i] - a[i]) * (v(c) - v(a)) - (c[i] - a[i]) * (v(b) - v(a))) / det : 0)),
    up = [0, 1, 2].map((i) => (det ? ((c[i] - a[i]) * (u(b) - u(a)) - (b[i] - a[i]) * (u(c) - u(a))) / det : 0));
  const start = [0, 1, 2].map((i) => a[i] - right[i] * u(a) - up[i] * v(a));
  const n = [0, 1, 2].map((i) => mesh.normal[first * 4 + i] / 127);
  const pale = (paint[0] + paint[1] + paint[2]) / 765;
  charts.push(...start, ...right, ...up, ...n, ...spot, ...chart, skin === 56 || skin === 57 ? 0.25 : 0.62 * pale ** 2.2);
  first += corners.length;
}
const folder = process.env.COAST_DATA;
await Bun.write(`${folder}/built-place.bin`, mesh.position);
await Bun.write(`${folder}/built-face.bin`, mesh.index);
await Bun.write(`${folder}/built-chart.bin`, new Float32Array(charts));
await Bun.write(`${folder}/built.json`, JSON.stringify({ size: mesh.size }));
console.log("faces", mason.faces.length, "triangles", mesh.index.length / 3, "light", mesh.size.join(" x "));
