// the whole sound of the game. it reads the rows of numbers that the pictures leave
// (row.js) and plays them a moment later, so a late picture changes nothing in the
// time between two blows. it knows no browser: the game runs it in the audio thread, and
// a test or a film runs it as fast as it can.
import { Body } from "./body.js";
import { Engine, engines } from "./engine.js";
import { Crowd, Place, Rotor } from "./place.js";
import { Rival } from "./rival.js";
import { Corner } from "./road.js";
import { models, own, rivals, size, tyres } from "./row.js";
import { clamp, ease, smooth } from "./tools.js";

const n = 128;

// how much of each voice reaches the ear behind the car, on its nose and in the seat.
// exhaust and dull: its level, and hertz where the car around the ear ends it. air: the
// tyres of the front and the rear axle through the open air. bone: what the car carries.
// lean: how far the two sides stand apart. back: metres from the car to the ear.
export const seats = [
  { exhaust: 1, dull: 18000, intake: 0.9, front: 0.52, rear: 0.7, bone: 0.7, wind: 1, metal: 0.8, place: 2.1, crowd: 2, lean: 0.62, back: 7 },
  { exhaust: 0.55, dull: 8000, intake: 2.4, front: 0.64, rear: 0.32, bone: 0.7, wind: 1.3, metal: 1, place: 1.7, crowd: 1.8, lean: 0.75, back: 0.5 },
  { exhaust: 0.8, dull: 3600, intake: 1.6, front: 0.3, rear: 0.3, bone: 1, wind: 0.72, metal: 1, place: 0.83, crowd: 0.9, lean: 0.7, back: 0.5 },
];

const tyreNames = Object.keys(tyres[0]), rivalNames = Object.keys(rivals[0]), carNames = Object.keys(own);

export class Mix {
  constructor(rate) {
    this.rate = rate;
    // the row at the start of the glide, the newest row and the values between them.
    this.old = new Float32Array(size);
    this.next = new Float32Array(size);
    this.now = new Float32Array(size);
    // the clock of the pictures: when the glide began, when it ends, and what plays now.
    this.since = this.due = this.time = 0;
    this.interval = 1 / 60;
    this.slack = 0.004;
    this.pace = 1;
    this.silence = 1;
    this.gain = 0;
    this.model = -1;
    this.crowd = new Crowd(rate);
    this.rotor = new Rotor(rate);
    this.events = Array.from({ length: 24 }, () => ({ time: Infinity, corner: 0, size: 0 }));
    this.car = {};
    this.tyre = tyres.map(() => ({}));
    this.rival = rivals.map(() => ({}));
    this.dry = new Float32Array(n);
    this.sides = [new Float32Array(n), new Float32Array(n)];
    this.bones = [new Float32Array(n), new Float32Array(n)];
    this.past = [new Float32Array(64), new Float32Array(64)];
    this.shade = [0, 0];
    this.seat = { ...seats[0] };
    this.dull = this.power = this.low = this.high = 0;
    this.light = 1;
  }

  build(model) {
    const { rate } = this, kind = engines[models[model]] ?? engines.gt3;
    this.model = model;
    this.engine = new Engine(kind, rate);
    this.corners = tyres.map((_, i) => new Corner(rate, i));
    this.body = new Body(rate);
    this.place = new Place(rate);
    this.others = rivals.map((_, i) => new Rival(kind, rate, i));
  }

