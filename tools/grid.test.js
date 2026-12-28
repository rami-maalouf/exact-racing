import { describe, expect, test } from "bun:test";
import { roadCars, vehicles } from "../deck/models.js";
import { axes } from "../deck/gamepad.js";
import { testDriver } from "./test-driver.mjs";
import { acknowledged, courses, grid, ranking, width } from "../deck/grid.js";
import { pack, unpack } from "../deck/archive.js";
import { restore, backup } from "../deck/sync.js";
import { bestRun, raceBook } from "../deck/runs.js";
import { readFrame } from "../deck/chassis.js";
import { driverInput, session } from "../deck/session.js";
import { soloGame } from "../deck/solo.js";
import { playback, recorder } from "../deck/recording.js";
import { lay, nameOf, parts, road, text } from "../deck/roads.js";
import { circuit, circuits, surveyed } from "../deck/track.js";
import { circuits as surveys } from "./courses.js";

const wasm = await WebAssembly.compile(await Bun.file("deck/grid.wasm").arrayBuffer());
await Promise.all(courses.map(surveyed));

function driveTrial(track, car, pad, fixedTicks) {
  const game = soloGame(wasm);
  game.launch(road(track.key), { model: car, trial: true });
  const decide = testDriver(track, { car, pace: 0.97, pad, paced: true });
  const device = { axes: [0, 0, 0, 0], buttons: Array.from({ length: 8 }, () => ({ value: 0 })) };
  game.advance(3 + 1 / 60, [0, 1]);
  let state = JSON.parse(game.frame);
  let seed = 53;
  let peakSlip = 0;
  while (state.phase === "racing" && state.time < 510) {
    const player = state.cars[0];
    const limit = track.at(player.s).half;
    if (player.impact || Math.abs(player.offset) > limit) {
      throw Error("contact or outside the track " + JSON.stringify(player));
    }
    if (player.speed > 8) peakSlip = Math.max(peakSlip, Math.abs(Math.atan2(player.lateral, player.speed)));
    const [steer, pedal] = decide(player, state.guide);
    if (pad) {
      device.axes[0] = steer;
      device.buttons[6].value = Math.max(0, -pedal);
      device.buttons[7].value = Math.max(0, pedal);
    } else {
      game.input.key("KeyA", steer < 0);
      game.input.key("KeyD", steer > 0);
      game.input.key("KeyS", pedal < 0);
      game.input.key("KeyW", pedal > 0);
    }
    const { x, y } = axes(device);
    // repeatably vary the time between inputs from one to six ticks.
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const ticks = fixedTicks ?? 1 + Math.floor((seed * 6) / 2 ** 32);
    game.advance(ticks / 60, [x, y]);
    state = JSON.parse(game.frame);
  }
  expect(state.phase).toBe("finished");
  expect(state.model).toBe(car);
  expect(state.assisted).toBe(false);
  expect(state.auto).toBe(false);
  expect(state.cars[0].hits).toBe(0);
  expect(state.sectors).toHaveLength(6);
  expect((peakSlip * 180) / Math.PI).toBeLessThan(15);
}

