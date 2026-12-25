import { expect, test } from "bun:test";
import { masonry } from "../deck/circuits/blocks.js";

const plan = [[0, 0], [16, 0], [16, 10], [0, 10]];
const houses = [
  { plan, base: 2, top: 22, style: "terrace", shops: true, detail: true },
  { plan: plan.map(([x, z]) => [x + 400, z]).reverse(), base: 0, top: 9, style: "epoque" },
];

test("a house looks outwards whichever way its plan runs", async () => {
  const { shape, patches } = await masonry(houses);
  const { position, normal } = shape.attributes, index = shape.index.array;
  expect(patches.length).toBe(2);
  expect(patches.reduce((sum, { count }) => sum + count, 0)).toBe(index.length);
  for (const [n, middle] of [8, 408].entries()) {
    const { start, count } = patches[n];
    let area = 0;
    for (let i = start; i < start + count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((axis) => position.array[3 * index[i + k] + axis]));
      const u = b.map((v, k) => v - a[k]), v = c.map((w, k) => w - a[k]);
      const way = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      // the front of each face agrees with the light that falls on it, but the cloth of an awning has two sides.
      const told = [0, 1, 2].map((axis) => normal.getComponent(index[i], axis));
      const agrees = way.reduce((sum, w, k) => sum + w * told[k], 0);
      if (told[1] < 0.8 || told[1] > 0.95) expect(agrees).toBeGreaterThan(0);
      // the closed walls hold the whole volume of the house.
      if (told[1] === 0 && Math.max(a[1], b[1], c[1]) <= houses[n].top + 0.01) area += ((a[0] - middle) * way[0] + (a[2] - 5) * way[2]) / 4;
    }
    const { base, top } = houses[n];
    expect(area).toBeGreaterThan(16 * 10 * (top - base) * 0.98);
  }
});
