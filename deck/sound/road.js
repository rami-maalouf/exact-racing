// what one tyre says. its tread hums and hisses on the asphalt, sings when it comes close
// to its grip and howls beyond it, rattles over the teeth of a kerb and grinds through
// stones. each corner of the car has its own voice, so a blow comes from the wheel that
// took it. air is what the open air carries to the ear, bone what the car itself carries.
import { tooth } from "../relief.js";
import { clamp, ease, Filter, Noise, smooth, wave } from "./tools.js";

const n = 128;
// a front tyre sings higher than a rear one, so the ear knows which axle lets go.
const songs = [[1090, 1560], [1130, 1620], [800, 1210], [830, 1255]];
// a sliding tyre: how unsteady its tones are, how much louder they grow, how much it hisses.
const rough = 0.25, scream = 2.2, hiss = 0.5;

export class Corner {
  constructor(rate, i) {
    this.rate = rate;
    this.noise = new Noise(i + 11);
    this.air = new Float32Array(n);
    this.bone = new Float32Array(n);
    this.song = songs[i];
    const filter = (hz, q) => new Filter(rate, hz, q);
    this.rumble = filter(82, 0.7);
    this.hum = filter(900, 0.8);
    this.scrub = filter(560, 0.9);
    this.whistle = filter(this.song[0], 14);
    this.grit = filter(2900, 0.7);
    this.pebbles = filter(950, 0.9);
    this.pan = filter(610 + 60 * i, 9);
    this.swish = filter(520, 0.6);
    // the shell of the car answers a blow.
    this.thud = filter(66 + 3 * i, 1.7);
    this.thump = filter(148 + 7 * i, 1.4);
    this.knock = filter(415 + 20 * i, 1.7);
    this.slap = filter(1350, 0.7);
    this.first = this.second = this.tone = this.driftA = this.driftB = this.flutter = 0;
    this.sing = this.howl = this.level = this.height = this.lastSlope = 0;
    this.hit = this.age = this.click = 0;
    // the electronics let left and right go in turn, never quite on time. most of it is in front.
    this.beat = 0.5 * (i % 2);
    this.bite = i < 2 ? 1 : 0.4;
    this.haste = 14;
    this.length = Math.round(0.0045 * rate);
  }

  // a hard edge meets the tyre at sample i of the next block.
  strike(size, i) {
    this.hit = size;
    this.age = -i;
  }

