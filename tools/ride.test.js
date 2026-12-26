import { expect, test } from "bun:test";
import { vehicle } from "../deck/models.js";
import { roadContact } from "../deck/ground.js";
import { ride } from "../deck/ride.js";
import { surveyed } from "../deck/track.js";

const axles = { front: 1.24, rear: 1.217, halfTrack: 0.79 };
const spa = await surveyed("spa");

// a car on rails: it holds one line beside the middle of the road at one speed.
function rails({ from, to, offset, speed, hz = 60, id = "gt3", each }) {
  const model = ride(vehicle(id), axles), dt = 1 / hz;
  const car = { s: from, offset, speed, lateral: 0, yaw: 0, ax: 0, ay: 0, impact: 0 };
  for (let time = 0; car.s < to; time += dt) {
    const road = roadContact(spa, car.s, offset);
    car.h = road.h;
    model.step(car, spa, dt, road);
    each?.(model, time, car);
    car.s += (speed * dt) / (1 - offset * road.bend);
  }
  return model;
}

// the exact times at which each tyre was struck.
function blows(options) {
  const seen = { FL: [], FR: [], RL: [], RR: [] };
  rails({
    ...options,
    each(model, time) {
      for (const tyre of model.tyres) if (tyre.blow) seen[tyre.name].push(time - tyre.ago);
    },
  });
  return seen;
}

test("the rear axle meets a joint one wheelbase after the front axle, at any speed and frame rate", () => {
  for (const speed of [12, 38, 71]) {
    for (const hz of [30, 60, 144]) {
      const { FL, FR, RL, RR } = blows({ from: 5290, to: 5330, offset: 0.4, speed, hz });
      expect([FL, FR, RL, RR].map((hits) => hits.length)).toEqual([1, 1, 1, 1]);
      const gap = (axles.front + axles.rear) / speed;
      expect(Math.abs(RL[0] - FL[0] - gap)).toBeLessThan(0.0004);
      expect(Math.abs(RR[0] - FR[0] - gap)).toBeLessThan(0.0004);
    }
  }
});

// the kerb on the right side of raidillon begins at 1104 metres.
const raidillon = { from: 1085, to: 1135, offset: spa.at(1120).half - 0.1 - axles.halfTrack };

test("only the wheels on a kerb feel its teeth", () => {
  const { FL, FR, RL, RR } = blows({ ...raidillon, offset: raidillon.offset + 0.5, speed: 40 });
  expect([FL.length, FR.length, RL.length, RR.length]).toEqual([0, 1, 0, 1]);
  expect(Math.abs(RR[0] - FR[0] - (axles.front + axles.rear) / 40)).toBeLessThan(0.004);
  let left = 0, right = 0;
  rails({
    ...raidillon,
    offset: raidillon.offset + 0.5,
    speed: 40,
    each({ tyres: [fl, fr] }, time, { s }) {
      if (s < 1112) return;
      left = Math.max(left, fl.push);
      right = Math.max(right, fr.push);
    },
  });
  expect(right).toBeGreaterThan(4 * left);
});

test("a kerb lifts its own corner of the car, and the body answers after the wheel", () => {
  let wheel, body;
  const last = rails({
    ...raidillon,
    offset: raidillon.offset + 0.6,
    speed: 30,
    each({ tyres, shake }, time) {
      if (tyres[1].lift > 0.012) wheel ??= time;
      if (shake.up > 0.004) body ??= time;
    },
  });
  expect(wheel).toBeLessThan(body);
  expect(last.body.right).toBeGreaterThan(0.004);
});

test("the springs do not depend on the frame rate", () => {
  const poses = [30, 60, 120, 144].map((hz) => {
    const seen = [];
    rails({
      ...raidillon,
      offset: raidillon.offset + 0.5,
      speed: 45,
      hz,
      each({ body }, time) {
        const at = Math.round(time * 1000);
        if (at >= 200 && seen.length < 4 && at >= 200 + 200 * seen.length) seen.push([at, body.up, body.right]);
      },
    });
    return seen;
  });
  for (const pose of poses.slice(1)) {
    for (const [i, [at, up, right]] of pose.entries()) {
      if (Math.abs(at - poses[0][i][0]) > 8) continue;
      expect(Math.abs(up - poses[0][i][1])).toBeLessThan(0.003);
      expect(Math.abs(right - poses[0][i][2])).toBeLessThan(0.004);
    }
  }
});

test("weight presses the body and its tyres down, and a pause holds them", () => {
  const model = ride(vehicle("gt3"), axles);
  const road = roadContact(spa, 1700, 0);
  const car = { s: 1700, offset: 0, h: road.h, speed: 0, lateral: 0, yaw: 0, ax: 0, ay: 0, impact: 0, pitch: 0, roll: 0 };
  const load = (each) => Object.assign(car, { loadFL: each, loadFR: each, loadRL: each, loadRR: each });
  for (let i = 0; i < 200; i++) model.step(load(2.4525), spa, 1 / 60, road);
  const { up } = model.body, { squash } = model.tyres[0];
  for (let i = 0; i < 200; i++) model.step(load(4.4), spa, 1 / 60, road);
  expect(model.body.up).toBeLessThan(up - 0.025);
  expect(model.tyres[0].squash).toBeGreaterThan(squash + 0.006);
  const held = JSON.stringify([model.body, model.tyres.map((tyre) => tyre.hub)]);
  for (let i = 0; i < 20; i++) model.step(car, spa, 0, road);
  expect(JSON.stringify([model.body, model.tyres.map((tyre) => tyre.hub)])).toBe(held);
  // a car that is put back on the road arrives at rest.
  car.s = 3200;
  model.step(car, spa, 1 / 60, roadContact(spa, 3200, 0));
  expect(model.tyres.every((tyre) => tyre.blow === 0 && Math.abs(tyre.rate) < 0.2)).toBe(true);
});

test("a wall answers from its own side and its own end of the car", () => {
  for (const side of [-1, 1]) {
    const model = ride(vehicle("gt3"), axles);
    const road = roadContact(spa, 1700, 0);
    const car = { s: 1700, offset: 0, h: road.h, speed: 40, lateral: 4 * side, yaw: 0, ax: 0, ay: 0, impact: 0 };
    model.step(car, spa, 1 / 60, road);
    // the rear corner touches first: the car is pushed away from the wall and its tail with it.
    car.lateral = -1.2 * side;
    car.yaw = 1.9 * side;
    car.impact = 5.2;
    model.step(car, spa, 1 / 60, road);
    expect(model.knock.force).toBe(5.2);
    expect(Math.sign(model.knock.y)).toBe(side);
    expect(model.knock.x).toBeLessThan(-0.4);
    expect(Math.sign(model.shake.rightRate)).toBe(side);
    model.step(car, spa, 1 / 60, road);
    expect(model.knock.force).toBe(0);
  }
});
