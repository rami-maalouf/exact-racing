// what the whole car says: the wind around it, its floor on the road, and a wall.
import { clamp, ease, Filter, Noise } from "./tools.js";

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
    this.sheet = [filter(270, 2.4), filter(640, 3), filter(1480, 2.2)];
    this.rail = [filter(820, 1.6), filter(2300, 1.4)];
    this.wind = [new Float32Array(n), new Float32Array(n)];
    this.metal = new Float32Array(n);
    this.gust = this.buffet = this.level = 0;
    this.crash = this.crunch = this.debris = this.pulse = 0;
    this.scrape = this.rub = this.chatter = 0;
    this.loud = false;
  }

  strike(size) {
    this.crash = Math.max(this.crash, size);
    this.crunch = Math.max(this.crunch, size);
    this.debris = Math.max(this.debris, size * size);
    this.pulse = Math.round(0.008 * this.rate);
    this.pulseLength = this.pulse;
  }

  run(speed, tow, scrape, rub) {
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

    const scraped = this.scrape, rubbed = this.rub;
    this.scrape += (scrape - this.scrape) * 0.25;
    this.rub += (rub - this.rub) * 0.12;
    this.loud = this.crash + this.crunch + this.debris + this.scrape + this.rub > 2e-3;
    if (!this.loud) return;
    this.chatter += (Math.abs(noise.next()) - this.chatter) * 0.3;
    const chatter = 0.3 + 1.5 * this.chatter;
    const slow = Math.exp(-1 / (0.075 * rate)), slower = Math.exp(-1 / (0.3 * rate));
    let { crunch, debris, pulse } = this;
    for (let i = 0; i < n; i++) {
      const white = noise.next(), t = i / n;
      let push = 0, out = 0;
      if (pulse > 0) {
        push = 2.6 * this.crash * Math.sin((Math.PI * pulse) / this.pulseLength);
        pulse--;
      }
      out += 1.25 * this.boom.run(push) + this.box.run(push);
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
      if (r > 1e-3) out += r * chatter * (0.9 * this.rail[0].run(white) + 0.5 * this.rail[1].run(white));
      metal[i] = out;
    }
    if (pulse === 0) this.crash = 0;
    Object.assign(this, { crunch, debris, pulse });
  }
}
