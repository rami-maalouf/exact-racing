import { describe, expect, test } from "bun:test";
import { advice, bestCorners, compare, corners, csv, delta, segments, trace } from "../deck/analysis.js";
import { maxRunBytes, pack, unpack } from "../deck/archive.js";
import { readFrame, tread, tyreWindow } from "../deck/chassis.js";
import { physics } from "../deck/grid.js";
import { playback, recorder } from "../deck/recording.js";
import { drive } from "../deck/reference.js";
import { road } from "../deck/roads.js";
import { bestRun, recordKey, sameEvent } from "../deck/runs.js";
import { driverSetup } from "../deck/setup.js";
import { soloGame } from "../deck/solo.js";
import { circuits, surveyed } from "../deck/track.js";
import { vehicles } from "../deck/models.js";

const module = await WebAssembly.compile(await Bun.file(new URL("../deck/grid.wasm", import.meta.url)).arrayBuffer());
await Promise.all(circuits.map(({ key }) => surveyed(key)));
const store = (value) => ({
  value,
  getItem() { return this.value ?? null; },
  setItem(_, next) { this.value = next; },
});

describe("lap analysis", () => {
  for (const track of circuits) {
    test(track.key + " splits into corners that add up to the lap", () => {
      const lap = drive(module, road(track.key), track.key, "gt3").run(60000);
      const laps = [0, 1].map((i) => trace(lap, i, track));
      const list = segments(track, laps[1]);
      expect(list.length).toBe(corners(track).length);
      expect(list.length).toBeGreaterThan(8);
      expect(list[0].from).toBe(0);
      expect(list.at(-1).to).toBe(laps[1].n);
      for (let i = 1; i < list.length; i++) expect(list[i].from).toBe(list[i - 1].to);

      for (const one of laps) {
        expect(one.detailed).toBe(true);
        expect(one.columns.time[one.n]).toBeCloseTo(one.time, 1);
        for (const [key, values] of Object.entries(one.columns)) expect([key, values.every(Number.isFinite)]).toEqual([key, true]);
      }
      const rows = compare(laps[0], laps[1], list);
      const total = rows.reduce((sum, row) => sum + row.lost, 0);
      expect(total).toBeCloseTo(delta(...laps).at(-1), 2);
      expect(rows[0].standing).toBe(true);
      expect(advice(rows).some(({ corner }) => corner.id === "T1")).toBe(false);
      expect(bestCorners(laps, list)).toBeLessThanOrEqual(laps[1].columns.time[laps[1].n] + 0.001);
      // a lap has nothing to learn from itself.
      expect(advice(compare(laps[1], laps[1], list))).toEqual([]);

      const lines = csv(...laps).split("\r\n");
      expect(lines.length).toBe(laps[0].n + 2);
      const columns = lines[0].split(",");
      expect(columns).toContain("b_frontTyre");
      expect(lines.at(-1).split(",").length).toBe(columns.length);
    });
  }
});

// hold the car on the published line at a share of the target speed.
function cruise(setup, share, seconds) {
  const game = soloGame(module, setup);
  game.launch(road("aurelia"), { model: "gt3", trial: true });
  const capture = recorder();
  let state;
  for (let i = 0; i < seconds * 60; i++) {
    state = readFrame(game.frame);
    capture.sample(state);
    if (state.phase === "finished") break;
    const [car] = state.cars;
    const target = state.guide.find(([s]) => s >= car.s + 8 + 0.4 * car.speed) ?? [0, 0, 20];
    const steer = (target[1] - car.offset) * 0.06;
    game.advance(1 / 60 + 1e-9, [Math.max(-1, Math.min(1, steer)), Math.max(-1, Math.min(1, (share * target[2] - car.speed) * 0.4))]);
  }
  return { state, capture };
}

test("the setup reaches the simulation and is remembered", () => {
  const disk = store();
  const setup = driverSetup(disk);
  expect([setup.aids, setup.gears]).toEqual(["standard", false]);
  setup.cycleAids();
  setup.toggleGears();
  expect(driverSetup(disk)).toMatchObject({ aids: "sport", manual: true });
  setup.shift(1);
  expect(setup.packet([0.5, -1])).toBe("web:0.5000,-1.0000,1,1,1");
  // a phone has no shift buttons, so its driver keeps an automatic gearbox.
  setup.remote = true;
  setup.shift(1);
  expect(setup.packet([0, 1])).toBe("web:0.0000,1.0000,1,0,1");
  expect(driverSetup(store("{broken"))).toMatchObject({ aids: "standard", manual: false });
  expect(driverSetup(store('{"aids":"none","manual":"yes"}'))).toMatchObject({ aids: "standard", manual: false });
});