describe("unassisted road car trials", () => {
  test("all road cars match through launch, turn-in and braking while formula stays faster", () => {
    const game = soloGame(wasm);
    function drive(model) {
      game.launch(road("spielberg"), { model, trial: true });
      game.advance(3, [0, 1]);
      return Array.from({ length: 540 }, (_, tick) => {
        game.advance(1 / 60, tick < 445 ? [0, 1] : [0.25, -0.8]);
        const { speed, offset, gear, yaw, brake, steer } = JSON.parse(game.frame).cars[0];
        return { speed, offset, gear, yaw, brake, steer };
      });
    }
    const reference = drive("gt3");
    for (const { id } of roadCars) expect(drive(id)).toEqual(reference);
    expect(drive("formula")[300].speed).toBeGreaterThan(reference[300].speed);
  });

  test("a firmer pedal slows the touring more while turning at spielberg", () => {
    const game = soloGame(wasm);
    const speed = (car) => Math.hypot(car.speed, car.lateral) * 3.6;
    function exitSpeed(pressure) {
      game.launch(road("spielberg"), { model: "touring", trial: true });
      const current = () => JSON.parse(game.frame).cars[0];
      game.advance(3, [0, 1]);
      for (let tick = 0; tick < 600 && speed(current()) < 160; tick++) game.advance(1 / 60, [0, 1]);
      expect(speed(current())).toBeGreaterThanOrEqual(160);
      // the analogue curve turns 39% of stick travel into about 30% steering.
      game.advance(0.4, [0.39, 0]);
      game.advance(1, [0.39, -pressure]);
      const car = current();
      expect(car.brake).toBe(pressure);
      expect(car.hits).toBe(0);
      expect(car.gravel).toBe(0);
      expect(car.offset).toBeGreaterThan(2);
      return speed(car);
    }
    expect(exitSpeed(1)).toBeLessThan(exitSpeed(0.95));
  });

  for (const key of ["spa", "spielberg", "vegas", "monaco", "silverstone", "suzuka", "interlagos", "austin", "montreal", "monza", "miami"]) {
    const track = circuit(key);
    for (const { id: car } of roadCars) {
      for (const pad of [false, true]) {
        test(`${key} ${car} on ${pad ? "gamepad" : "keys"} with uneven input timing`, () => {
          driveTrial(track, car, pad);
        });
      }
    }
  }
  test("the g 63 stays on the road after raidillon with five ticks between stick inputs", () => {
    driveTrial(circuit("spa"), "g63", true, 5);
  });
});

describe("webgl without a webgpu world", () => {
  test("a faster race with two rewinds becomes the personal best and the next ghost", () => {
    const track = circuit("spielberg");
    const game = soloGame(wasm);
    const capture = recorder();
    const decide = testDriver(track, { car: "formula", pace: 0.95, pad: true, paced: true });
    game.launch(road(track.key), { model: "formula", trial: false, laps: 1, grid: { cars: 4, place: 1 } });
    capture.sample(readFrame(game.frame));
    game.advance(3, [0, 1]);
    const requests = [10, 22];
    let state, rewinds = 0;
    for (let i = 0; i < 6000; i++) {
      const rolling = state?.rewinding;
      state = readFrame(game.frame);
      if (rolling && !state.rewinding) rewinds++;
      capture.sample(state);
      if (state.phase === "finished") break;
      if (requests.length && state.time > requests[0]) {
        requests.shift();
        game.action("rewind");
      }
      game.advance(2 / 60, decide(state.cars[0], state.guide));
    }
    expect(state.phase).toBe("finished");
    expect(rewinds).toBe(2);
    const { run, frames } = capture.finish(state, track);
    expect(run).toMatchObject({ assisted: false, recorded: true, detail: 1 });
    const saved = unpack(pack(run, frames));
    const runs = [{ ...run, time: run.time + 1 }, saved.run];
    expect(bestRun(runs, run, false)).toBe(saved.run);
    expect(bestRun(runs, run)).toBe(saved.run);
    expect(playback(saved.run, saved.frames).at(run.time).cars).toHaveLength(4);
  });

  test("solo and network cars respond identically to the same pedals", () => {
    const solo = soloGame(wasm);
    const read = () => JSON.parse(solo.frame);
    const held = [0, 0];
    expect(read().phase).toBe("menu");
    for (const { id: model } of vehicles) {
      const formula = model === "formula";
      const room = grid(wasm, road("aurelia"), formula, 2, model);
      solo.launch(road("aurelia"), { formula, model, trial: true });
      expect(read().model).toBe(model);
      solo.input.key("KeyW", true);
      room.control(0, 1, 0, 1, false);
      solo.advance(6, held);
      room.step(360);
      expect(read().time).toBe(3);
      expect(read().cars[0].speed).toBeCloseTo(room.state(0).cars[0].speed, 3);
      solo.action("pause");
      solo.advance(1, held);
      expect(read().time).toBe(3);
      solo.action("pause");
      held[1] = -1;
      solo.advance(0.5, held);
      room.control(0, 2, 0, -1, true);
      room.step(30);
      expect(read().cars[0].speed).toBeCloseTo(room.state(0).cars[0].speed, 3);
      expect(read().assisted).toBe(false);
      solo.action("recover");
      solo.advance(0.1, held);
      expect(read().assisted).toBe(true);
      const { time } = read();
      solo.action("rewind");
      solo.advance(1 / 30, held);
      expect(read().rewinding).toBe(true);
      expect(read().phase).toBe("racing");
      for (let i = 0; i < 120 && read().rewinding; i++) solo.advance(1 / 60, held);
      expect(read().rewinding).toBe(false);
      expect(read().assisted).toBe(true);
      expect(time - read().time).toBeGreaterThan(2.4);
      held[1] = 0;
      solo.action("restart");
      expect(read().phase).toBe("grid");
      expect(read().assisted).toBe(false);
      solo.action("menu");
    }
  });

  for (const venue of courses) {
    test(venue + " supports a full field, demo, takeover and two timed laps", () => {
      const solo = soloGame(wasm);
      const held = [0, 0];
      const read = () => JSON.parse(solo.frame);
      for (const formula of [false, true]) {
        solo.launch(road(venue), { formula, trial: false }, true);
        expect(read().cars).toHaveLength(20);
        solo.advance(4, held);
        solo.action("auto");
        expect(read().auto).toBe(false);
        expect(read().assisted).toBe(true);
        solo.launch(road(venue), { formula, trial: true }, true);
        solo.advance(460, held);
        expect(read().circuit).toBe(venue);
        expect(read().phase).toBe("finished");
        expect(read().sectors).toHaveLength(6);
        expect(read().best).toBeGreaterThan(0);
      }
    });
  }
});

