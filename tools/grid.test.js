import { describe, expect, test } from "bun:test";
import { acknowledged, courses, grid, ranking } from "../deck/grid.js";
import { pack, unpack } from "../deck/archive.js";
import { restore, backup } from "../deck/sync.js";
import { raceBook } from "../deck/runs.js";

const wasm = await WebAssembly.compile(await Bun.file("deck/grid.wasm").arrayBuffer());

describe("network physics", () => {
  for (const course of courses) {
    for (const formula of [true, false]) {
      test(course + (formula ? " formula" : " gt") + " restores the entire field, including contact", () => {
        const room = grid(wasm, course, formula, 4);
        const browser = grid(wasm, course, formula, 4);
        const launch = room.snapshot();
        expect(launch[0]).toBe(-180);
        expect(ranking(launch).map(r => r.slot)).toEqual([0, 1, 2, 3]);
        room.control(2, 7, 0, 1, false);
        room.control(1, 4, 0, 0.7, false);
        const green = room.snapshot(180);
        expect(green[2]).toBe(launch[2]);
        expect(acknowledged(green, 2)).toBe(7);
        for (let i = 0; i < 32; i++) {
          browser.restore(room.snapshot());
          expect(browser.snapshot(5)).toEqual(room.snapshot(5));
        }
        const field = room.state(2);
        expect(field.cars.map(car => car.slot)).toEqual([2, 0, 1, 3]);
        expect(field.cars[0].hits).toBeGreaterThan(0);
        expect(field.cars[1].hits).toBeGreaterThan(0);
        expect(field.cars[1].speed).toBeGreaterThan(1);
        expect(field.guide).toHaveLength(48);
        expect(room.state(1).cars[0]).toEqual(field.cars[2]);
        browser.restore(green);
        browser.retire(0);
        const retired = browser.snapshot(160);
        expect(ranking(retired).at(-1).slot).toBe(0);
        const clear = browser.state(2);
        expect(clear.cars[0].hits).toBe(0);
        expect(clear.cars[0].s).toBeGreaterThan(field.cars[0].s + 5);
      });
    }
  }

  test("finish order uses actual line crossings and split clocks stay independent", () => {
    const sim = grid(wasm, "spa", true, 2);
    const start = sim.snapshot(180);
    for (const base of [2, 37]) {
      start[base] = 14008 - (base === 2 ? 4 : 2);
      start[base + 2] = 40;
      start.set([33, 83, 114, 146, 197], base + 29);
    }
    start[0] = 228 * 60;
    sim.restore(start);
    const finish = sim.snapshot(9);
    expect(ranking(finish).map(r => r.slot)).toEqual([1, 0]);
    expect(sim.state(0).sectors).toHaveLength(6);
    expect(sim.state(1).time).toBeLessThan(sim.state(0).time);
    expect(sim.state(1).place).toEqual(1);
    expect(sim.state(0).time).toBeCloseTo(228.1, 2);
    expect(sim.state(1).phase).toEqual("finished");
    const time = sim.state(0).time;
    sim.step(60);
    expect(sim.state(0).time).toBe(time);
  });
});

test("backup restores result metadata, preserves legacy times and does not duplicate a second import", async () => {
  const result = {
    id: "abc-1", date: 123, place: 2, hits: 0, peak: 234, trial: false, circuit: "aurelia",
    formula: false, assisted: false, length: 2401.64, time: 120, sectors: Array(6).fill(20),
    recorded: false, online: true, drivers: 2, slot: 1,
  };
  const book = raceBook();
  await book.save({ run: result });
  const legacy = { ...result, legacy: true, id: "exact-racing:aurelia2:0:0:102", online: false };
  await book.save({ run: legacy });
  const fresh = raceBook();
  await fresh.ready;
  const file = await backup(book);
  expect(await restore(fresh, file)).toBe(2);
  expect(await restore(fresh, file)).toBe(0);
  expect(fresh.runs[0]).toEqual(result);
  expect(fresh.runs[1].date).toBeNull();
  const bytes = pack({ ...result, recorded: true }, new Float32Array([1, 2, 3]));
  expect(unpack(bytes).frames).toEqual(new Float32Array([1, 2, 3]));
  expect(() => unpack(bytes.slice(0, 8))).toThrow();
  expect(() => pack({ ...result, place: "<button>" })).toThrow();
  expect(() => pack({ ...result, slot: 2 })).toThrow();
});
