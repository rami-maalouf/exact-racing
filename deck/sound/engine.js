// an engine is a row of small explosions. each cylinder fires at its own angle of the
// crank and pushes a pulse of hot gas into its pipe. the pipes ring, the pulses steepen
// into shocks, and the body of the car colours them. so the pitch, the growl and the
// howl all come from the crank, the pipes and the throttle, and nothing is a loop.
import { clamp, ease, Filter, Noise, smooth } from "./tools.js";

// sing, scrub: how its tyres sound at the limit. slicks scrub, road tyres sing.
// fires: degrees of a cycle of 720 at which the cylinders fire, and the pipe of each.
// odd: how unlike the cylinders are. wild, jitter: how much one bang differs from the next
// in size and in time. blow: milliseconds of the first burst of gas. push: the slower push
// of the piston. second: how much of the second pipe the ear gets. pipe, tail: milliseconds
// that a wave needs there and back, and how much of it returns. edge: how hard a pulse
// steepens. hiss: gas that rushes. body: peaks of the car as [hertz, width, decibels].
// dark, bright: where the sound ends without and with throttle. intake: the breath, its two
// resonances and its level. whine: gear teeth. turbo, crackle, valves: levels.
export const engines = {
  gt3: {
    redline: 9000, sing: 0.5, scrub: 1,
    fires: [0, 120, 240, 360, 480, 600], pipes: [0, 1, 0, 1, 0, 1],
    odd: 0.27, wild: 0.036, jitter: 0.012, blow: 0.35, push: 0.1, second: 1, pipe: [1.67, 1.2, 0.64], tail: [15, 0.47], edge: 4, hiss: 1.3,
    body: [[182, 1.2, -1.4], [687, 2, 9.1], [752, 1.6, 6.1], [1550, 1.4, 4.6], [3190, 1.8, 5.1]],
    dark: 1400, bright: 4700, intake: [430, 1.1, 230, 0.9, 1],
    whine: [0.0262, 23], turbo: 0, crackle: 0.5, valves: 0.5, shift: 0.077, level: 0.69,
  },
  touring: { like: "gt3", crackle: 0.35, whine: [0.03, 23], level: 0.62 },
  m3: {
    redline: 7200, sing: 1, scrub: 0.7,
    fires: [0, 120, 240, 360, 480, 600], pipes: [0, 1, 0, 1, 0, 1],
    odd: 0.28, wild: 0.02, jitter: 0.014, blow: 0.8, push: 1.02, second: 0.54, pipe: [2.48, 6.34, 0.23], tail: [13.2, 0.23], edge: 4, hiss: 0.51,
    body: [[105, 1.2, -1], [299, 1.5, 7.5], [1210, 2.4, 9.8], [1960, 1.6, 3.8], [5380, 1.4, 2.5]],
    dark: 1400, bright: 4000, intake: [340, 1.1, 170, 0.9, 0.6],
    whine: [0.0116, 27], turbo: 0.25, crackle: 0.9, valves: 0.25, shift: 0.114, level: 0.82,
  },
  g63: {
    redline: 6500, sing: 1.1, scrub: 0.8,
    // the two banks of a cross plane v8 fire unevenly. that is its burble.
    fires: [0, 90, 180, 270, 360, 450, 540, 630], pipes: [0, 1, 0, 0, 1, 0, 1, 1],
    odd: 0.63, wild: 0.2, jitter: 0.016, blow: 0.35, push: 1.8, second: 1, pipe: [2.1, 4.19, 0.78], tail: [12.4, 0.21], edge: 3.38, hiss: 0.41,
    body: [[67, 1.2, 3.9], [232, 1.4, 10], [605, 1.6, 1.6], [624, 1.6, 6.7], [2130, 1.3, 2.5]],
    dark: 1800, bright: 2500, intake: [250, 1.1, 120, 0.9, 0.65],
    whine: [0.0232, 31], turbo: 0.12, crackle: 1, valves: 0.15, shift: 0.165, level: 0.61,
  },
  vector: {
    redline: 8200, sing: 0.7, scrub: 0.9,
    fires: [0, 90, 180, 270, 360, 450, 540, 630], pipes: [0, 1, 0, 1, 0, 1, 0, 1],
    odd: 0.2, wild: 0.05, jitter: 0.01, blow: 0.3, push: 0.44, second: 1, pipe: [2.2, 2.5, 0.68], tail: [5, 0.2], edge: 2.2, hiss: 0.46,
    body: [[130, 1.2, 2.5], [520, 1.6, 4], [1150, 2, 4.5], [2400, 1.8, 3.4], [4300, 1.4, 2]],
    dark: 1500, bright: 6600, intake: [460, 1.1, 240, 0.9, 0.8],
    whine: [0.07, 21], turbo: 0, crackle: 0.6, valves: 0.4, shift: 0.06, level: 1,
  },
  formula: {
    redline: 13000, sing: 0.3, scrub: 1,
    // a v6 with 90 degrees between its banks: pulses in pairs, 90 and 150 degrees apart.
    fires: [0, 90, 240, 330, 480, 570], pipes: [0, 1, 0, 1, 0, 1],
    odd: 0.24, wild: 0.1, jitter: 0.021, blow: 0.21, push: 0.25, second: 1, pipe: [1.55, 1.66, 0.452], tail: [3.52, 0.207], edge: 2, hiss: 0.45,
    body: [[160, 1.2, 1.2], [520, 1.8, 4.1], [1080, 2, 3.5], [2300, 1.8, 1.7], [4200, 1.4, 0.6]],
    dark: 1900, bright: 4800, intake: [600, 1.1, 280, 0.9, 0.3],
    whine: [0.0779, 19], turbo: 0.8, crackle: 0.55, valves: 0.2, shift: 0.035, level: 1,
  },
  // stock-car v8s, grand tourers and radiator springs locals.
  mcqueen: { like: "vector", redline: 8600, shift: 0.1, crackle: 0.75 },
  "jackson-storm": { like: "vector", redline: 8600, shift: 0.1, turbo: 0.18, crackle: 0.65 },
  "cruz-ramirez": { like: "vector", redline: 8600, shift: 0.1, crackle: 0.6 },
  "snot-rod": { like: "g63", redline: 7200, shift: 0.1, crackle: 1.0, level: 0.72 },
  dj: { like: "m3", redline: 6800, shift: 0.1, turbo: 0.35 },
  "shu-todoroki": { like: "gt3", redline: 9500, shift: 0.08, crackle: 0.7 },
  "bobby-swift": { like: "vector", redline: 8600, shift: 0.1, crackle: 0.65 },
  "tow-mater": { like: "g63", redline: 4200, shift: 0.16, odd: 0.35, wild: 0.08, crackle: 0.8 },
  "doc-hudson": { like: "g63", redline: 6200, shift: 0.12, odd: 0.4, wild: 0.1, crackle: 0.55 },
  sally: { like: "gt3", redline: 7200, shift: 0.1, crackle: 0.35 },
  sarge: { like: "m3", redline: 5000, shift: 0.16, turbo: 0, crackle: 0.4 },
  fillmore: { like: "m3", redline: 4800, shift: 0.16, turbo: 0, crackle: 0.25 },
  guido: { like: "m3", redline: 3200, shift: 0.1, turbo: 0, crackle: 0.2 },
  "larry-rv": { like: "g63", redline: 4500, shift: 0.16, odd: 0.35, wild: 0.08, crackle: 0.3 },
  "leak-less-52": { like: "vector", redline: 8600, shift: 0.1, crackle: 0.65 },
  "rpm-64": { like: "vector", redline: 8600, shift: 0.1, crackle: 0.65 },
};
for (const [id, kind] of Object.entries(engines)) {
  if (kind.like) engines[id] = { ...engines[kind.like], ...kind };
}

