import { describe, expect, test } from "bun:test";
import { pace, version } from "../deck/pace.js";
import { drive } from "../deck/reference.js";
import { fetchRoad } from "../deck/roads.js";
import { physics } from "../deck/grid.js";
import { vehicles } from "../deck/models.js";
import { places, quickest, rival, sections, split, startsOn, standings, stretch, target, turnsIn } from "../deck/standings.js";
import { circuit, circuits, surveyed } from "../deck/track.js";
import { measure } from "./pace.mjs";

await Promise.all(circuits.map(({ key }) => surveyed(key)));
const spa = circuit("spa");
let count = 0;
const run = (sectors, rest = {}) => ({
  id: "run-" + count++,
  date: count,
  circuit: "spa",
  model: "mcqueen",
  formula: false,
  trial: true,
  assisted: false,
  recorded: true,
  physics,
  length: spa.length,
  sectors,
  time: sectors.reduce((a, b) => a + b, 0),
  ...rest,
});
const board = (runs, options) => standings(runs, spa, { section: "race", ...options });

describe("leaderboard", () => {
  // a better first sector on a slower second lap still counts for that sector.
  const mixed = run([50, 80, 45, 40, 90, 44]);
  test("a run brings its best lap and its best sectors, each with the lap it came from", () => {
    expect(quickest(mixed)).toBe(1);
    expect(split(mixed, "race")).toEqual({ time: 349, lap: 1 });
    expect(split(mixed, "lap")).toEqual({ time: 174, lap: 1 });
    expect(split(mixed, "s1")).toEqual({ time: 40, lap: 1 });
    expect(split(mixed, "s2")).toEqual({ time: 80, lap: 0 });
    expect(split(mixed, "s3")).toEqual({ time: 44, lap: 1 });
    expect(split({ time: 300 }, "race").time).toBe(300);
    expect(split({ time: 300 }, "s1")).toBeUndefined();
  });

  test("the full board has every reference lap and one line for each car you drove", () => {
    const quick = run([1, 1, 1, 1, 1, 1]);
    const slow = run([60, 99, 60, 60, 99, 60]);
    const other = run([2, 2, 2, 2, 2, 2], { model: "sally" });
    const { rows } = board([slow, quick, other]);
    // cars with equal reference times share one line.
    const references = rows.filter((row) => row.reference);
    expect(references.flatMap((row) => row.models).sort()).toEqual(vehicles.map(({ id }) => id).sort());
    expect(references).toHaveLength(new Set(Object.values(pace.spa).map(String)).size);
    expect(rows.slice(0, 2).map((row) => row.run)).toEqual([quick, other]);
    expect(rows.map((row) => row.place)).toEqual(rows.map((_, i) => i + 1));
    expect(rows[1].gap).toBe(6);
    expect(rows.every((row, i) => !i || row.time >= rows[i - 1].time)).toBe(true);
  });

  test("one car shows every attempt beside its own reference lap", () => {
    const { rows } = board([mixed, run([50, 80, 45, 40, 90, 44]), run([1, 1, 1, 1, 1, 1], { model: "sally" })], { car: "mcqueen" });
    expect(rows).toHaveLength(3);
    expect(rows.filter((row) => row.reference)).toHaveLength(1);
    // the two equal times share a place.
    expect(rows.filter((row) => row.run).map((row) => row.place)).toEqual([2, 2]);
  });

  test("circuits, sessions, recoveries and older cars never mix, and the board says what it left out", () => {
    const runs = [
      mixed,
      run([1, 1, 1, 1, 1, 1], { circuit: "aurelia" }),
      run([2, 2, 2, 2, 2, 2], { assisted: true }),
      run([3, 3, 3, 3, 3, 3], { physics: undefined }),
      run([4, 4, 4, 4, 4, 4], { trial: false }),
      run([5, 5, 5, 5, 5, 5], { trial: false, online: true }),
    ];
    const mine = (session) => board(runs, { car: "mcqueen", session }).rows.filter((row) => row.run).map((row) => row.time);
    expect(mine("")).toEqual([24, 30, 349]);
    expect(mine("Time trial")).toEqual([349]);
    expect(mine("Race")).toEqual([24]);
    expect(mine("Multiplayer")).toEqual([30]);
    expect(board(runs).left).toEqual({ assisted: 1, earlier: 1, whole: 0 });
  });

  test("races from different places on the grid can be compared alone, and count together", () => {
    const race = (start, time) => run([time, 80, 45, 50, 81, 45], { trial: false, start });
    const runs = [race(20, 60), race(20, 58), race(1, 51), race(undefined, 53), mixed];
    const mine = (session) => board(runs, { car: "mcqueen", session }).rows.filter((row) => row.run).map((row) => row.run);
    expect(startsOn(runs, spa)).toEqual([1, 4, 20]);
    expect(mine("Race:20")).toEqual([runs[1], runs[0]]);
    expect(mine("Race:4")).toEqual([runs[3]]);
    expect(mine("Race")).toHaveLength(4);
    // the finish compares a whole race with the same start only, and a lap with every lap.
    const list = places(runs, runs[0], spa);
    expect(list.map(({ id }) => id)).toEqual(sections.map(({ id }) => id));
    expect(list[0]).toMatchObject({ of: 3 });
    expect(list[1]).toMatchObject({ of: 6 });
    expect(places(runs, run([1, 1, 1, 1, 1, 1], { assisted: true }), spa)).toEqual([]);
  });

  test("an old result without sectors has a race time, and the other boards say that it is missing", () => {
    const old = run([50, 80, 45, 50, 80, 45], { sectors: undefined, time: 350 });
    expect(board([old], { car: "mcqueen" }).rows).toHaveLength(2);
    expect(board([old], { car: "mcqueen", section: "s1" })).toMatchObject({ rows: [{ reference: true }], left: { whole: 1 } });
  });

  test("a full race only meets the same distance, and a lap or a sector counts from every distance", () => {
    const one = run([50, 80, 45], { laps: 1 });
    const five = run(Array.from({ length: 15 }, (_, i) => [41, 81, 45][i % 3] + (i === 12 ? -5 : 0)), { laps: 5 });
    const mine = (options) => board([mixed, one, five], { car: "mcqueen", ...options }).rows.filter((row) => row.run).map((row) => row.run);
    expect(mine({})).toEqual([mixed]);
    expect(mine({ laps: 1 })).toEqual([one]);
    expect(mine({ laps: 5 })).toEqual([five]);
    expect(mine({ laps: 3 })).toEqual([]);
    expect(split(five, "lap")).toEqual({ time: 162, lap: 4 });
    expect(mine({ section: "s1" })).toEqual([five, mixed, one]);
  });

  test("a lap to chase is faster, recorded, clean and from the same event", () => {
    const best = run([40, 70, 40, 40, 70, 40]);
    const wrong = [{ assisted: true }, { recorded: false }, { model: "sally" }, { trial: false }].map((rest) => run([1, 1, 1, 1, 1, 1], rest));
    expect(rival([mixed, best, ...wrong], mixed)).toBe(best);
    expect(rival([mixed, best, ...wrong], best)).toBeUndefined();
  });

  test("three sectors cover each circuit once", () => {
    for (const track of circuits) {
      const ends = ["s1", "s2", "s3"].map((id) => stretch(track, id));
      expect(ends[0][0]).toBe(0);
      expect(ends[1][0]).toBe(ends[0][1]);
      expect(ends[2][0]).toBe(ends[1][1]);
      expect(ends[2][1]).toBe(track.length);
      const parts = ["s1", "s2", "s3"].flatMap((id) => turnsIn(track, id));
      expect(parts).toEqual(turnsIn(track, "lap"));
      expect(parts.length).toBeGreaterThan(9);
    }
  });
});

