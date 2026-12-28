import { describe, expect, test } from "bun:test";
import { playback, recorder } from "../deck/recording.js";
import { bestRun, raceBook, recordKey } from "../deck/runs.js";
import { gap, time } from "../deck/timing.js";
import { maxRunBytes, pack, unpack } from "../deck/archive.js";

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

  test("repeated rewinds replace the discarded laps, rivals and peak speed in the saved ghost", () => {
    function field(t, s, other, overrides) {
      const state = frame(t, s, { trial: false, physics: 2, aids: "off", manual: true, ...overrides });
      state.cars.push({ ...state.cars[0], s: other });
      return state;
    }
    const discarded = field(12, 160, 140, { aids: "standard", manual: false });
    discarded.cars[0].speed = 80;
    const { run, frames } = record([
      field(0, 0, -5),
      field(5, 50, 45),
      discarded,
      field(9, 110, 100, { rewinding: true }),
      field(7, 70, 65),
      field(11, 130, 125),
      // the next rewind lands on an existing sample without showing the way back.
      field(7, 70, 65),
      field(11, 85, 90, { place: 2 }),
      field(21, 200, 195),
    ]);
    expect(run).toMatchObject({ recorded: true, peak: 36, aids: "off", manual: true });
    const saved = unpack(pack(run, frames));
    const drive = playback(saved.run, saved.frames);
    expect(drive.at(5).cars[0].s).toBe(50);
    expect(drive.at(11).place).toBe(2);
    expect(drive.at(11).cars.map((car) => car.s)).toEqual([85, 90]);
    expect(drive.timeAt(85)).toBe(11);
    expect(drive.compare(11, 85).seconds).toBe(0);
  });

  test("rewinding to the start keeps a single grid frame and the new launch", () => {
    const { run, frames } = record([frame(0, 0), frame(2, 40), frame(0, 0), frame(2, 10), frame(21, 200)]);
    const drive = playback(run, frames);
    expect(drive.at(0).cars[0].s).toBe(0);
    expect(drive.timeAt(10)).toBe(2);
  });

  // a race of so many cars, with a picture of it sixty times in a second.
  const race = (count, seconds, place = count) =>
    Array.from({ length: seconds * 60 + 1 }, (_, i) => {
      const t = i / 60, one = frame(t, 0, { trial: false, place });
      one.cars = Array.from({ length: count }, (_, k) => ({ ...one.cars[0], s: (200 * t) / seconds - k, speed: 40 + Math.sin(t + k) }));
      return one;
    });

  test("twenty cars come back from the archive where they were, and a long race still fits in it", () => {
    const { run, frames } = record(race(20, 60));
    expect(run).toMatchObject({ drivers: 20, start: 20, place: 20 });
    const again = unpack(pack({ ...run, circuit: "spa", sectors: [10, 10, 10, 10, 10, 10] }, frames));
    const drive = playback(again.run, again.frames);
    for (const t of [0, 0.31, 29.97, 60]) {
      const { cars } = drive.at(t);
      expect(cars).toHaveLength(20);
      cars.forEach((car, k) => expect(car.s).toBeCloseTo((200 * t) / 60 - k, 1));
    }
    expect(drive.at(30, true).cars).toHaveLength(1);
    const long = record(race(20, 900));
    expect(long.frames.byteLength).toBeLessThan(maxRunBytes);
    expect(playback(long.run, long.frames).at(450).cars[19].s).toBeCloseTo(81, 0);
  });

  test("a race from before the choice of the grid still plays, with its four cars in one row", () => {
    const { frames, run } = record(race(4, 20));
    const old = playback(run, frames), wide = 2 + 4 * 19;
    const rows = [0, 10, 20].flatMap((t) => {
      const { cars, place } = old.at(t);
      const names = ["s", "offset", "h", "speed", "lateral", "hits", "gear", "wheel", "brake", "ax", "ay", "yaw", "rearSlip", "impact", "throttle", "rpm", "kerb", "gravel", "slip"];
      return [t, place, ...cars.flatMap((car) => names.map((name) => car[name] ?? 0))];
    });
    expect(rows).toHaveLength(3 * wide);
    const { drivers, start, poses, ...before } = run;
    const drive = playback(before, Float32Array.from(rows));
    expect(drive.at(5).cars).toHaveLength(4);
    expect(drive.at(5).place).toBe(4);
    expect(drive.at(5).cars[0].s).toBeCloseTo(50);
  });

  test("each place on the grid has its own best time", () => {
    const { run } = record(race(20, 20));
    const quick = { ...run, time: 10, drivers: 4, start: undefined };
    expect(bestRun([quick, run], run)).toBe(run);
    expect(bestRun([quick, run], { ...run, start: 4 })).toBe(quick);
    expect(recordKey("spa", { ...run, start: 4 })).toBe(recordKey("spa", quick));
    expect(recordKey("spa", run)).not.toBe(recordKey("spa", quick));
  });

  test("a recovery and rewind save the final drive without setting a best or a ghost", () => {
    const assisted = { assisted: true };
    const result = record([
      frame(0, 0), frame(3, 30), frame(5, 50, assisted), frame(10, 120, assisted),
      frame(8, 80, { ...assisted, rewinding: true }), frame(5, 50, assisted),
      frame(10, 90, assisted), frame(21, 200, assisted),
    ]);
    const { run, frames } = unpack(pack(result.run, result.frames));
    expect(run).toMatchObject({ assisted: true, recorded: true });
    expect(bestRun([run], run, false)).toBeUndefined();
    expect(bestRun([run], run)).toBeUndefined();
    const drive = playback(run, frames);
    expect(drive.at(3).cars[0].s).toBe(30);
    expect(drive.at(10).cars[0].s).toBe(90);
    expect(drive.at(run.time).cars[0].s).toBe(200);
  });

  test("a demo takeover includes the grid and the part driven automatically", () => {
    const { run, frames } = record([
      frame(0, -5, { auto: true }), frame(5, 60, { auto: true, assisted: true }),
      frame(8, 78, { assisted: true }), frame(21, 200, { assisted: true }),
    ]);
    const drive = playback(run, frames);
    expect(drive.at(0).cars[0].s).toBe(-5);
    expect(drive.at(5).cars[0].s).toBe(60);
    expect(drive.at(8).cars[0].s).toBe(78);
  });

  test("an interrupted recording without a start keeps only the result", () => {
    const { run, frames } = record([frame(1, 2), frame(21, 200)]);
    expect(run.recorded).toBe(false);
    expect(run.sectors).toHaveLength(6);
    expect(() => playback(run, frames)).toThrow();
    expect(() => playback(run, new Float32Array([0, 1, 2]))).toThrow();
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
