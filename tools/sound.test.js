import { expect, test } from "bun:test";
import { roadContact } from "../deck/ground.js";
import { vehicle } from "../deck/models.js";
import { ride } from "../deck/ride.js";
import { engines } from "../deck/sound/engine.js";
import { Mix } from "../deck/sound/mix.js";
import { rivals } from "../deck/sound/row.js";
import { score } from "../deck/sound/score.js";
import { surveyed } from "../deck/track.js";

const rate = 48000;
const axles = { front: 1.24, rear: 1.217, halfTrack: 0.79 };
const spa = await surveyed("spa"), suzuka = await surveyed("suzuka");

// a car on rails at one speed, heard through the whole mix. late: seconds by which the
// row of each picture misses its time. each: called after every block of 128 samples.
function listen({ from, to, offset = 0, speed, hz = 60, id = "gt3", late = () => 0, camera = "chase", car = {}, each }) {
  const model = ride(vehicle(id), axles), write = score(), mix = new Mix(rate), dt = 1 / hz;
  const c = { s: from, offset, speed, lateral: 0, yaw: 0, ax: 0, ay: 0, impact: 0, rpm: 5200, throttle: 0.4, gear: 4, ...car };
  const state = { time: 0, model: id, cars: [c] };
  const left = new Float32Array(128), right = new Float32Array(128);
  let heard = 0;
  while (c.s < to) {
    const road = roadContact(spa, c.s, offset);
    c.h = road.h;
    model.step(c, spa, dt, road);
    c.ride = model;
    const due = state.time + late();
    for (; heard < due; heard += 128 / rate) {
      mix.play(left, right);
      each?.(mix, heard, c, left, right);
    }
    mix.hear(write(state, { camera }, spa, dt));
    state.time += dt;
    c.s += (speed * dt) / (1 - offset * road.bend);
  }
  return mix;
}

// the times at which the body of the car first answers a blow, for each corner.
function blows(options) {
  const seen = [0, 0, 0, 0];
  listen({
    ...options,
    each(mix, time) {
      mix.corners?.forEach(({ bone }, i) => {
        const at = seen[i] ? -1 : bone.findIndex((v) => Math.abs(v) > 0.25);
        if (at >= 0) seen[i] = time + at / rate;
      });
    },
  });
  return seen;
}

test("a joint is heard at the front axle, and one wheelbase later at the rear axle", () => {
  let wobble = 0;
  for (const speed of [16, 38, 62]) {
    for (const late of [() => 0, () => 0.005 * Math.sin(wobble++ * 2.4)]) {
      const [fl, fr, rl, rr] = blows({ from: 5296, to: 5326, speed, late });
      const gap = (axles.front + axles.rear) / speed;
      expect(Math.min(fl, fr, rl, rr)).toBeGreaterThan(0);
      expect(Math.abs(rl - fl - gap)).toBeLessThan(0.003);
      expect(Math.abs(rr - fr - gap)).toBeLessThan(0.003);
    }
  }
});

test("only the wheels on a kerb rattle, at the rate of its teeth", () => {
  const loud = [0, 0, 0, 0], tape = [];
  const speed = 30, offset = spa.at(1120).half + 0.4 - axles.halfTrack;
  listen({
    from: 1112, to: 1132, offset, speed,
    each({ corners }, time) {
      if (time < 0.2) return;
      corners.forEach(({ bone }, i) => bone.forEach((v) => (loud[i] += v * v)));
      tape.push(...corners[1].air);
    },
  });
  expect(loud[1]).toBeGreaterThan(200 * loud[0]);
  expect(loud[3]).toBeGreaterThan(200 * loud[2]);
  const teeth = 3 * speed;
  expect(tone(tape, teeth)).toBeGreaterThan(8 * tone(tape, 1.27 * teeth));
});

// how strong one frequency is in a row of samples.
function tone(samples, hz) {
  // the way of goertzel needs no sine for each sample, so a full machine stays far from the limit of a test.
  const turn = 2 * Math.cos((2 * Math.PI * hz) / rate), edge = (2 * Math.PI) / samples.length;
  let a = 0, b = 0;
  samples.forEach((v, i) => {
    const next = v * (0.5 - 0.5 * Math.cos(edge * i)) + turn * a - b;
    b = a;
    a = next;
  });
  return a * a + b * b - turn * a * b;
}