  // use: share of the grip. from, to: the teeth of the kerb at the ends of this block.
  // abs: how much the electronics work. brake: the pedal.
  run(t, speed, voice, cuts, abs, brake) {
    const { air, bone, noise, rate } = this;
    air.fill(0);
    bone.fill(0);
    const press = clamp(t.load / 2.45, 0, 3);
    const pace = Math.min(1.25, speed / 70), weight = press ** 0.6;
    const loose = clamp(t.gravel + t.grass, 0, 1), hard = 1 - loose;
    const still = speed < 0.4 && !this.hit;
    if (still && this.level < 1e-4) return;

    // the voices of the road, each only while it is there.
    const before = this.level;
    this.level = still ? 0 : pace ** 1.4 * weight ** 0.4;
    const dl = (this.level - before) / n;
    // more weight comes through the springs much louder than through the air, and a tyre that floats goes quiet.
    const hum = 0.42 * (0.25 + 0.75 * hard) * (0.4 + 0.6 * pace) * press ** 0.3;
    const rumble = 1.5 * (1 + 2.2 * t.gravel + t.grass) * press ** 1.2;
    this.hum.tune(620 + 5.5 * speed, 0.75);

    const near = hard * smooth(speed, 2, 10) * Math.min(1.35, weight);
    const sing0 = this.sing, howl0 = this.howl;
    const slides = smooth(t.use, 1, 2.2);
    // the last tenth before the limit is what a driver listens for.
    // the slower the car, the less there is to rub off, so the hiss of the braking fades with the speed.
    const rub = near * (1 - 0.75 * brake * Math.max(0, 1 - pace));
    this.sing = rub * smooth(t.use, 0.7, 1.06) * (1.9 * voice.sing + scream * slides);
    this.howl = hiss * voice.scrub * rub * smooth(t.use, 0.9, 2.1) * (0.5 + 0.5 * pace);
    if (abs > 0.05 && speed > 2) {
      // fourteen times a second the brakes let go and bite again: the tread chirps and the pedal knocks.
      const was = this.beat % 1;
      this.beat = was + (this.haste * n) / rate;
      if (this.beat >= 1 && !this.hit) {
        const luck = noise.next();
        this.strike((0.05 + 0.17 * abs) * this.bite * (0.8 + 0.4 * luck) * Math.min(1, speed / 45), Math.floor(((1 - was) * rate) / this.haste));
        this.haste = 14 * (1 + 0.22 * luck);
      }
      if (this.beat % 1 > 0.5) this.sing *= 1 - 0.8 * abs;
      else this.howl += 0.3 * abs * rub * pace;
    }
    const singing = this.sing > 1e-3 || sing0 > 1e-3, howling = this.howl > 1e-3 || howl0 > 1e-3;
    this.driftA = 0.86 * this.driftA + 0.14 * noise.next();
    this.driftB = 0.9 * this.driftB + 0.1 * noise.next();
    this.flutter += (Math.abs(noise.next()) - this.flutter) * 0.35;
    const shiver = 0.3 + rough * slides;
    const sharpness = (1 + 0.0016 * (speed - 25)) * (1 - 0.05 * slides);
    const f1 = (this.song[0] * sharpness * (1 + 0.22 * this.driftA)) / rate;
    const f2 = (this.song[1] * sharpness * (1 + 0.26 * this.driftB)) / rate;
    if (singing) this.whistle.tune(f1 * rate, 14);
    const a1 = 0.75 + 1.5 * this.driftB, a2 = 0.5 - 1.7 * this.driftB;
    const chop = 0.45 + 1.1 * this.flutter;

    // the slope of the tooth under the tyre is the push that it gives.
    const step = (t.to - t.from) / n, teeth = t.kerb > 0.01 && step > 1e-6;
    // a very fast tyre flies from one tooth to the next and no longer falls between them.
    const fall = speed < 40 ? 0.3 + (0.7 * speed) / 40 : Math.min(1, 50 / speed) ** 1.5;
    const deep = t.kerb * (t.deep / 0.011) ** 0.7 * fall * Math.min(1.3, weight);
    if (teeth) this.height = tooth(t.from);

    const grains = (t.gravel * speed * 15) / rate, clods = (t.grass * speed * 1.6) / rate;
    const spray = 0.32 * t.gravel * Math.min(1, speed / 30);
    const lawn = 0.55 * t.grass * Math.min(1, speed / 40);
    const groove = cuts > 60 ? 0.05 * pace * weight * hard : 0, turn = cuts / rate;

    let { first, second, tone, height, hit, age, click, lastSlope } = this, level = before;
    let sing = sing0, howl = howl0;
    const ds = (this.sing - sing0) / n, dh = (this.howl - howl0) / n;
    const fade = Math.exp(-1000 / (3 * rate));
    for (let i = 0; i < n; i++) {
      const white = noise.next();
      level += dl;
      this.rumble.run(white);
      let force = 0, out = this.hum.run(white) * hum * level, low = this.rumble.low * rumble * level;
      if (singing || howling) {
        sing += ds;
        howl += dh;
        const jitter = noise.next();
        first += f1 * (1 + shiver * jitter);
        second += f2 * (1 + shiver * white);
        const u = wave(first), v = wave(second);
        // stick and slip make a tone with edges, not a pure one.
        out += 0.14 * chop * sing * (a1 * (u + 0.32 * (1 - 2 * u * u)) + a2 * (v + 0.28 * (1 - 2 * v * v)));
        out += 0.3 * sing * this.whistle.run(white);
        out += 0.85 * howl * chop * this.scrub.run(jitter);
      }
      if (teeth) {
        const x = t.from + step * (i + 1), up = tooth(x);
        const slope = (up - height) / (4 * step);
        height = up;
        force += 3.2 * deep * slope;
        // the tread slaps the front of each tooth.
        if (slope - lastSlope > 0.5) click = deep;
        lastSlope = slope;
      }
      if (hit > 0) {
        if (age >= 0) force += 2.6 * hit * Math.sin((Math.PI * age) / this.length);
        if (age === 0) click = Math.max(click, hit);
        if (++age > this.length) hit = 0;
      }
      if (click > 1e-3) {
        click *= fade;
        out += 3.2 * this.slap.run(noise.next() * click);
      }
      if (loose > 0.01) {
        let grain = 0;
        if (0.5 + 0.5 * noise.next() < grains) {
          const u = Math.abs(noise.next());
          grain = (0.25 + 2.6 * u ** 5) * (white > 0 ? 1 : -1);
          // now and then a stone flies up against the floor.
          if (u > 0.9) this.pan.a += grain * 0.02;
          force += 0.5 * grain * u;
        }
        if (clods > 0 && 0.5 + 0.5 * noise.next() < clods) force += 1.6 * white;
        out += spray * (this.grit.run(6 * grain + 0.35 * white) + 1.2 * this.pebbles.run(7 * grain + 0.3 * white));
        out += lawn * this.swish.run(white);
        low += 0.9 * t.gravel * this.pan.run(0);
      }
      if (groove) {
        tone += turn * (1 + 0.25 * white);
        out += groove * wave(tone);
      }
      air[i] = out + 0.2 * force;
      bone[i] = low + this.thud.run(force) + 0.8 * this.thump.run(force) + 0.42 * this.knock.run(force);
    }
    Object.assign(this, { first: first % 1, second: second % 1, tone: tone % 1, height, hit, age, click, lastSlope });
  }
}
