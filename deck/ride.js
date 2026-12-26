// one model of what every wheel meets. the simulation knows the weight of the car and
// the grip of its tyres. it does not know a kerb tooth or a stone, so here each wheel
// runs over the ground on its own tyre and spring. the wheels and the body on the
// screen, the cameras, the sound, the dust and the controller's motors all read this
// one object, so a kerb reaches every sense in the same moment, front axle first.
import { wheels } from "./chassis.js";
import { underTyre } from "./ground.js";
import { kerbTeeth, seam, stones, tooth, waves } from "./relief.js";

const G = 9.81;
const tick = 1 / 960;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// sink: metres that the body settles for one g more weight. roll and dive: radians for
// one g across and along. stop: metres until the bump rubbers take over. tyre: newtons
// that press it in by a metre. hub: kilograms of one wheel with its tyre and brake.
// floor: metres between the plank of the formula car and the road.
const cars = {
  gt3: { sink: 0.042, roll: 0.036, dive: 0.024, stop: 0.06, tyre: 330e3, hub: 47 },
  touring: { sink: 0.046, roll: 0.039, dive: 0.026, stop: 0.065, tyre: 320e3, hub: 47 },
  m3: { sink: 0.058, roll: 0.049, dive: 0.031, stop: 0.075, tyre: 310e3, hub: 50 },
  g63: { sink: 0.085, roll: 0.082, dive: 0.05, stop: 0.12, tyre: 340e3, hub: 68 },
  vector: { sink: 0.03, roll: 0.026, dive: 0.018, stop: 0.05, tyre: 330e3, hub: 45, mass: 1440 },
  formula: { sink: 0.0085, roll: 0.006, dive: 0.005, stop: 0.038, tyre: 270e3, hub: 27, mass: 808, floor: 0.036 },
};

function setup(spec) {
  if (cars[spec.id]) return cars[spec.id];
  if (spec.height >= 0.7) return cars.g63;
  if (spec.top >= 295) return cars.gt3;
  return cars.m3;
}

