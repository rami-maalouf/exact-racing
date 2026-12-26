import { expect, test } from "bun:test";
import { pack, unpack } from "../deck/archive.js";
import { road } from "../deck/roads.js";
import { bestRun, recordKey } from "../deck/runs.js";
import { driverSetup, maxLaps } from "../deck/setup.js";
import { soloGame } from "../deck/solo.js";
import { lapAt, lapTable, lapTimes } from "../deck/timing.js";
import { surveyed } from "../deck/track.js";

const wasm = await WebAssembly.compile(await Bun.file("deck/grid.wasm").arrayBuffer());
const track = await surveyed("spa");

test("a saved setup remembers its distance and ignores corrupt values", () => {
  let value;
  const storage = { getItem: () => value, setItem: (_, saved) => { value = saved; } };
  const setup = driverSetup(storage);
  expect(setup.laps).toBe(2);
  setup.addLaps(-20);
  expect(driverSetup(storage).laps).toBe(1);
  setup.addLaps(20);
  expect(driverSetup(storage).laps).toBe(maxLaps);
  value = '{"laps":1.5}';
  expect(driverSetup(storage).laps).toBe(2);
});

for (const laps of [1, 3, maxLaps]) {
  test("the flag, clock, archive and restart agree over " + laps + " laps", () => {
    const game = soloGame(wasm);
    const trial = laps === maxLaps;
    game.launch(road(track.key), { model: "formula", trial, laps, grid: { cars: 3, place: 2 } }, true);
    game.advance(3 + 180 * laps, [0, 0]);
    const state = JSON.parse(game.frame);
    expect(state.phase).toBe("finished");
    expect(state.laps).toBe(laps);
    expect(state.lap).toBe(laps);
    expect(state.sectors).toHaveLength(3 * laps);
    expect(lapTimes(state.sectors).reduce((a, b) => a + b)).toBeCloseTo(state.time, 2);
    // the clock stops at the crossing, the pose at the end of that tick.
    const beyond = state.cars[0].s - track.length * laps;
    expect(beyond).toBeGreaterThanOrEqual(0);
    expect(beyond).toBeLessThan(state.cars[0].speed / 60 + 0.02);
    expect(lapAt(state.sectors, state.time)).toBe(laps);
    const table = lapTable(state.sectors);
    expect(table.match(/<td>/g)).toHaveLength(laps);
    expect(table).not.toContain("NaN");
    const run = { ...state, id: "test", drivers: state.cars.length, date: 1, length: track.length, hits: 0, peak: 300, recorded: false };
    if (trial) delete run.rivals;
    expect(unpack(pack(run)).run.laps).toBe(laps);
    expect(() => pack({ ...run, laps: 2 })).toThrow();
    game.action("restart");
    expect(JSON.parse(game.frame)).toMatchObject({ phase: "grid", laps, lap: 1, sectors: [] });
  });
}

test("two-lap records keep their keys and other distances get their own ghosts", () => {
  const old = { circuit: "spa", model: "formula", trial: true, time: 260, recorded: true };
  const sprint = { ...old, laps: 1, time: 140 };
  const usual = { ...old, laps: 2 };
  expect(recordKey("spa", usual)).toBe(recordKey("spa", old));
  expect(recordKey("spa", sprint)).not.toBe(recordKey("spa", old));
  expect(bestRun([sprint, old], usual)).toBe(old);
  expect(bestRun([old], sprint)).toBeUndefined();
});
