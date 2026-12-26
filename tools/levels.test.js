import { expect, test } from "bun:test";
import { pack, unpack } from "../deck/archive.js";
import { readFrame } from "../deck/chassis.js";
import { levels, nextLevel, usualLevel } from "../deck/levels.js";
import { recorder } from "../deck/recording.js";
import { road } from "../deck/roads.js";
import { bestRun } from "../deck/runs.js";
import { driverSetup } from "../deck/setup.js";
import { soloGame } from "../deck/solo.js";
import { circuit, surveyed } from "../deck/track.js";

const wasm = await WebAssembly.compile(await Bun.file("deck/grid.wasm").arrayBuffer());
const track = circuit("aurelia");
await surveyed(track.key);

// a whole race in which the same driver as in the demonstration sits in the car of the player.
function race(rivals, options = {}) {
  const game = soloGame(wasm, { aids: "standard", gears: false, lever: 0, rivals });
  game.launch(road(track.key), { model: "gt3", trial: false, grid: { cars: 4, place: 4 }, ...options }, true);
  const capture = recorder();
  let state;
  do {
    game.advance(3 / 60 + 1e-9, [0, 0]);
    state = { ...readFrame(game.frame), auto: false, assisted: false };
    capture.sample(state);
  } while (state.phase !== "finished" && state.time < 400);
  return { state, result: capture.finish(state, track) };
}

const races = Object.fromEntries(levels.map(({ id }) => [id, race(id)]));

test("the page and the simulation mean the same rivals, and each level is quicker than the one before", () => {
  const speeds = levels.map(({ id }) => {
    const { state } = races[id];
    expect([state.phase, state.rivals]).toEqual(["finished", id]);
    expect(state.cars.slice(1).map((car) => car.hits)).toEqual([0, 0, 0]);
    // the first rival may still be on its way when the player finishes.
    const [, , first] = state.cars;
    return first.finish ? (2 * track.length) / first.finish : first.s / state.time;
  });
  for (let i = 1; i < speeds.length; i++) expect(speeds[i]).toBeGreaterThan(speeds[i - 1]);
  // rivals that nobody has chosen, or that an old page knew, drive as they always did.
  for (const other of [undefined, "nightmare"]) {
    const { state } = race(other);
    expect([state.rivals, state.time]).toEqual([usualLevel, races[usualLevel].state.time]);
  }
});

test("a saved race names its rivals, and a drive without them does not", () => {
  const { run, frames } = races.club.result;
  expect(run.rivals).toBe("club");
  expect(unpack(pack(run, frames)).run.rivals).toBe("club");
  expect(race("club", { trial: true }).result.run).not.toHaveProperty("rivals");
  const { rivals, ...older } = run;
  expect(unpack(pack(older, frames)).run).not.toHaveProperty("rivals");
  for (const wrong of [{ rivals: "nightmare" }, { trial: true, place: 1 }, { online: true, drivers: 4, slot: 0 }])
    expect(() => pack({ ...run, ...wrong }, frames)).toThrow();
});

test("the best time of a car on a circuit counts against all rivals", () => {
  const runs = levels.map(({ id }) => races[id].result.run);
  const best = Math.min(...runs.map((run) => run.time));
  expect(bestRun(runs, { ...runs[0], length: track.length }).time).toBe(best);
});

test("the rivals stay chosen for the next visit", () => {
  const disk = { getItem: () => disk.value ?? null, setItem: (_, value) => (disk.value = value) };
  const setup = driverSetup(disk);
  expect(setup.rivals).toBe(usualLevel);
  setup.against("elite");
  setup.cycleAids();
  expect(driverSetup(disk).rivals).toBe("elite");
  disk.value = '{"rivals":"nightmare","aids":"sport"}';
  expect(driverSetup(disk)).toMatchObject({ rivals: usualLevel, aids: "sport" });
});

test("a win calls for better rivals and the last place for easier ones", () => {
  const cars = Array(4).fill({});
  const next = (place, rivals) => nextLevel({ place, rivals, cars })?.id;
  expect([next(1, "rookie"), next(1, "pro"), next(1, "elite")]).toEqual(["club", "elite", undefined]);
  expect([next(4, "elite"), next(4, "club"), next(4, "rookie")]).toEqual(["pro", "rookie", undefined]);
  expect([next(2, "club"), next(3, "club")]).toEqual([undefined, undefined]);
  const full = (place) => nextLevel({ place, rivals: "club", cars: Array(20).fill({}) })?.id;
  expect([1, 2, 15, 16, 20].map(full)).toEqual(["pro", undefined, undefined, "rookie", "rookie"]);
});