test("each engine follows the revolutions of the simulation", () => {
  for (const id of Object.keys(engines)) {
    for (const share of [0.45, 0.7, 0.95]) {
      const rpm = share * engines[id].redline, tape = [];
      listen({
        from: 100, to: 130, speed: 40, id, car: { rpm, throttle: 1 },
        each: ({ engine }, time) => time > 0.25 && tape.push(...engine.exhaust),
      });
      // every line of an engine lies on a half turn of its crank, and the crank sways by a percent.
      const lines = (off) => {
        let sum = 0;
        for (let k = 2; k <= 8; k++) sum += Math.max(...[-0.007, 0, 0.007].map((sway) => tone(tape, ((k + off) * (1 + sway) * rpm) / 120)));
        return sum;
      };
      expect(lines(0)).toBeGreaterThan(5 * lines(0.5));
    }
  }
});

// how much of a sound reaches the ear in the seat through the frame of the car, on a smooth piece of road.
function shell(car, each) {
  let sum = 0;
  listen({
    from: 5180, to: 5225, speed: 45, camera: "cockpit", car,
    each({ corners, body }, time) {
      if (time < 0.4) return;
      for (const { bone } of corners) for (const v of bone) sum += v * v;
      each?.(corners, body);
    },
  });
  return sum;
}

test("the road grows loud when the car is pressed down, and quiet over a crest", () => {
  const on = (g) => Object.fromEntries(["FL", "FR", "RL", "RR"].map((name) => [`load${name}`, 2.4525 * g]));
  const flat = shell(on(1));
  expect(shell(on(1.7))).toBeGreaterThan(2.5 * flat);
  expect(shell(on(0.5))).toBeLessThan(0.4 * flat);
});

test("each wheel knocks fourteen times a second while the electronics hold the brakes, and only then", () => {
  const beat = (car) => {
    const loud = [];
    shell({ brake: 1, throttle: 0, ...car }, ([{ bone }]) => loud.push(bone.reduce((sum, v) => sum + v * v, 0)));
    // one value for each block, so the beat is as many times slower than in the sound. it is never quite on time.
    return [11, 12, 13, 14, 15, 16, 17].reduce((sum, hz) => sum + tone(loud, hz * 128), 0);
  };
  expect(beat({ abs: 0.03 })).toBeGreaterThan(50 * beat({ abs: 0 }));
});

test("a paused game is silent, and an old recording without its springs still sounds", () => {
  let peak = 0;
  const mix = listen({
    from: 1100, to: 1160, speed: 55, offset: 5, camera: "cockpit",
    each: (_, __, ___, left, right) => {
      for (const v of [...left, ...right]) peak = Math.max(peak, Number.isFinite(v) ? Math.abs(v) : Infinity);
    },
  });
  expect(peak).toBeGreaterThan(0.05);
  expect(peak).toBeLessThan(1);
  const left = new Float32Array(128), right = new Float32Array(128);
  for (let i = 0; i < rate; i += 128) mix.play(left, right);
  expect(mix.play(left, right)).toBe(false);
  expect([...left, ...right].some(Boolean)).toBe(false);
});

test("the ear follows the three nearest cars of a full grid, and a voice is silent while it changes its car", () => {
  const write = score(), all = [0, ...Array.from({ length: 19 }, (_, i) => 30 * (i + 1))];
  const car = (s, i) => ({ s: 1000 + s, offset: 0, h: suzuka.at(1000 + s).h, speed: 60, rpm: 6000 + i, gear: 5, ride: ride(vehicle("gt3"), axles), impact: 0 });
  const hear = (time) => {
    const row = write({ time, model: "gt3", cars: all.map(car) }, { camera: "chase" }, suzuka, 1 / 60);
    return rivals.map((at) => row[at.rpm] && Math.round(row[at.rpm] - 6000));
  };
  expect(hear(0)).toEqual([1, 2, 3]);
  // the fourth car is hardly nearer than the third, and then it passes.
  all[3] = 92;
  all[4] = 88;
  expect(hear(1 / 60)).toEqual([1, 2, 3]);
  all[4] = 70;
  expect([2, 3, 4].map((tick) => hear(tick / 60))).toEqual([[1, 2, 0], [1, 2, 0], [1, 2, 4]]);
});

test("at the crossing the ear hears that the other car is on the bridge", () => {
  const car = (s) => ({ s, offset: 0, h: suzuka.at(s).h, speed: 60, rpm: 6000, gear: 5, ride: ride(vehicle("gt3"), axles), impact: 0 });
  const row = score()({ time: 0, model: "gt3", cars: [car(2556), car(4932)] }, { camera: "cockpit" }, suzuka, 1 / 60);
  expect(Math.hypot(row[rivals[0].right], row[rivals[0].ahead])).toBeLessThan(0.5);
  expect(row[rivals[0].up]).toBeGreaterThan(5.5);
});