const long = 2048, mask = long - 1;

export class Engine {
  constructor(kind, rate, seed = 1) {
    this.kind = kind;
    this.rate = rate;
    this.noise = new Noise(seed * 7 + 3);
    this.exhaust = new Float32Array(128);
    this.intake = new Float32Array(128);
    // the cylinders in the order of the crank. no two are alike.
    this.at = Float64Array.from(kind.fires, (degrees) => 0.02 + (degrees + 14 * kind.odd * this.noise.next()) / 720);
    this.pipes = Uint8Array.from(kind.pipes);
    this.size = Float32Array.from(kind.fires, () => 1 + kind.odd * this.noise.next());
    this.turn = this.next = this.step = this.early = 0;
    // pulses, pipes, tail and the slow parts of the sound, one place for each pipe.
    this.rest = new Float32Array(2);
    this.gas = new Float32Array(8);
    this.lines = [new Float32Array(long), new Float32Array(long), new Float32Array(long)];
    this.loss = new Float32Array(3);
    this.place = 0;
    this.delay = [kind.pipe[0], kind.pipe[1], kind.tail[0]].map((ms) => (ms / 1000) * rate);
    this.body = kind.body.map(([hz, width, decibels]) => {
      const lift = 10 ** (decibels / 40), filter = new Filter(rate, hz, width * lift);
      filter.gain = lift * lift - 1;
      return filter;
    });
    const [runner, narrow, box, wide] = kind.intake;
    this.runner = new Filter(rate, runner, narrow);
    this.box = new Filter(rate, box, wide);
    this.tick = new Filter(rate, 4200, 0.8);
    this.whistle = new Filter(rate, 5000, 1.2);
    this.thin = this.soft = this.softer = 0;
    this.gear = this.cut = this.blip = this.heat = this.bang = this.clack = 0;
    this.fuel = 0;
    this.fuelAt = -1;
    this.load = this.spool = this.waste = this.shaft = this.mesh = this.stutter = this.sway = this.drift = 0;
  }

