// what the whole car says: the wind around it, its shell under a heavy load, its brakes, its
// floor on the road, and a wall.
import { clamp, ease, Filter, Noise, smooth, wave } from "./tools.js";

const n = 128;

export class Body {
  constructor(rate) {
    this.rate = rate;
    this.noise = new Noise(5);
    const filter = (hz, q) => new Filter(rate, hz, q);
    this.deep = [filter(260, 0.6), filter(270, 0.6)];
    this.rush = [filter(900, 0.5), filter(940, 0.5)];
    this.steel = filter(2100, 2.2);
    this.plank = filter(4300, 1.6);
    this.boom = filter(47, 2);
    this.box = filter(104, 2.2);
    this.shell = filter(230, 1.2);
    this.sheet = [filter(270, 2.4), filter(640, 3), filter(1480, 2.2)];
    this.rail = [filter(820, 1.6), filter(2300, 1.4)];
    this.hull = filter(92, 1.2);
    this.trim = filter(205, 1.6);
    this.pads = [filter(880, 0.8), filter(2700, 0.8)];
    this.strain = this.bite = this.turn = 0;
    this.wind = [new Float32Array(n), new Float32Array(n)];
    this.metal = new Float32Array(n);
    this.gust = this.buffet = this.level = 0;
    this.crash = this.crunch = this.debris = this.pulse = this.ring = 0;
    this.scrape = this.rub = this.chatter = this.skip = 0;
    this.dip = this.belly = this.pedal = 0;
    this.hollow = this.pressed = false;
    this.loud = false;
  }

  strike(size) {
    this.crunch = Math.max(this.crunch, size);
    this.debris = Math.max(this.debris, size * size);
    this.thud(size, 0.008);
  }

  // a dull blow without broken metal: the springs reach their end, or the pads take the discs.
  thud(size, seconds) {
    this.crash = Math.max(this.crash, size);
    this.pulse = this.pulseLength = Math.round(seconds * this.rate);
    this.ring = Math.round(0.25 * this.rate);
  }

  // heavy: how much more than at rest the car weighs at this moment, in g.
  run({ speed, tow, scrape, rub, brake, dip }, heavy) {
    const { noise, rate, wind, metal } = this, [left, right] = wind;
    // wind grows with the square of the speed. it comes in waves, and behind another car
    // it is weaker and beats.
    this.gust += (noise.next() - this.gust) * 0.02;
    this.buffet += (noise.next() - this.buffet) * 0.16;
    const before = this.level, pace = speed / 70;
    this.level = pace * pace * (1 + 2.2 * this.gust + 2 * tow * this.buffet) * (1 - 0.45 * tow);
    const step = (this.level - before) / n;
    let level = before;
    for (const filter of this.deep) filter.tune(170 + 2.6 * speed, 0.6);
    for (const filter of this.rush) filter.tune(520 + 9 * speed, 0.5);
    for (let i = 0; i < n; i++) {
      level += step;
      const a = noise.next(), b = noise.next(), both = 0.5 * (a + b);
      this.deep[0].run(0.6 * a + both);
      this.deep[1].run(0.6 * b + both);
      left[i] = level * (1.7 * this.deep[0].low + 0.2 * this.rush[0].run(a));
      right[i] = level * (1.7 * this.deep[1].low + 0.2 * this.rush[1].run(b));
    }

    // the bottom of a hollow: a thud when the car gets no deeper, and for a moment its belly rubs on the road.
    const fast = Math.min(1, pace);
    this.dip += (dip - this.dip) * 0.06;
    if (this.dip < 0.3) this.hollow = false;
    else if (!this.hollow && dip > 0.45 && dip < this.dip) {
      this.hollow = true;
      this.belly = fast * clamp(1.2 + dip, 0, 2.4);
      this.thud(0.9 * this.belly, 0.012);
    }
    this.belly *= 0.978;
    // the first bite of the brakes.
    if (brake < 0.1) this.pressed = false;
    else if (!this.pressed && brake - this.pedal > 0.25) {
      this.pressed = true;
      this.thud(0.5 * fast, 0.012);
    }
    this.pedal += (brake - this.pedal) * 0.04;

    const scraped = this.scrape, rubbed = this.rub;
    // the road is never even, so the floor touches it in short strokes.
    this.skip += (noise.next() - this.skip) * 0.05;
    this.scrape += (Math.max(scrape * (0.3 + 0.9 * smooth(this.skip, -0.07, 0.07)), 2 * this.belly) - this.scrape) * 0.25;
    this.rub += (rub - this.rub) * 0.12;
    const strained = this.strain, bitten = this.bite;
    this.strain += (Math.min(1.2, pace) * smooth(heavy, 0.1, 0.9) - this.strain) * 0.06;
    // the slower the disc, the less the pads hiss.
    this.bite += (brake ** 1.3 * fast ** 1.4 - this.bite) * 0.08;
    const sharp = 0.11 * fast;
    this.loud = this.ring + this.crunch + this.debris + this.scrape + this.rub + this.strain + this.bite > 2e-3;
    if (!this.loud) return;
    this.chatter += (Math.abs(noise.next()) - this.chatter) * 0.3;
    const chatter = 0.3 + 1.5 * this.chatter;
    const slow = Math.exp(-1 / (0.075 * rate)), slower = Math.exp(-1 / (0.3 * rate));
    // a disc is never quite flat, so the pads beat with the wheel, and the beat slows down with the car.
    const spin = speed / (2.07 * rate);
    let { crunch, debris, pulse, ring, turn } = this;
    for (let i = 0; i < n; i++) {
      const white = noise.next(), t = i / n;
      let out = 0;
      // the shell rings for a short time after a blow.
      if (ring > 0) {
        ring--;
        const push = pulse > 0 ? 2.6 * this.crash * Math.sin((Math.PI * pulse--) / this.pulseLength) : 0;
        out = 1.25 * this.boom.run(push) + this.box.run(push) + 0.8 * this.shell.run(push);
      }
      if (crunch > 1e-3) {
        crunch *= slow;
        // folding metal cracks more and more slowly.
        const crack = Math.abs(noise.next()) < 0.1 + 0.4 * crunch ? white : 0;
        for (const sheet of this.sheet) out += 1.5 * sheet.run(crack * crunch);
      }
      if (debris > 1e-3) {
        debris *= slower;
        const chip = Math.abs(noise.next()) < 0.006 * debris ? white : 0;
        out += 2.2 * this.plank.run(9 * chip * debris);
      }
      const s = scraped + (this.scrape - scraped) * t, r = rubbed + (this.rub - rubbed) * t;
      if (s > 1e-3) out += s * chatter * (0.55 * this.steel.run(white) + 0.4 * this.plank.run(white));
      const heft = strained + (this.strain - strained) * t, bite = bitten + (this.bite - bitten) * t;
      if (heft > 1e-3) out += heft * (1.1 * this.hull.run(white) + 0.35 * this.trim.run(white));
      if (bite > 1e-3) {
        turn += spin;
        out += bite * (0.7 + 0.3 * wave(turn)) * (0.3 * this.pads[0].run(white) + sharp * this.pads[1].run(white));
      }
      if (r > 1e-3) out += r * chatter * (0.9 * this.rail[0].run(white) + 0.5 * this.rail[1].run(white));
      metal[i] = out;
    }
    if (pulse === 0) this.crash = 0;
    Object.assign(this, { crunch, debris, pulse, ring, turn: turn % 1 });
  }
}