test("the screen and the simulation agree on where each tyre works best", () => {
  const game = soloGame(module);
  for (const { id } of vehicles) {
    // tyre blankets leave the tread six degrees inside its window.
    game.launch(road("aurelia"), { model: id, trial: true });
    expect([id, tread(readFrame(game.frame).cars[0], "FL")]).toEqual([id, expect.closeTo(tyreWindow(id)[0] + 6, 1)]);
  }
});

test("a manual gearbox changes only when asked", () => {
  const setup = { aids: "off", gears: true, lever: 0 };
  const game = soloGame(module, setup);
  game.launch(road("spa"), { model: "gt3", trial: true });
  const drive = (seconds, pedal) => {
    for (let i = 0; i < seconds * 60; i++) game.advance(1 / 60 + 1e-9, [0, pedal]);
    return readFrame(game.frame);
  };
  let state = drive(7, 0.35);
  expect(state.cars[0].gear).toBe(1);
  expect([state.aids, state.manual]).toEqual(["off", true]);
  for (const gear of [2, 3]) {
    setup.lever++;
    state = drive(0.5, 0.35);
    expect(state.cars[0].gear).toBe(gear);
  }
  setup.lever--;
  expect(drive(0.5, 0.2).cars[0].gear).toBe(2);
});

test("a run keeps its tyre channels through storage and names its setup", () => {
  const { run } = drive(module, road("aurelia"), "aurelia", "formula").run(60000);
  expect(run).toMatchObject({ physics, detail: 1, manual: false, recorded: true });
  const { state, capture } = cruise({ aids: "sport", gears: false, lever: 0 }, 0.6, 4);
  const track = circuits[0];
  const time = state.time + 0.1;
  const end = { ...state, time, phase: "finished", sectors: Array(6).fill(time / 6) };
  capture.sample(end);
  const result = capture.finish(end, track);
  expect(result.run).toMatchObject({ aids: "sport", detail: 1 });
  const copy = unpack(pack(result.run, result.frames));
  expect(copy.run).toMatchObject({ physics, aids: "sport", manual: false, detail: 1 });
  const [car] = playback(copy.run, copy.frames).at(0.4).cars;
  expect(car.surfaceFL).toBeGreaterThan(20);
  expect(car.discRR).toBeGreaterThan(10);
});

test("an hour on track drops the tyre channels before it drops the replay", () => {
  const { state } = cruise({ aids: "standard", gears: false, lever: 0 }, 0.6, 1);
  const capture = recorder();
  const samples = 40000;
  let last;
  for (let i = 0; i <= samples; i++) {
    const cars = [{ ...state.cars[0], s: i * 0.1, speed: 20 }];
    last = { ...state, phase: i ? "racing" : "grid", time: i / 10, cars };
    capture.sample(last);
  }
  const result = capture.finish({ ...last, phase: "finished", sectors: Array(6).fill(last.time / 6) }, { length: samples * 0.05 });
  expect(result.run.detail).toBeUndefined();
  expect(pack(result.run, result.frames).byteLength).toBeLessThan(maxRunBytes);
  expect(playback(result.run, result.frames).at(100).cars[0].s).toBeCloseTo(100, 1);
});

test("times from the earlier car are never the ones to beat", () => {
  const before = { circuit: "spa", model: "gt3", formula: false, trial: true, length: 7004 };
  const now = { ...before, physics };
  const runs = [
    { ...before, id: "two tyres", time: 280, recorded: true },
    { ...now, physics: 2, id: "quick wheel", time: 290, recorded: true },
    { ...now, physics: 3, id: "gentle", time: 295, recorded: true },
    { ...now, physics: 4, id: "gradual", time: 298, recorded: true },
    { ...now, id: "new", time: 300, recorded: true },
  ];
  expect(runs.filter((run) => sameEvent(run, now)).length).toBe(1);
  expect(bestRun(runs, now).id).toBe("new");
  expect(new Set(runs.map((run) => recordKey("spa", run))).size).toBe(runs.length);
  // the key from before this change still finds the times saved under it.
  expect(recordKey("aurelia", { ...before, model: "formula", formula: true, trial: false })).toBe("exact-racing:aurelia2:1:0");
});