describe("reference times", () => {
  test("every car has one for every circuit", () => {
    expect(version).toBe(physics);
    for (const { key } of circuits) {
      expect(Object.keys(pace[key])).toEqual(vehicles.map(({ id }) => id));
      expect(target(key, "mcqueen").sectors).toHaveLength(6);
    }
  });
  test("a longer race repeats the flying lap", () => {
    const [first, second] = [target("spa", "mcqueen", 1), target("spa", "mcqueen", 5)];
    expect(first.sectors).toEqual(pace.spa.mcqueen.slice(0, 3));
    expect(second.sectors).toHaveLength(15);
    expect(second.sectors.slice(-3)).toEqual(pace.spa.mcqueen.slice(3));
  });
  test("a simulated race over five laps ends close to its target", async () => {
    const wasm = await WebAssembly.compile(await Bun.file(new URL("../deck/grid.wasm", import.meta.url)).arrayBuffer());
    const lap = drive(wasm, await fetchRoad("aurelia"), "aurelia", "mcqueen", { laps: 5 });
    let done;
    while (!done) done = lap.run(1000);
    expect(Math.abs(done.run.time - target("aurelia", "mcqueen", 5).time)).toBeLessThan(1);
  }, 60000);
  // a changed car, circuit or driver moves these. run bun tools/pace.mjs then.
  test("the saved times are what the simulation drives", async () => expect(await measure()).toEqual(pace), 120000);
});