  // a new row. from now on everything glides towards it.
  hear(row) {
    const { old, next, now } = this;
    const fresh = this.silence > 0.25 || row[own.cut] !== next[own.cut] || row[own.model] !== this.model;
    if (row[own.model] !== this.model) this.build(row[own.model]);
    if (!row[own.live]) {
      next[own.live] = 0;
      return;
    }
    const dt = clamp(row[own.dt], 0.001, 0.1);
    this.interval += (dt - this.interval) * 0.1;
    this.due += dt;
    const want = 1.1 * this.interval + this.slack;
    if (fresh) {
      old.set(row);
      now.set(row);
      this.time = this.due - want;
      for (const event of this.events) event.time = Infinity;
      if (this.silence > 0.25) this.gain = 0;
    } else {
      old.set(now);
      const off = this.due - this.time - want;
      // a long stall: start again from here. a small one: play a little faster or slower.
      if (Math.abs(off) > 0.09) this.time = this.due - want;
      this.pace = 1 + clamp(1.5 * off, -0.04, 0.04);
    }
    this.since = this.time;
    next.set(row);
    this.silence = 0;
    // the count of the teeth and the posts starts again now and then.
    for (const at of tyres) if (next[at.teeth] < old[at.teeth] - 2048) old[at.teeth] -= 4096;
    if (next[own.post] < old[own.post] - 128) old[own.post] -= 256;
    tyres.forEach((at, i) => {
      if (row[at.blow] > 0) this.plan(this.due - row[at.ago], i, row[at.blow]);
    });
    if (row[own.knock] > 0) this.plan(this.due - 0.5 * dt, 4, clamp(0.12 + row[own.knock] / 12, 0, 1));
    if (row[own.bang] > 0) this.plan(this.due - row[own.bangAgo], 5, row[own.bang]);
    rivals.forEach((at, i) => {
      if (row[at.bang] > 0) this.plan(this.due - row[at.bangAgo], 6 + i, row[at.bang]);
    });
  }

  // corner: a wheel, or 4 for the body, 5 for the pipes and more for those of the rivals.
  plan(time, corner, size) {
    const event = this.events.find((one) => one.time === Infinity) ?? this.events[0];
    event.time = time;
    event.corner = corner;
    event.size = size;
  }

  // the values at this moment, under their names. a glide that has arrived waits, only the
  // teeth of a kerb go on.
  read(until) {
    const { old, next, now, car, tyre, rival } = this;
    const p = (until - this.since) / Math.max(1e-4, this.due - this.since), q = Math.min(1, p);
    for (let i = 0; i < size; i++) now[i] = old[i] + (next[i] - old[i]) * q;
    for (const name of carNames) car[name] = now[own[name]];
    car.gear = next[own.gear];
    car.view = next[own.view];
    tyres.forEach((at, i) => {
      const t = tyre[i];
      t.from = t.to ?? now[at.teeth];
      for (const name of tyreNames) t[name] = now[at[name]];
      t.to = old[at.teeth] + (next[at.teeth] - old[at.teeth]) * Math.min(2, p);
      if (Math.abs(t.to - t.from) > 40) t.from = t.to;
    });
    rivals.forEach((at, i) => {
      for (const name of rivalNames) rival[i][name] = now[at[name]];
      rival[i].gear = next[at.gear];
    });
  }

