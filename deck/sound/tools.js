// small parts that every voice is made of. they run in the audio thread for each of 48,000
// samples in a second, so nothing here makes garbage.

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export function smooth(v, lo, hi) {
  const t = clamp((v - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
}

// white noise from -1 to 1. the same seed always gives the same noise, so a test and a
// film hear exactly what the game plays.
export class Noise {
  constructor(seed) {
    this.seed = (seed * 2654435769) | 1;
  }
  next() {
    let x = this.seed;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.seed = x;
    return x * 4.656612873077393e-10;
  }
}

// a filter with two poles that may move while it sounds. low and band hold its outputs.
export class Filter {
  constructor(rate, hz = 1000, q = 0.7) {
    this.rate = rate;
    this.a = this.b = this.low = this.band = 0;
    this.tune(hz, q);
  }
  tune(hz, q) {
    const g = Math.tan(Math.PI * Math.min(0.45, hz / this.rate));
    this.k = 1 / q;
    this.a1 = 1 / (1 + g * (g + this.k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
  }
  // the band around hz, one at its top. low is the rest below it.
  run(x) {
    const v3 = x - this.b;
    const v1 = this.a1 * this.a + this.a2 * v3;
    const v2 = this.b + this.a2 * this.a + this.a3 * v3;
    this.a = 2 * v1 - this.a;
    this.b = 2 * v2 - this.b;
    this.low = v2;
    return v1 * this.k;
  }
}

// the share that a simple low pass takes over in each sample.
export const ease = (hz, rate) => 1 - Math.exp((-2 * Math.PI * hz) / rate);

// a tone, for a phase that counts turns. two parabolas are close enough to a sine for the
// ear and cost a fraction of it.
export function wave(phase) {
  const p = 2 * (phase - Math.floor(phase)) - 1;
  const s = 4 * p * (1 - Math.abs(p));
  return -s * (0.775 + 0.225 * Math.abs(s));
}
