import { expect, test } from "bun:test";
import { between } from "../deck/between.js";
import { readFrame } from "../deck/chassis.js";
import { fetchRoad } from "../deck/roads.js";
import { soloGame } from "../deck/solo.js";
import { position, surveyed } from "../deck/track.js";

const wasm = await WebAssembly.compile(await Bun.file("deck/grid.wasm").arrayBuffer());
const spa = await surveyed("spa");
const road = await fetchRoad("spa");

// one demonstration drive, seen by a screen of its own rate from the start to the first corner.
function watch(hz, seconds, jitter = 0) {
  const game = soloGame(wasm), at = between(), seen = [];
  game.launch(road, { model: "gt3", trial: true }, true);
  let seed = 11;
  for (let i = 0; i < seconds * hz; i++) {
    seed = (seed * 48271) % 2147483647;
    const dt = (1 + jitter * (seed / 2147483647 - 0.5)) / hz;
    game.advance(dt, [0, 0]);
    const raw = readFrame(game.frame);
    const { state } = at(raw, null, dt, spa);
    const place = (car) => position(spa, car.s, car.offset);
    seen.push({ dt, time: raw.time, speed: Math.hypot(raw.cars[0].speed, raw.cars[0].lateral), raw: place(raw.cars[0]), car: place(state.cars[0]), phase: raw.phase });
  }
  return seen;
}
const metres = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// how far the metres of each picture stray from its speed times its duration.
function uneven(seen, key) {
  let sum = 0, count = 0;
  for (let i = 1; i < seen.length; i++) {
    const { speed, dt, phase } = seen[i];
    if (phase !== "racing" || speed < 12) continue;
    sum += (metres(seen[i][key], seen[i - 1][key]) / (dt * speed) - 1) ** 2;
    count++;
  }
  return Math.sqrt(sum / count);
}

test("the picture moves evenly on every screen", () => {
  for (const hz of [75, 90, 120, 144]) {
    const seen = watch(hz, 14);
    expect(uneven(seen, "raw")).toBeGreaterThan(0.4);
    expect(uneven(seen, "car")).toBeLessThan(0.02);
  }
  expect(uneven(watch(60, 14, 0.3), "car")).toBeLessThan(0.08);
});

test("a carried car stays on the path of the simulation", () => {
  const seen = watch(240, 14);
  // the places of the ticks, and the straight line between two of them.
  const ticks = seen.filter((one, i) => one.time !== seen[i - 1]?.time);
  for (const { car, raw, speed } of seen) {
    if (speed < 12) continue;
    expect(metres(car, raw)).toBeLessThan(0.034 * speed);
    const near = ticks.filter((tick) => metres(tick.raw, car) < speed / 30);
    let stray = Infinity;
    for (let i = 1; i < near.length; i++) {
      const a = near[i - 1].raw, b = near[i].raw, long = metres(a, b);
      stray = Math.min(stray, Math.abs((b.x - a.x) * (car.z - a.z) - (b.z - a.z) * (car.x - a.x)) / long);
    }
    if (near.length > 1) expect(stray).toBeLessThan(0.012);
  }
});

test("a pause holds the picture and a restart does not slide it", () => {
  const at = between();
  const car = { s: 500, offset: 0, h: spa.at(500).h, speed: 60, lateral: 0, yaw: 0 };
  const show = (time, extra) => at({ phase: "racing", time, cars: [car], ...extra }, null, 1 / 120, spa).state.cars[0].s;
  for (let i = 0; i < 40; i++) show(8 + Math.floor(i / 2) / 60);
  const moving = show(8 + 20 / 60);
  expect(moving).toBeGreaterThan(500);
  const held = show(8 + 20 / 60, { paused: true });
  expect(Math.abs(held - moving)).toBeLessThan(1e-9);
  expect(show(8 + 20 / 60, { paused: true })).toBe(held);
  expect(show(0, { phase: "grid" })).toBe(500);
});