  // the next 128 samples for both ears. false: it is silent.
  play(left, right) {
    const { rate, car, tyre, dry, sides, bones, past, seat } = this, seconds = n / rate;
    left.fill(0);
    right.fill(0);
    if (this.model < 0) return false;
    this.silence += seconds;
    const live = this.next[own.live] && this.silence < 0.25 ? 1 : 0;
    if (!live && this.gain < 1e-4) {
      this.gain = 0;
      this.silence = 1;
      return false;
    }
    const start = this.time;
    // when the picture is late, the clock stops at the last one and learns to wait longer.
    this.time += seconds * this.pace;
    if (this.time > this.due) this.slack = Math.min(0.06, this.slack + 0.25 * (this.time - this.due));
    else this.slack = Math.max(0.004, this.slack - 0.002 * seconds);
    this.read(this.time);
    for (const event of this.events) {
      if (event.time > this.time) continue;
      const i = clamp(Math.round(((event.time - start) / (this.time - start)) * n), 0, n - 1);
      if (event.corner < 4) this.corners[event.corner].strike(event.size, i);
      else if (event.corner === 4) this.body.strike(event.size);
      else (this.others[event.corner - 6]?.engine ?? this.engine).pop(event.size, i);
      event.time = Infinity;
    }

    const goal = seats[car.view] ?? seats[0];
    for (const key in goal) seat[key] += (goal[key] - seat[key]) * 0.05;
    const { engine, corners, body, place } = this, voice = engine.kind;
    engine.run(car.rpm, car.throttle, car.gear, car.slip);
    // on a crest the tyres only just touch the road and go quiet. when the car comes down again, they thump, front first.
    const light = 1 - 0.8 * smooth(-car.dip, 0.05, 0.5), landed = this.light < 0.7 && light > 0.85 ? 1 - this.light : 0;
    if (light < this.light || light > 0.98 || landed) this.light = light;
    let weight = 0;
    corners.forEach((corner, i) => {
      const t = tyre[i];
      weight += t.load;
      if (landed) corner.strike(landed, i < 2 ? 0 : Math.round((2.7 * rate) / Math.max(10, car.speed)));
      t.load *= light;
      corner.run(t, car.speed, voice, car.cuts, car.abs, car.brake);
    });
    body.run(car, weight / 9.81 - 1);

    // the four tyres on two sides. a driver who looks back has them the other way round.
    const flip = car.back > 0.5 ? 1 : 0;
    for (let side = 0; side < 2; side++) {
      const air = sides[side], bone = bones[side], front = corners[side ^ flip], rear = corners[2 + (side ^ flip)];
      for (let i = 0; i < n; i++) {
        air[i] = seat.front * front.air[i] + seat.rear * rear.air[i];
        bone[i] = seat.bone * (front.bone[i] + rear.bone[i]);
      }
    }
    // the head: the far ear hears a side later, weaker and without its edge.
    const wide = seat.lean, far = 1 - wide, c = ease(2600, rate), cd = ease(seat.dull, rate);
    const back = seat.back, reach = 1 + 0.25 * wide;
    const [windL, windR] = body.wind, late = Math.round(0.00026 * rate);
    let { dull } = this, [sl, sr] = this.shade;
    for (let i = 0; i < n; i++) {
      dull += (engine.exhaust[i] - dull) * cd;
      const middle = seat.exhaust * dull + seat.intake * engine.intake[i] + (body.loud ? seat.metal * body.metal[i] : 0);
      const l = sides[0][i], r = sides[1][i], bl = bones[0][i], br = bones[1][i];
      const p = (this.place.at + i) & 63;
      past[0][p] = l;
      past[1][p] = r;
      sl += (past[0][(p - late) & 63] - sl) * c;
      sr += (past[1][(p - late) & 63] - sr) * c;
      left[i] = middle + reach * l + far * sr + bl + (0.45 + 0.4 * far) * br + seat.wind * windL[i];
      right[i] = middle + reach * r + far * sl + br + (0.45 + 0.4 * far) * bl + seat.wind * windR[i];
      dry[i] = 0.9 * engine.exhaust[i] + 0.6 * (l + r) + 0.25 * (bl + br);
    }
    this.dull = dull;
    this.shade[0] = sl;
    this.shade[1] = sr;
    this.others.forEach((other, i) => other.run(this.rival[i], left, right, dry, 1.1));
    if (flip) place.run(dry, right, left, car, back, seat.place);
    else place.run(dry, left, right, car, back, seat.place);
    this.crowd.run(flip ? right : left, flip ? left : right, seat.crowd * car.crowdL, seat.crowd * car.crowdR, car.cheer);
    this.rotor.run(flip ? right : left, flip ? left : right, seat.crowd * car.rotorL, seat.crowd * car.rotorR);
    this.finish(left, right, live, seconds);
    return true;
  }

  // the level of the whole: a slow hand on the fader, then a soft ceiling.
  finish(left, right, live, seconds) {
    const { rate } = this;
    const open = 1 - Math.exp(-seconds / (live ? 0.06 : 0.045));
    const before = this.gain, attack = ease(28, rate), release = ease(0.7, rate);
    this.gain += (live - this.gain) * open;
    const step = (this.gain - before) / n;
    let { power } = this, g = before;
    for (let i = 0; i < n; i++) {
      g += step;
      const l = left[i], r = right[i], loud = 0.5 * (l * l + r * r);
      power += (loud - power) * (loud > power ? attack : release);
      // above the threshold three decibels more become one.
      const press = power > 0.02 ? (0.02 / power) ** 0.33 : 1, k = 0.66 * g * press;
      left[i] = ceiling(l * k);
      right[i] = ceiling(r * k);
    }
    this.power = power;
  }
}

// straight up to a half, then it bends and never reaches one.
function ceiling(x) {
  const a = Math.abs(x);
  if (a < 0.5) return x;
  const over = a - 0.5;
  return Math.sign(x) * (0.5 + (0.48 * over) / (over + 0.48));
}
