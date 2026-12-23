import { describe, expect, test } from "bun:test";
import { pack, unpack } from "../deck/archive.js";
import { playback, recorder } from "../deck/recording.js";
import { bestRun, raceBook } from "../deck/runs.js";
import { gap, time } from "../deck/timing.js";

const track = { length: 100 };
const frame = (t, s, overrides = {}) => ({
  phase: t ? "racing" : "grid",
  time: t,
  circuit: "aurelia",
  formula: true,
  trial: true,
  assisted: false,
  place: 1,
  sectors: [],
  cars: [
    {
      s,
      offset: t * 0.1,
      h: 0,
      speed: 10,
      lateral: 0,
      hits: 0,
      gear: 3,
      wheel: 0,
      brake: 0,
      ax: 0,
      ay: 0,
      yaw: 0,
      rearSlip: 0,
      impact: 0,
      throttle: 0,
      rpm: 3000,
      kerb: 0,
      gravel: 0,
      slip: 0,
    },
  ],
  ...overrides,
});

function record(states) {
  const capture = recorder();
  const finish = { ...states.at(-1), phase: "finished", sectors: [1, 2, 3, 4, 5, 6] };
  for (const state of states.slice(0, -1)) capture.sample(state);
  capture.sample(finish);
  return capture.finish(finish, track);
}

describe("recording", () => {
  test("a long stop costs two poses and the launch delay is preserved", () => {
    const idle = { ...frame(0, 0).cars[0], speed: 0 };
    const waiting = Array.from({ length: 501 }, (_, i) => frame(i, 0, { cars: [idle] }));
    const { run, frames } = record([...waiting, frame(520, 200)]);
    expect(frames.length).toBe(record([waiting[0], waiting.at(-1), frame(520, 200)]).frames.length);
    const drive = playback(run, frames);
    expect(drive.at(499).cars[0].s).toBe(0);
    expect(drive.compare(499, 0).seconds).toBe(0);
    expect(drive.compare(505, 0).seconds).toBe(5);
    expect(drive.timeAt(10)).toBe(501);
    const invalid = frames.slice();
    invalid[2] = NaN;
    expect(() => playback(run, invalid)).toThrow();
  });
  test("separate playback by elapsed time from the gap at the same point of each lap", () => {
    const { run, frames } = record([frame(0, -15), frame(2, 0), frame(10, 100), frame(23, 200.2)]);
    const drive = playback(run, frames);
    expect(drive.at(0).cars[0].s).toBe(-15);
    expect(drive.at(6).cars[0].s).toBe(50);
    expect(drive.at(6).cars[0].offset).toBeCloseTo(0.6, 5);
    expect(drive.timeAt(50)).toBeCloseTo(6);
    expect(drive.timeAt(150)).toBeCloseTo(16.5);
    expect(drive.timeAt(201)).toBe(23);
    expect(drive.compare(25, 200)).toEqual({ ghost: null, seconds: 2 });
    expect(drive.at(25).cars[0].s).toBe(200);
    expect(gap(15.5 - drive.timeAt(150))).toEqual({ label: "Ahead", value: "−1.00" });
    expect(gap(17.5 - drive.timeAt(150))).toEqual({ label: "Behind", value: "+1.00" });
    expect(gap(-0.002).label).toBe("Level");
    expect(time(59.9998)).toBe("1:00.000");
  });

  test("pausing, waiting, reversing and re-crossing never rewind the timing reference", () => {
    const { run, frames } = record([
      frame(0, 0),
      frame(1, 20),
      frame(1, 70, { paused: true }),
      frame(2, 20),
      frame(3, 10),
      frame(4, 20),
      frame(5, 30),
      frame(20, 200),
    ]);
    const drive = playback(run, frames);
    expect(drive.at(1.5).cars[0].s).toBe(20);
    expect(drive.at(3).cars[0].s).toBe(10);
    expect(drive.timeAt(15)).toBeCloseTo(0.75);
    expect(drive.timeAt(20)).toBe(1);
    expect(drive.timeAt(25)).toBeCloseTo(4.5);
  });

  test("heading takes the short arc and the recorded field stays separate from the ghost", () => {
    const grid = frame(0, -15, { trial: false, place: 4 });
    const finish = frame(20, 200, { trial: false, place: 2 });
    for (const state of [grid, finish]) {
      const driver = state.cars[0];
      driver.h = state === grid ? Math.PI - 0.1 : -Math.PI + 0.1;
      for (let i = 1; i <= 3; i++) state.cars.push({ ...driver, s: driver.s + i * 5 });
    }
    const { run, frames } = record([grid, finish]);
    const drive = playback(run, frames);
    expect(drive.at(0).place).toBe(4);
    expect(drive.at(20).place).toBe(2);
    expect(drive.at(10).cars).toHaveLength(4);
    expect(drive.at(10, true).cars).toHaveLength(1);
    expect(drive.at(10).cars[3].s).toBeCloseTo(107.5);
    expect(drive.at(10).cars[0].h).toBeCloseTo(Math.PI);
  });

  test("a drive without its beginning keeps only results", () => {
    for (const start of [frame(0, 0, { auto: true }), frame(1, 2)]) {
      expect(record([start, frame(20, 200)]).run.recorded).toBe(false);
    }
    // taken over from a demo: assisted, and nobody recorded the start.
    const late = record([frame(0, 0, { auto: true }), frame(1, 2, { assisted: true }), frame(20, 200, { assisted: true })]);
    expect(late.run.recorded).toBe(false);
    expect(late.run.sectors).toHaveLength(6);
    expect(() => playback(late.run, null)).toThrow();
    expect(() => playback(late.run, new Float32Array([0, 1, 2]))).toThrow();
  });

  test("a recovery keeps the whole drive but never a record or a ghost", () => {
    const { run, frames } = record([frame(0, 0), frame(5, 50), frame(6, 50, { assisted: true }), frame(20, 200, { assisted: true })]);
    expect([run.recorded, run.assisted]).toEqual([true, true]);
    const drive = playback(run, frames);
    expect(drive.at(6).cars[0].s).toBe(50);
    expect(drive.timeAt(125)).toBeCloseTo(13);
    expect(bestRun([run], run)).toBeUndefined();
    const saved = unpack(pack({ ...run, length: 100, hits: 0, peak: 36, time: 21 }, frames));
    expect(saved.run).toMatchObject({ recorded: true, assisted: true });
    expect(saved.frames).toEqual(frames);
  });

  test("the quickest recorded matching session wins even after a slower finish", () => {
    const { run } = record([frame(0, 0), frame(20, 200)]);
    const others = [
      { formula: false },
      { trial: false },
      { circuit: "spa" },
      { length: 101 },
      { assisted: true },
      { recorded: false },
    ].map((fields) => ({ ...run, time: 10, ...fields }));
    expect(bestRun(others, run)).toBeUndefined();
    expect(bestRun([{ ...run, time: 21 }, ...others, run], run)).toBe(run);
  });

  test("without indexeddb a failed save is explicit and remains playable in this session", async () => {
    const result = record([frame(0, 0), frame(20, 200)]);
    const book = raceBook();
    expect(await book.save(result)).toBe(false);
    expect(book.temporary(result.run)).toBe(true);
    expect(book.runs).toHaveLength(1);
    expect(await book.read(result.run)).toBe(result.frames);
  });
});
