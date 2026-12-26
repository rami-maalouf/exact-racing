import { expect, test } from "bun:test";
import { people } from "../deck/aurelia/people.js";
import { lay } from "../deck/aurelia/plan.js";
import { surveyed } from "../deck/track.js";

// laps and ghosts depend on the road of costa aurelia and its barriers, so all that stands beside it stays out of the
// space of the cars.
const track = await surveyed("aurelia");
const BARRIER = 12.2;
const read = (name) => Bun.file(new URL(`../deck/aurelia/${name}.json`, import.meta.url)).json();
const [ground, town, garden] = await Promise.all(["ground", "town", "garden"].map(read));
const middle = Array.from({ length: Math.floor(track.length) }, (_, s) => track.at(s));
const away = (x, z) => Math.sqrt(middle.reduce((least, p) => Math.min(least, (p.x - x) ** 2 + (p.z - z) ** 2), Infinity));

test("the land lies under the road everywhere", () => {
  const sums = (steps) => {
    let sum = 0;
    return steps.map((step) => (sum += step));
  };
  const [x, z, y, face] = [ground.x, ground.z, ground.y, ground.face].map(sums);
  const [left, top] = ground.origin;
  const spots = middle.flatMap(({ x, z, h }) => [-12, -8, -4, 0, 4, 8, 12].map((side) => [x + side * Math.cos(h) - left, z + side * Math.sin(h) - top]));
  let highest = -Infinity;
  for (let i = 0; i < face.length; i += 3) {
    const [a, b, c] = [face[i], face[i + 1], face[i + 2]];
    const det = (x[b] - x[a]) * (z[c] - z[a]) - (x[c] - x[a]) * (z[b] - z[a]);
    const [west, east, north, south] = [Math.min(x[a], x[b], x[c]), Math.max(x[a], x[b], x[c]), Math.min(z[a], z[b], z[c]), Math.max(z[a], z[b], z[c])];
    for (const [px, pz] of spots) {
      if (px < west || px > east || pz < north || pz > south) continue;
      const v = ((px - x[a]) * (z[c] - z[a]) - (x[c] - x[a]) * (pz - z[a])) / det,
        w = ((x[b] - x[a]) * (pz - z[a]) - (px - x[a]) * (z[b] - z[a])) / det;
      if (v >= 0 && w >= 0 && v + w <= 1) highest = Math.max(highest, (y[a] + v * (y[b] - y[a]) + w * (y[c] - y[a])) / 20);
    }
  }
  expect(highest).toBeLessThan(-0.02);
});

test("nothing that is built stands between the barriers", () => {
  const mason = lay({ ...town, ...ground });
  const corners = [...mason.faces.flatMap(({ corners }) => corners), ...mason.tubes.flatMap(([a, b]) => [a, b])];
  // the bridge leaves nine metres of air over the road, and six at the barriers.
  const inside = corners.filter(([x, y, z]) => y < 5.8 && away(x, z) < BARRIER);
  expect(inside.slice(0, 5)).toEqual([]);
});

test("plants and people stay behind the barriers", () => {
  expect(garden.filter(([x, , z]) => away(x, z) < BARRIER + 1)).toEqual([]);
  const rows = people({ stand: [0], sit: [1], walk: [2], fans: [3] }, town.quay);
  expect(rows.length).toBeGreaterThan(500);
  // who stands on the bridge is over the road.
  expect(rows.filter(([x, y, z]) => y < 8 && away(x, z) < BARRIER + 0.4)).toEqual([]);
});