test("keyboard controls override only the corresponding analogue input", () => {
  const driver = driverInput();
  const axes = [0.3, 0.8];
  expect(driver.read(axes)).toEqual(axes);
  driver.key("KeyA", true);
  expect(driver.read(axes)).toEqual([-1, 0.8]);
  driver.key("KeyW", true);
  driver.key("Space", true);
  expect(driver.read(axes)).toEqual([-1, -1]);
  driver.release();
  driver.key("KeyW", true);
  driver.key("KeyD", true);
  expect(driver.read(axes)).toEqual([1, 1]);
  expect(driver.read([0.3, -0.52])).toEqual([1, -0.52]);
  driver.release();
  expect(driver.read([0, 0])).toEqual([0, 0]);
});

test("reverse survives prediction, but pause and lost connections only brake", () => {
  const start = () => grid(wasm, road("aurelia"), true, 2);
  const room = start(), prediction = start();
  const driver = session(wasm, { circuit: "aurelia", formula: true, roster: [{}, {}], slot: 0 },
    ([, ...input]) => { room.control(0, ...input); return true; });
  driver.receive(room.snapshot(180), 0);
  driver.render(0, 0, -1);
  prediction.restore(room.snapshot(7));
  expect(room.state(0).cars[0].gear).toBe(1);
  expect(prediction.snapshot(6)).toEqual(room.snapshot(6));
  expect(room.state(0).cars[0].gear).toBe(0);
  driver.receive(room.snapshot(30), 717);
  expect(room.state(0).cars[0].speed).toBeLessThan(-1);
  driver.render(717, 0, -1, true);
  room.step(180);
  expect(room.state(0).cars[0]).toMatchObject({ gear: 1, speed: 0, brake: 1 });
  // the room applies partial braking after a disconnect.
  room.control(0, 2, 0, -0.7, false);
  room.step(180);
  expect(room.state(0).cars[0]).toMatchObject({ gear: 1, speed: 0, throttle: 0 });
});

