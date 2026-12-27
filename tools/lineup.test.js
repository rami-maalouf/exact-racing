import { expect, test } from "bun:test";
import { standing, teamOf, constructors, constructorAt, selectTeam, most } from "../deck/lineup.js";
import { driverSetup } from "../deck/setup.js";
import { soloGame } from "../deck/solo.js";
import { road } from "../deck/roads.js";
import { surveyed } from "../deck/track.js";

const wasm = new WebAssembly.Module(await Bun.file(import.meta.dir + "/../deck/grid.wasm").arrayBuffer());
await surveyed("spa");

test("the garage shows the grid that the simulation lines up", () => {
  const solo = soloGame(wasm);
  for (const [cars, place] of [[20, 20], [20, 1], [20, 10], [7, 7], [7, 3], [2, 1], [2, 2]]) {
    solo.launch(road("spa"), { model: "gt3", trial: false, grid: { cars, place } });
    const state = JSON.parse(solo.frame);
    const front = state.cars.map((car, i) => ({ i, s: car.s })).sort((a, b) => b.s - a.s).map(({ i }) => i);
    expect(front).toEqual(standing(cars, place));
    expect(state.place).toBe(place);
    // two of one team never stand further apart than one row.
    for (let i = 0; i + 1 < cars; i += 2) expect(Math.abs(front.indexOf(i) - front.indexOf(i + 1))).toBeLessThan(3);
    expect(teamOf(0)).toBe(teamOf(1));
  }
});

test("the chosen grid stays between visits, and nonsense gives the usual one", () => {
  const disk = new Map();
  const storage = { getItem: (key) => disk.get(key) ?? null, setItem: (key, value) => disk.set(key, value) };
  const setup = driverSetup(storage);
  expect(setup).toMatchObject({ drivers: 20, start: 0 });
  setup.addCars(1);
  expect(setup.drivers).toBe(20);
  setup.moveStart(-1);
  expect(setup.start).toBe(19);
  // the last place stays the last one, whoever comes or goes.
  setup.moveStart(1);
  expect(setup.start).toBe(0);
  for (let i = 0; i < 30; i++) setup.addCars(-1);
  expect(setup.drivers).toBe(2);
  for (let i = 0; i < 3; i++) setup.moveStart(-1);
  expect(driverSetup(storage)).toMatchObject({ drivers: 2, start: 1 });
  for (const grid of [{ drivers: 21 }, { drivers: "many", start: 40 }, { drivers: 1.5, start: -1 }]) {
    disk.set("exact-racing:setup", JSON.stringify(grid));
    expect(driverSetup(storage)).toMatchObject({ drivers: 20, start: 0 });
  }
});

test("each Formula selection leads a unique grid of numbered pairs", () => {
  const original = constructorAt(0);
  try {
    for (const team of constructors) {
      selectTeam(team);
      const grid = Array.from({ length: most }, (_, i) => constructorAt(teamOf(i)));
      expect(grid[0]).toBe(team);
      expect(new Set(grid).size).toBe(most / 2);
      expect(new Set(grid.map((entry, i) => entry.numbers[i % 2])).size).toBe(most);
    }
  } finally {
    selectTeam(original);
  }
});
