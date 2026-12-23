// what the place gives back. walls beside the road answer at once, stands and bridges ring,
// a wood gives nearly nothing, and people shout.
import { clamp, ease, Filter, Noise, wave } from "./tools.js";

const n = 128, long = 8192, mask = long - 1;
const lines = [0.0251, 0.0337, 0.0419, 0.0523];

export class Place {
  constructor(rate) {
    this.rate = rate;
    this.past = new Float32Array(long);
    this.at = 0;
    this.left = { delay: 0, gain: 0, soft: 0 };
    this.right = { delay: 0, gain: 0, soft: 0 };
    this.rooms = lines.map((seconds) => new Float32Array(Math.round(seconds * rate)));
    this.spots = [0, 0, 0, 0];
    this.damp = [0, 0, 0, 0];
    this.keep = [0, 0, 0, 0];
    this.wet = 0;
    this.shape = { hold: 0.3, bright: 3000, wet: 0.05 };
  }

  // the first answer of a wall: a copy of the car, later by the way there and back.
  wall(side, metres, hard, post, back, out) {
    const { past, rate } = this;
    const way = Math.hypot(2 * metres, back) - back;
    const delay = Math.min(long - 200, (way / 343) * rate + 2);
    // each post of the fence cuts the answer for a moment.
    const flutter = 1 - 0.5 * clamp(1.4 - metres / 7, 0, 1) * (0.5 + 0.5 * Math.cos(2 * Math.PI * post));
    const gain = (hard * flutter * (back + 3)) / (way + back + 3);
    const from = side.delay || delay, slide = clamp((delay - from) / n, -0.2, 0.2), more = (gain - side.gain) / n;
    let { soft } = side, d = from, g = side.gain;
    const c = ease(4200, rate);
    for (let i = 0; i < n; i++) {
      d += slide;
      g += more;
      const w = Math.floor(d), f = d - w, p = this.at + i - w;
      soft += (past[p & mask] * (1 - f) + past[(p - 1) & mask] * f - soft) * c;
      out[i] += g * soft;
    }
    side.delay = d;
    side.gain = g;
    side.soft = soft;
  }

  // dry: the sound of the car. it adds the answer to left and right.
  run(dry, left, right, t, back, amount) {
    const { past, rooms, spots, damp, keep, rate, shape } = this;
    for (let i = 0; i < n; i++) past[(this.at + i) & mask] = dry[i];
    this.wall(this.left, t.wallL, t.hardL * amount, t.post, back, left);
    this.wall(this.right, t.wallR, t.hardR * amount, t.post + 0.5, back, right);
    this.at += n;
    // an open field, a wood, stone around the car or a bridge above it.
    const hold = 0.28 + 0.9 * t.stone + 0.35 * t.roof - 0.05 * t.wood;
    const bright = 2600 - 1300 * t.wood + 2600 * Math.max(t.stone, t.roof);
    const wet = amount * (0.045 + 0.2 * t.stone + 0.5 * t.roof - 0.015 * t.wood);
    shape.hold += (hold - shape.hold) * 0.06;
    shape.bright += (bright - shape.bright) * 0.06;
    shape.wet += (wet - shape.wet) * 0.12;
    const c = ease(shape.bright, rate);
    for (let k = 0; k < 4; k++) keep[k] = 10 ** ((-3 * rooms[k].length) / (rate * shape.hold));
    const step = (shape.wet - this.wet) / n;
    let level = this.wet;
    for (let i = 0; i < n; i++) {
      level += step;
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        damp[k] += (rooms[k][spots[k]] - damp[k]) * c;
        sum += damp[k];
      }
      sum *= 0.5;
      const x = 0.5 * dry[i];
      for (let k = 0; k < 4; k++) {
        rooms[k][spots[k]] = (damp[k] - sum) * keep[k] + (k & 1 ? -x : x);
        if (++spots[k] === rooms[k].length) spots[k] = 0;
      }
      left[i] += level * (damp[0] + 0.7 * damp[2]);
      right[i] += level * (damp[1] + 0.7 * damp[3]);
    }
    this.wet = shape.wet;
  }
}