test("prediction responds before acknowledgment and never awards an unconfirmed finish", () => {
  const field = grid(wasm, road("aurelia"), true, 2);
  const requests = [];
  const round = session(wasm, { circuit: "aurelia", formula: true, roster: [{}, {}], slot: 1 },
    msg => requests.push(msg));
  round.latency(90);
  round.receive(field.snapshot(180), 0);
  round.render(0, 0.2, 1);
  expect(requests).toEqual([["drive", 1, 0.2, 1, false]]);
  expect(round.render(66, 0.2, 1).cars[0].speed).toBeGreaterThan(0);
  field.control(1, 1, 0.2, 1, false);
  round.receive(field.snapshot(5), 85);
  const approach = field.snapshot();
  const track = circuit("aurelia");
  approach[0] = 108 * 60;
  approach[2 + width] = 2 * track.length - 0.5;
  approach[4 + width] = 42;
  approach.set([20, 36, 51, 72, 89], 2 + width + 29);
  field.restore(approach);
  round.receive(approach, 108000);
  expect(round.render(108040, 0, 1).phase).toBe("racing");
  round.receive(field.snapshot(5), 108085);
  const end = round.render(108085, 0, 1);
  expect(end.phase).toBe("finished");
  expect(end.time).toBe(field.state(1).time);
  const { run, frames } = round.capture.finish(end, track);
  const replay = playback(run, frames);
  expect(replay.at(1).cars.map(c => c.slot)).toEqual([1, 0]);
  expect(replay.at(run.time).cars[0].finish).toBe(run.time);
});

test("every circuit has a road, and the page packs it as it stands in the simulation", async () => {
  expect(courses).toEqual(circuits.map((t) => t.key));
  for (const key of courses) {
    const file = await Bun.file(`logic/roads/${key}.road`).bytes();
    expect(nameOf(file)).toBe(key);
    expect(Buffer.compare(road(key), file)).toBe(0);
    const letters = Array.from({ length: parts }, (_, i) => text(file, i));
    expect(letters.join("") === Buffer.from(file).toString("base64")).toBe(true);
    expect(letters.slice(0, -1).every((part) => part.length % 4 === 0 && !part.endsWith("="))).toBe(true);
  }
});

test("the picture reads the same road from the file that the survey describes", () => {
  const off = (a, b) => (typeof a === "number" ? Math.abs(a - b) : Math.max(...Object.keys(b).map((key) => off(a[key], b[key]))));
  for (const survey of surveys) {
    const track = circuit(survey.key);
    expect([track.length, track.step, track.points.length]).toEqual([survey.length, survey.step, survey.points.length]);
    expect(Math.max(...track.points.map((p, i) => off(p, survey.points[i])))).toBeLessThan(0.001);
    expect(track.lines.every((line) => line.every((side, i) => Math.abs(side) < track.points[i].half))).toBe(true);
  }
});

test("a module numbers its roads in the order in which they come, after the coast", () => {
  const sim = new WebAssembly.Instance(wasm).exports;
  const order = ["spa", "aurelia", "monaco", "spa", "vegas", "monaco"];
  expect(order.map((key) => lay(sim, road(key)))).toEqual([1, 0, 2, 1, 3, 2]);
});

