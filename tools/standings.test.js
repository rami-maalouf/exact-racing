import { describe, expect, test } from "bun:test";
import { pace, version } from "../deck/pace.js";
import { physics } from "../deck/grid.js";
import { vehicles } from "../deck/models.js";
import { places, quickest, rival, sections, split, standings, stretch, target, turnsIn } from "../deck/standings.js";
import { circuit, circuits } from "../deck/track.js";
import { sectors as simulate } from "./pace.mjs";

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
    expect(rows).toHaveLength(vehicles.length + 2);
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
    expect(board(runs).left).toEqual({ assisted: 1, earlier: 1 });
    expect(places(runs, runs[2], spa)).toEqual([]);
    expect(places(runs, runs[3], spa)).toEqual([]);
  });

  test("a finished run learns its place in every section", () => {
    const list = places([mixed, run([39, 95, 50, 50, 95, 50])], mixed, spa);
    expect(list.map(({ id }) => id)).toEqual(sections.map(({ id }) => id));
    // the other run holds a better first sector and nothing else.
    expect(list.find(({ id }) => id === "s1")).toMatchObject({ place: 2, of: 3, gap: 1 });
    expect(list.find(({ id }) => id === "lap").place).toBe(2);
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
  // a changed car, circuit or driver moves these. run bun tools/pace.mjs then.
  for (const { key } of circuits) {
    test(`the saved times are what the simulation drives at ${key}`, async () => {
      for (const { id } of vehicles) expect({ id, sectors: await simulate(key, id) }).toEqual({ id, sectors: pace[key][id] });
    }, 60000);
  }
});