export function ride(spec, { front, rear, halfTrack }) {
  const set = setup(spec), mass = set.mass ?? spec.mass;
  // from here on everything is per kilogram of car, like the loads of the simulation.
  const stiff = set.tyre / mass, hub = set.hub / mass;
  const pull = G / set.sink, damp = 0.9 * Math.sqrt(pull);
  const nose = rear / (front + rear), settled = G / (4 * stiff);
  // squares of the radii of gyration, along and across the car.
  const long = front * rear, wide = 0.45 * halfTrack ** 2;
  const tyres = wheels.map((name, i) => ({
    name,
    loadKey: "load" + name,
    x: i < 2 ? front : -rear,
    y: i % 2 ? halfTrack : -halfTrack,
    share: (i < 2 ? nose : 1 - nose) / 2,
    load: G / 4,
    // its place on the road and the ground there, now and at the end of the last frame.
    s: 0, side: 0, kerb: 0, gravel: 0, grass: 0, ground: 0,
    lastS: 0, lastKerb: 0, lastLoose: 0, lastGround: 0,
    // what the ground adds to the height of the hub, and how fast it climbs.
    lift: 0, rate: 0,
    // the hub above the place where the tyre only just touches a flat road, and how
    // far the ground presses the tyre in.
    hub: -settled, squash: settled,
    // the tooth of a kerb under the tyre, in metres above the middle of all teeth, and
    // the hardest push of the ground in this frame, in newtons per kilogram.
    tooth: 0, push: 0,
    // a blow from one edge: from 0 to 1, and how many seconds before the end of the frame.
    blow: 0, ago: 0, joint: -1,
  }));
  // the body on its springs: metres up, radians nose up and right side up. scrape is
  // how hard its floor rubs over the road, from 0 to 1. dip: how many g the shape of the road
  // adds to its weight. it is above zero in a hollow and below zero on a crest.
  const body = { up: -settled, nose: 0, right: 0, scrape: 0, dip: 0 };
  // the part of it that comes from the ground or a wall, and its speeds.
  const shake = { up: 0, nose: 0, right: 0, upRate: 0, noseRate: 0, rightRate: 0 };
  // the last blow from a wall or a car: the change of speed in m/s, forward and to the
  // right, and the place on the body that took it, in metres from its middle.
  const knock = { force: 0, forward: 0, right: 0, x: 0, y: 0 };
  // how much the electronics work against wheels that lock under braking or spin under power, from 0 to 1.
  const help = { brake: 0, gas: 0 };
  // stands in for the springs of the simulation in a recording that lacks them.
  const slow = { weight: G, pitch: 0, roll: 0 };
  const before = { speed: 0, lateral: 0, yaw: 0, impact: 0 };
  let placed = false, spare = 0;

  function settle() {
    for (const t of tyres) {
      t.lastS = t.s;
      t.lastKerb = t.kerb;
      t.lastLoose = t.gravel + 0.4 * t.grass;
      t.lastGround = t.lift = t.ground;
      t.rate = t.tooth = t.push = t.blow = 0;
      t.joint = -1;
    }
    for (const part of [shake, knock, slow, help]) for (const key in part) part[key] = 0;
    slow.weight = G;
    placed = true;
  }

  // the place of each tyre and what it stands on.
  function place(car, track, dt, road) {
    const turn = car.h - road.h, sn = Math.sin(turn), cs = Math.cos(turn);
    const scale = Math.max(0.2, 1 - car.offset * road.bend);
    const jump = 4 + 2 * dt * Math.hypot(car.speed, car.lateral);
    for (const t of tyres) {
      t.lastS = t.s;
      t.lastKerb = t.kerb;
      t.lastLoose = t.gravel + 0.4 * t.grass;
      t.lastGround = t.ground;
      t.s = car.s + (cs * t.x - sn * t.y) / scale;
      t.side = car.offset + sn * t.x + cs * t.y;
      underTyre(track, t.s, t.side, t);
      // a wheel sinks into gravel before it rides on it.
      t.ground += waves(track, t.s, t.y) - 0.03 * t.gravel;
      if (Math.abs(t.s - t.lastS) > jump) placed = false;
    }
  }

  function weigh(car, dt, road) {
    const ease = 1 - Math.exp(-12 * dt);
    body.dip = (road.sag * car.speed ** 2) / G;
    slow.weight += (G + G * body.dip - slow.weight) * ease;
    slow.pitch += (car.ax - slow.pitch) * ease;
    slow.roll += (car.ay - slow.roll) * ease;
    for (const t of tyres) t.load = Math.max(0, car[t.loadKey] ?? slow.weight * t.share);
  }

  // the impact of the simulation only fades, so more of it is a new blow. the change of
  // speed tells where it came from, and the turn that it gave tells which corner took it.
  function strike(car, dt) {
    knock.force = 0;
    if (car.impact > before.impact + 0.3) {
      const forward = car.speed - before.speed - car.ax * dt;
      const right = car.lateral - before.lateral;
      const turn = long * (car.yaw - before.yaw);
      knock.force = car.impact;
      knock.forward = forward;
      knock.right = right;
      // a side blow is off the middle by its turn. a blow from ahead has its own lever.
      knock.x = Math.abs(right) > Math.abs(forward) ? clamp(turn / right, -2.2, 2.2) : -2.2 * Math.sign(forward);
      knock.y = Math.abs(right) > Math.abs(forward) ? -0.92 * Math.sign(right) : clamp(-turn / forward, -0.92, 0.92);
      // the tyres hold the bottom of the car, so its top goes on.
      shake.rightRate -= clamp(0.3 * right, -1.4, 1.4);
      shake.noseRate -= clamp(0.16 * forward, -0.8, 0.8);
      shake.upRate += 0.03 * Math.min(9, car.impact);
    }
    before.speed = car.speed;
    before.lateral = car.lateral;
    before.yaw = car.yaw;
    before.impact = car.impact;
  }

  // they let a wheel go and take it again in single steps of the simulation. the driver feels one long shudder.
  function assist(car, dt) {
    const follow = (now, want) => now + (want - now) * (1 - Math.exp(-(want > now ? 30 : 7) * dt));
    help.brake = follow(help.brake, car.brake > 0.1 ? clamp(((car.abs ?? 0) - 0.002) / 0.012, 0, 1) : 0);
    help.gas = follow(help.gas, car.throttle > 0.1 ? clamp((car.tc ?? 0) / 0.1, 0, 1) : 0);
  }

  // the moment inside this frame when a tyre meets the edge of a kerb or a seam.
  function edges(track, dt) {
    for (const t of tyres) {
      t.push = t.blow = 0;
      t.joint = -1;
      if (t.lastKerb < 0.5 && t.kerb >= 0.5) {
        t.blow = clamp(0.2 + Math.abs(t.ground - t.lastGround) / dt / 1.6, 0, 1);
        t.ago = (dt * (t.kerb - 0.5)) / (t.kerb - t.lastKerb);
      }
      const at = seam(track, t.lastS, t.s);
      if (at < 0) continue;
      t.joint = at;
      t.blow = Math.max(t.blow, 0.28);
      t.ago = dt * (1 - at);
    }
  }

  function roll(track, count) {
    const [pitch, deep] = kerbTeeth(track);
    for (let k = 1; k <= count; k++) {
      const p = k / count;
      let up = 0, tip = 0, lean = 0;
      for (const t of tyres) {
        const s = t.lastS + (t.s - t.lastS) * p;
        const kerb = t.lastKerb + (t.kerb - t.lastKerb) * p;
        const loose = t.lastLoose + (t.gravel + 0.4 * t.grass - t.lastLoose) * p;
        t.tooth = kerb > 0 ? kerb * deep * (tooth(s / pitch) - 2 / 3) : 0;
        let ground = t.lastGround + (t.ground - t.lastGround) * p + t.tooth;
        if (loose > 0) ground += loose * 0.045 * (stones(s * 1.9 + t.y * 37) - 0.5);
        if (t.joint >= 0 && t.joint <= p) {
          t.rate += 0.4;
          t.joint = -1;
        }
        // a tyre only pushes up. over a crest or behind a tooth it hangs in the air.
        const press = Math.max(-t.load, stiff * (ground - t.lift));
        const reach = t.lift - (shake.up + shake.nose * t.x + shake.right * t.y);
        const pace = t.rate - (shake.upRate + shake.noseRate * t.x + shake.rightRate * t.y);
        const spring = t.share * (pull * reach + damp * pace);
        t.rate += ((press - spring) / hub) * tick;
        t.lift += t.rate * tick;
        t.push = Math.max(t.push, Math.abs(press));
        up += spring;
        tip += spring * t.x;
        lean += spring * t.y;
      }
      shake.upRate += up * tick;
      shake.noseRate += (tip / long) * tick;
      shake.rightRate += (lean / wide) * tick;
      shake.up += shake.upRate * tick;
      shake.nose += shake.noseRate * tick;
      shake.right += shake.rightRate * tick;
    }
  }

  function pose(car) {
    let weight = 0;
    for (const t of tyres) {
      weight += t.load;
      t.hub = t.lift - t.load / stiff;
      t.squash = Math.max(0, t.ground - t.hub);
    }
    const sink = (set.sink * (weight - G)) / G;
    // the bump rubbers stop the body before the wheels reach the arches.
    body.up = shake.up - settled - sink / (1 + (sink / set.stop) ** 4) ** 0.25;
    body.nose = shake.nose + (set.dive * (car.pitch ?? slow.pitch)) / G;
    body.right = shake.right + (set.roll * (car.roll ?? slow.roll)) / G;
    const low = -body.up + Math.max(-0.9 * body.nose, 1.4 * body.nose);
    body.scrape = set.floor ? clamp((low - set.floor) / 0.006, 0, 1) : 0;
  }

  function step(car, track, dt, road) {
    place(car, track, dt, road);
    if (!placed) settle();
    if (dt > 0) {
      weigh(car, dt, road);
      strike(car, dt);
      assist(car, dt);
      edges(track, dt);
      spare += Math.min(dt, 0.1);
      const count = Math.floor(spare / tick);
      spare -= count * tick;
      roll(track, count);
    }
    pose(car);
  }

  // a car on show stands on its own weight.
  function rest() {
    for (const t of tyres) {
      t.kerb = t.gravel = t.grass = t.ground = 0;
      t.load = G * t.share;
    }
    settle();
    pose({});
    placed = false;
  }

  return { tyres, body, shake, knock, help, step, rest };
}