describe("network physics", () => {
  test("twenty starting positions stay distinct from controls, prediction and replay slots", () => {
    const track = circuit("spa");
    const order = Array.from({ length: 20 }, (_, i) => 19 - i);
    const start = () => grid(wasm, road(track.key), true, 20, "formula", [], order);
    const room = start();
    const frame = room.snapshot(180);
    expect(ranking(frame).map(p => p.slot)).toEqual(order);
    expect(room.state(19).place).toBe(1);
    const view = session(wasm, { circuit: track.key, formula: true, roster: Array(20), slot: 19, order }, () => true);
    view.receive(frame, 0);
    room.control(19, 1, 0, 1, false);
    const moving = room.snapshot(60);
    expect(acknowledged(moving, 19)).toBe(1);
    const fresh = start();
    fresh.restore(moving);
    expect(fresh.snapshot(6)).toEqual(room.snapshot(6));
    view.receive(moving, 1000);
    const finish = room.snapshot();
    finish[0] = 228 * 60;
    const last = 2 + 19 * width;
    finish[last] = 2 * track.length - 1;
    finish[last + 2] = 40;
    finish.set([33, 83, 114, 146, 197], last + 29);
    room.restore(finish);
    view.receive(room.snapshot(6), 228100);
    const result = view.capture.finish(view.render(228100, 0, 0), track);
    const { run, frames } = unpack(pack(result.run, result.frames));
    expect(run).toMatchObject({ drivers: 20, slot: 19, place: 1 });
    expect(playback(run, frames).at(0).cars.map(c => c.slot)).toEqual([19, ...order.slice(1).reverse()]);
    expect(() => pack({ ...run, drivers: 21 }, frames)).toThrow();
    expect(() => grid(wasm, road("spa"), true, 21)).toThrow();
    expect(() => grid(wasm, road("spa"), true, 2, "formula", [], [1, 1])).toThrow();
  });

  test("mixed AI drivers use the same controls after a snapshot or a fresh connection", () => {
    const start = () => grid(wasm, road("spielberg"), true, 4, "formula", ["elite", "rookie"]);
    const room = start();
    room.control(0, 1, 0, 1, false);
    const frame = room.snapshot(480);
    const browser = start();
    browser.restore(frame);
    expect(browser.snapshot(120)).toEqual(room.snapshot(120));
    expect(room.state(0).cars.slice(2).every(car => car.speed > 5)).toBeTrue();
    expect(() => grid(wasm, road("spa"), true, 2, "formula", ["invalid"])).toThrow();
    expect(() => grid(wasm, road("spa"), true, 2, "formula", ["pro", "club"])).toThrow();
  });

  test("a private grid can run two laps with one human and any difficulty", () => {
    const times = ["rookie", "club", "pro", "elite"].map(level => {
      const room = grid(wasm, road("aurelia"), true, 2, "formula", [level]);
      room.retire(0);
      const [winner] = ranking(room.snapshot(60 * 130));
      expect(winner.slot).toBe(1);
      expect(winner.finish).toBeGreaterThan(0);
      expect(room.state(1).sectors).toHaveLength(6);
      return winner.finish;
    });
    for (let i = 1; i < times.length; i++) expect(times[i]).toBeLessThan(times[i - 1]);
  });

  for (const course of courses) {
    for (const formula of [true, false]) {
      test(course + (formula ? " formula" : " gt") + " restores the entire field, including contact", () => {
        const room = grid(wasm, road(course), formula, 4);
        const browser = grid(wasm, road(course), formula, 4);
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

  test("a mixed grid clears a blocked Monaco hairpin and predicts the recovery identically", () => {
    const ai = Array.from({ length: 19 }, (_, i) => ["rookie", "club", "pro", "elite"][i % 4]);
    const start = () => grid(wasm, road("monaco"), true, 20, "formula", ai);
    const room = start(), browser = start();
    const jam = room.snapshot();
    jam[0] = 40 * 60;
    // all cars have passed sector one. the human stops across the road
    // with the next car less than a metre off the bumper.
    for (let i = 0; i < 20; i++) {
      const base = 2 + i * width;
      jam[base] = 1250 - i * 5.5;
      jam[base + 1] = i ? 1.5 : 1.8;
      jam[base + 2] = i ? 4 : 0;
      jam[base + 5] = i ? 0 : 1.45;
      jam[base + 29] = 20 + i;
    }
    room.restore(jam);
    room.control(0, 1, 0, -1, false);
    browser.restore(room.snapshot(2 * 60));
    expect(browser.snapshot(15 * 60)).toEqual(room.snapshot(15 * 60));
    room.step(43 * 60);
    const [player, ...rivals] = room.state(0, false).cars;
    expect(Math.abs(player.s - 1250)).toBeLessThan(2);
    expect(rivals.every(car => car.s > 1280)).toBe(true);
  });

  test("finish order uses actual line crossings and split clocks stay independent", () => {
    const sim = grid(wasm, road("spa"), true, 2);
    const start = sim.snapshot(180);
    for (const base of [2, 2 + width]) {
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