// the helicopter that films the race. three blades push the air down some twenty times in a
// second, the small rotor at the tail hums, and the air rushes.
export class Rotor {
  constructor(rate) {
    this.rate = rate;
    this.turn = this.l = this.r = this.soft = 0;
    this.noise = new Noise(77);
    this.slap = new Filter(rate, 130, 0.7);
    this.rush = new Filter(rate, 450, 0.35);
  }
  run(left, right, wantL, wantR) {
    if (wantL + wantR + this.l + this.r < 1e-3) return;
    // the air on the way takes the high tones.
    const { slap, rush, noise, rate } = this, l = this.l, r = this.r, c = ease(1500, rate);
    this.l += (wantL - l) * 0.03;
    this.r += (wantR - r) * 0.03;
    for (let i = 0; i < n; i++) {
      const t = i / n, part = this.turn - Math.floor(this.turn);
      this.turn = (this.turn + 19.7 / rate) % 1024;
      const push = Math.exp(-18 * part) * Math.min(1, 45 * part);
      const v = 1.3 * slap.run(push - 0.05) + 5 * (0.12 + push) * rush.run(noise.next()) + 0.11 * wave(3.55 * this.turn);
      this.soft += (v - this.soft) * c;
      left[i] += (l + (this.l - l) * t) * this.soft;
      right[i] += (r + (this.r - r) * t) * this.soft;
    }
  }
}

// people, from a recording: its first half is a murmur, its second half a cheer. each half
// goes round and fades into its own beginning.
export class Crowd {
  constructor(rate) {
    this.rate = rate;
    this.tape = null;
    this.spot = 0;
    this.l = this.r = this.up = this.softL = this.softR = 0;
  }
  // samples at their own rate, as the browser decoded them.
  load(tape, rate) {
    this.tape = tape;
    this.half = Math.floor(tape.length / 2);
    this.blend = Math.floor(0.4 * rate);
    this.round = this.half - this.blend;
    this.pace = rate / this.rate;
  }
  read(half, x) {
    const { tape, blend, round } = this;
    const i = Math.floor(x), f = x - i, at = half + i;
    let v = tape[at] * (1 - f) + tape[at + 1] * f;
    if (x < blend) {
      const t = x / blend, end = at + round;
      v = v * Math.sqrt(t) + (tape[end] * (1 - f) + (tape[end + 1] ?? 0) * f) * Math.sqrt(1 - t);
    }
    return v;
  }
  run(left, right, wantL, wantR, cheer) {
    if (!this.tape || (wantL + wantR < 1e-3 && this.l + this.r < 1e-3)) return;
    this.up += (cheer - this.up) * 0.006;
    const l = this.l, r = this.r, half = this.half, c = ease(3800, this.rate);
    this.l += (wantL - l) * 0.05;
    this.r += (wantR - r) * 0.05;
    const calm = Math.sqrt(1 - this.up) * 0.5, loud = Math.sqrt(this.up);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      this.spot += this.pace;
      if (this.spot >= this.round) this.spot -= this.round;
      // the two ears hear two places of the recording, so the crowd is wide.
      const other = (this.spot + 0.43 * this.round) % this.round;
      const a = (calm > 0.01 ? calm * this.read(0, this.spot) : 0) + (loud > 0.01 ? loud * this.read(half, this.spot) : 0);
      const b = (calm > 0.01 ? calm * this.read(0, other) : 0) + (loud > 0.01 ? loud * this.read(half, other) : 0);
      this.softL += (a - this.softL) * c;
      this.softR += (b - this.softR) * c;
      const gl = l + (this.l - l) * t, gr = r + (this.r - r) * t;
      left[i] += gl * this.softL + 0.3 * gr * this.softL;
      right[i] += gr * this.softR + 0.3 * gl * this.softR;
    }
  }
}
