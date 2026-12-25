// another car. its sound leaves it, crosses the metres between and arrives later and
// weaker, at one ear before the other. a car that comes near sounds higher and one that
// goes away lower, because the way gets shorter or longer. nothing else makes doppler.
import { Engine } from "./engine.js";
import { clamp, ease, Filter, Noise, smooth } from "./tools.js";

const n = 128, long = 1 << 15, mask = long - 1;
const far = 215;

export class Rival {
  constructor(kind, rate, i) {
    this.rate = rate;
    this.engine = new Engine(kind, rate, i + 2);
    this.noise = new Noise(i + 31);
    this.past = new Float32Array(long);
    this.at = 0;
    this.tread = new Filter(rate, 1000, 0.6);
    this.song = new Filter(rate, 1180 + 90 * i, 9);
    this.stones = new Filter(rate, 1700, 0.5);
    this.ears = [{ delay: 0, gain: 0, soft: 0, out: null }, { delay: 0, gain: 0, soft: 0, out: null }];
    this.here = false;
  }

  run(t, left, right, dry, amount) {
    // on a bridge right above it is still some metres away.
    const distance = Math.hypot(t.right, t.ahead, t.up, 1.2);
    if (t.rpm < 1 || distance > far) {
      this.here = false;
      return;
    }
    const { engine, noise, past, rate, ears } = this;
    engine.run(t.rpm, t.throttle, t.gear, 0, false);
    const pace = Math.min(1.25, t.speed / 70), road = 0.55 * pace ** 1.8;
    const song = 0.5 * smooth(t.use, 0.95, 1.8) * (1 - t.loose) * Math.min(1, t.speed / 12), stones = 0.4 * t.loose * pace;
    // the pipes point backwards, so a car ahead is louder than one behind.
    const toEar = (-t.right * Math.sin(t.turn) - t.ahead * Math.cos(t.turn)) / distance;
    const pipes = 0.8 - 0.3 * toEar;
    for (let i = 0; i < n; i++) {
      const white = noise.next();
      let x = pipes * engine.exhaust[i] + road * this.tread.run(white);
      if (song > 1e-3) x += song * this.song.run(white);
      if (stones > 1e-3) x += stones * this.stones.run(white);
      past[(this.at + i) & mask] = x;
    }
    const side = t.right / distance, loud = (amount * 5.5) / (distance + 2.5) * smooth(far - distance, 0, 45);
    const air = 1500 + 15000 / (1 + distance / 22);
    ears[0].out = left;
    ears[1].out = right;
    for (let e = 0; e < 2; e++) {
      const ear = ears[e], toward = e ? side : -side;
      const delay = ((distance - 0.09 * toward) / 343) * rate + 3;
      const gain = loud * (0.72 + 0.42 * toward) ** 1.3;
      // the head shades the far ear.
      const c = ease(air * (toward < 0 ? 1 + 0.65 * toward : 1), rate);
      if (!this.here) {
        ear.delay = delay;
        ear.gain = 0;
      }
      const slide = clamp((delay - ear.delay) / n, -0.5, 0.5), more = (gain - ear.gain) / n, { out } = ear;
      let d = ear.delay, g = ear.gain, { soft } = ear;
      for (let i = 0; i < n; i++) {
        d += slide;
        g += more;
        const w = Math.floor(d), f = d - w, p = this.at + i - w;
        soft += (past[p & mask] * (1 - f) + past[(p - 1) & mask] * f - soft) * c;
        out[i] += g * soft;
        dry[i] += 0.12 * g * soft;
      }
      ear.delay = d;
      ear.gain = g;
      ear.soft = soft;
    }
    this.at += n;
    this.here = true;
  }
}
