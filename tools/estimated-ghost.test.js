import { expect, test } from "bun:test";
import { estimatedGhost } from "../deck/recording.js";
import { drive, estimate, fitGhost } from "../deck/reference.js";
import { road } from "../deck/roads.js";
import { bestRun, raceBook } from "../deck/runs.js";
import { backup, restore } from "../deck/sync.js";
import { surveyed } from "../deck/track.js";

const wasm = await WebAssembly.compile(await Bun.file("deck/grid.wasm").arrayBuffer());
const track = await surveyed("spielberg");
const run = {
  circuit: track.key, model: "formula", formula: true, length: track.length, trial: false,
  id: "old-race", date: 1234, drivers: 4, start: 3, place: 2, hits: 1, peak: 300,
  sectors: [25, 32, 24, 19, 33, 22], time: 155, assisted: true, recorded: false,
};
const source = drive(wasm, road(track.key), track.key, run.model, run).run(60000);
const frames = fitGhost(run, track, source);

test("estimates follow the saved starting slot and every sector clock, including lap two", () => {
  const ghost = estimatedGhost(run, frames);
  const start = track.start - 3 - 8 * (run.start - 1);
  expect(ghost.compare(0, start).ghost.s).toBeCloseTo(start, 4);
  let elapsed = 0;
  for (const [i, duration] of run.sectors.entries()) {
    elapsed += duration;
    const s = Math.floor(i / 3) * track.length + (track.sectors[i % 3] ?? track.length);
    expect(ghost.timeAt(s)).toBeCloseTo(elapsed, 3);
    expect(ghost.compare(elapsed, s).seconds).toBeCloseTo(0, 3);
  }
  expect(ghost.compare(run.time, 2 * track.length).ghost).toBeNull();
  expect(() => estimatedGhost({ ...run, online: true }, frames)).toThrow();
  expect(() => estimatedGhost({ ...run, recorded: true }, frames)).toThrow();
  expect(() => estimatedGhost({ ...run, length: 5000 }, frames)).toThrow();
});

test("a total alone scales the whole drive without inventing recorded splits", () => {
  const legacy = { ...run, legacy: true, assisted: false, sectors: undefined, time: 180 };
  const ghost = estimatedGhost(legacy, fitGhost(legacy, track, source));
  expect(ghost.timeAt(track.length)).toBeCloseTo(180 * source.timeAt(track.length) / source.run.time, 2);
  expect(ghost.run.sectors).toBeUndefined();
});

test("import can add a ghost to a known result without replacing it, promoting it or exposing telemetry", async () => {
  const saved = raceBook(), existing = raceBook();
  await saved.save({ run });
  await saved.saveGhost(run, frames);
  const file = await backup(saved);
  await existing.save({ run });
  expect(await restore(existing, file)).toBe(0);
  expect(existing.runs).toEqual([run]);
  expect(await existing.read(run)).toBeUndefined();
  expect(bestRun(existing.runs, run, false)).toBeUndefined();
  expect((await estimate(run, existing)).estimated).toBe(true);
  const fresh = raceBook();
  expect(await restore(fresh, await backup(existing))).toBe(1);
  expect(await fresh.readGhost(run)).toEqual(frames);
  expect(fresh.runs[0].recorded).toBe(false);
});