  // fuel goes off in the pipe at sample i of the next block.
  pop(size, i) {
    this.fuel = size;
    this.fuelAt = i;
  }

  // one block of 128 samples. load is the throttle from 0 to 1, slip the share of the
  // ignition that the traction control takes away. sharp: false leaves out what nobody
  // hears from another car.
  run(rpm, throttle, gear, slip, sharp = true) {
    const { kind, rate, noise, exhaust, intake, at, pipes, size, rest, gas, lines, loss, body } = this;
    const n = exhaust.length, seconds = n / rate;
    const revs = clamp(rpm / kind.redline, 0.05, 1.1);

    // a shift up cuts the ignition for a moment, a shift down needs a stab of throttle.
    if (gear > this.gear && this.gear > 0) {
      this.cut = kind.shift;
      this.heat = Math.max(this.heat, 0.8 * throttle);
    } else if (gear < this.gear && gear > 0 && revs > 0.4) this.blip = 0.13;
    this.gear = gear;
    this.blip = Math.max(0, this.blip - seconds);
    const shifting = this.cut > 0;
    this.cut = Math.max(0, this.cut - seconds);
    // at the limit the ignition stops and starts.
    this.stutter = revs > 0.995 && throttle > 0.5 ? (this.stutter + seconds * 13) % 1 : 0;
    const want = shifting || this.stutter > 0.55 ? 0 : Math.max(throttle, this.blip > 0 ? 0.65 : 0);
    const before = this.load;
    this.load += (want - this.load) * (1 - Math.exp(-seconds / (want > this.load ? 0.022 : 0.03)));
    const load = this.load;
    // unburnt fuel in a hot pipe goes off after the throttle closes.
    this.heat += (load * revs - this.heat) * (load > 0.3 ? 3 : 1.1) * seconds;
    const pops = load < 0.25 && revs > 0.33 ? kind.crackle * smooth(this.heat, 0.12, 0.7) * (shifting ? 0.5 : 0.42) : 0;

    const power = (0.24 + 0.76 * load ** 0.8) * (0.42 + 0.58 * revs);
    const rough = kind.wild + 0.5 * (1 - load) * (1 - revs) ** 2 + 0.1 * (1 - load);
    const cb = 1 - Math.exp(-1000 / (kind.blow * rate));
    // a crank never turns quite evenly: the gears, the tyres and the road pull at it.
    this.drift += (noise.next() - this.drift) * (1 - Math.exp(-40 * seconds));
    this.sway += (this.drift - this.sway) * (1 - Math.exp(-40 * seconds));
    const pace = ((rpm / 120) * (1 + 0.06 * this.sway)) / rate;
    const from = this.step || pace, slope = (pace - from) / n;
    const cp = 1 - Math.exp(-from * 13);
    const kb = 2.7 / cb, kp = (2.7 * kind.push) / cp;
    const ring = kind.pipe[2], echo = kind.tail[1], edge = kind.edge * (0.6 + 0.8 * load);
    const hiss = kind.hiss * (0.35 + 0.65 * load);
    const cl = ease(3200 + 2600 * load, rate), ch = ease(55, rate);
    const cs = ease(kind.dark + (kind.bright - kind.dark) * Math.min(1, 0.75 * load + 0.35 * revs * revs), rate);
    const fade = Math.exp(-1000 / (3.5 * rate)), snap = Math.exp(-1000 / (0.9 * rate));
    const breath = kind.intake[4] * load ** 0.7 * (0.3 + 0.7 * revs);

    // the compressor turns up slowly, and its air must go somewhere when the throttle shuts.
    this.spool += (load * (0.3 + 0.7 * revs) - this.spool) * seconds * (load > this.spool ? 4.5 : 1.6);
    if (before > 0.45 && load < 0.45 && want < 0.2) this.waste = Math.max(this.waste, this.spool);
    this.waste *= Math.exp(-seconds / 0.13);
    const spin = ((1700 + 4300 * this.spool) * (kind.shift < 0.05 ? 0.62 : 1)) / rate;
    const whistle = kind.turbo * this.spool * this.spool * 0.05, sigh = kind.turbo * this.waste * 0.6;
    const teeth = ((rpm / 60) * kind.whine[1]) / rate;
    const whine = kind.whine[0] * (0.25 + 0.75 * Math.abs(load - 0.1)) * revs;
    const valves = kind.valves * 0.5 * revs ** 1.4, loud = 0.4 * kind.level * (0.5 + 0.5 * load);

    let { turn, next, early, place, thin, soft, softer, bang, clack, mesh, shaft } = this, step = from;
    const [d0, d1, d2] = this.delay, [l0, l1, l2] = lines;
    const w0 = Math.floor(d0), f0 = d0 - w0, w1 = Math.floor(d1), f1 = d1 - w1, w2 = Math.floor(d2), f2 = d2 - w2;
    const count = at.length;
    for (let i = 0; i < n; i++) {
      step += slope;
      turn += step;
      let a = rest[0], b = rest[1];
      rest[0] = rest[1] = 0;
      while (turn >= at[next] - early) {
        // the pulse falls between two samples.
        const part = Math.min(1, (turn - at[next] + early) / step);
        let blow = size[next] * power * (1 + rough * (noise.next() + noise.next()));
        if (slip > 0 && 0.5 + 0.5 * noise.next() < 0.7 * slip) blow *= 0.1;
        if (pops > 0 && 0.5 + 0.5 * noise.next() < pops * 0.3) {
          const size = 0.5 + 0.5 * noise.next();
          blow += 0.5 + 1.6 * size * size;
          bang = Math.max(bang, 0.25 + 0.9 * size * size);
        }
        clack = 1;
        if (pipes[next]) {
          b += blow * part;
          rest[1] += blow * (1 - part);
        } else {
          a += blow * part;
          rest[0] += blow * (1 - part);
        }
        early = kind.jitter * noise.next();
        if (++next === count) {
          next = 0;
          turn -= 1;
        }
      }
      if (i === this.fuelAt) {
        a += 1.2 + 2.2 * this.fuel;
        b += 1.2 * this.fuel;
        bang = Math.max(bang, 0.4 + this.fuel);
        this.fuelAt = -1;
      }
      // the burst and the push of each pipe.
      gas[0] += (a - gas[0]) * cb;
      gas[1] += (gas[0] - gas[1]) * cb;
      gas[2] += (a - gas[2]) * cp;
      gas[3] += (gas[2] - gas[3]) * cp;
      gas[4] += (b - gas[4]) * cb;
      gas[5] += (gas[4] - gas[5]) * cb;
      gas[6] += (b - gas[6]) * cp;
      gas[7] += (gas[6] - gas[7]) * cp;
      let left = gas[1] * kb + gas[3] * kp, right = gas[5] * kb + gas[7] * kp;
      const white = noise.next();
      bang *= fade;
      left += white * (hiss * left * left + bang);
      right -= white * (hiss * right * right + 0.6 * bang);
      // a wave runs to the open end and comes back upside down.
      const p = place & mask;
      loss[0] += (l0[(p - w0) & mask] * (1 - f0) + l0[(p - w0 - 1) & mask] * f0 - loss[0]) * cl;
      loss[1] += (l1[(p - w1) & mask] * (1 - f1) + l1[(p - w1 - 1) & mask] * f1 - loss[1]) * cl;
      loss[2] += (l2[(p - w2) & mask] * (1 - f2) + l2[(p - w2 - 1) & mask] * f2 - loss[2]) * cl;
      l0[p] = left - ring * loss[0];
      l1[p] = right - ring * loss[1];
      let x = l0[p] + kind.second * l1[p] - echo * loss[2];
      l2[p] = x;
      place++;
      thin += (x - thin) * ch;
      x = (x - thin) * edge;
      x /= Math.sqrt(1 + x * x);
      for (let k = 0; k < 5; k++) x += body[k].gain * body[k].run(x);
      soft += (x - soft) * cs;
      softer += (soft - softer) * cs;
      exhaust[i] = loud * (0.35 * soft + 0.65 * softer);

      if (!sharp) continue;
      // the driver sits nearer to the breath of one bank.
      const pull = (1.2 * a + 0.8 * b) * breath;
      const howl = this.runner.run(pull * 9), chest = this.box.run(pull * 12);
      clack *= snap;
      let y = howl + chest + white * 0.1 * breath * (0.3 + Math.abs(howl)) + this.tick.run(white * clack) * valves;
      if (whine) {
        mesh = (mesh + teeth) % 1;
        const angle = 2 * Math.PI * mesh;
        y += whine * (Math.sin(angle) + 0.3 * Math.sin(2 * angle));
      }
      if (whistle > 1e-5 || sigh > 1e-4) {
        shaft = (shaft + spin * (1 + 0.004 * white)) % 1;
        y += whistle * Math.sin(2 * Math.PI * shaft) + sigh * this.whistle.run(white);
      }
      intake[i] = 0.4 * y;
    }
    Object.assign(this, { turn, next, early, place, thin, soft, softer, bang, clack, mesh, shaft, step: pace });
  }
}
