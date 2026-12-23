import { maxRunBytes } from "./archive.js";
import { aids, aidIndex, wheels } from "./chassis.js";

// frames use simulation seconds, position in the field and a fixed set of
// channels per car. s is measured from the timing line and spans both laps.
const channels = [
  "s",
  "offset",
  "h",
  "speed",
  "wheel",
  "brake",
  "ax",
  "ay",
  "lateral",
  "yaw",
  "rearSlip",
  "impact",
  "hits",
  "throttle",
  "rpm",
  "gear",
  "kerb",
  "gravel",
  "slip",
];
const networkChannels = [...channels, "finish"];
// what the telemetry screen needs beyond the poses, for the player's car only.
// a run names the version it used, so more can be added without losing old ones.
const each = (name) => wheels.map((wheel) => name + wheel);
const details = {
  1: [
    "steer", "pitch", "roll", "abs", "tc", "esc", "tow", "wash",
    ...["angle", "slide", "load", "surface", "core", "disc", "wear"].flatMap(each),
  ],
};
const latest = 1;
function layout({ online, detail }, count) {
  const fields = online ? networkChannels : channels;
  const extra = detail ? details[detail] : [];
  if (!extra) throw new Error("Unknown recording");
  return { fields, extra, width: 2 + count * fields.length + extra.length };
}

export function recorder() {
  let data,
    used = 0,
    last = -Infinity,
    peak = 0,
    format,
    braking,
    driving,
    gear,
    // the most help used at any point describes the whole run.
    level = Infinity,
    manual = true;
  function sample(state) {
    const { time, phase, cars, paused } = state;
    if (paused || state.auto) return;
    peak = Math.max(peak, Math.hypot(cars[0].speed, cars[0].lateral));
    // the grid still shows the defaults until the first tick reads the driver.
    if (time > 0) {
      level = Math.min(level, aidIndex(state.aids));
      manual &&= !!state.manual;
    }
    // a drive taken over from a demo has no beginning to line up with. a
    // recovery only straightens the car, so the rest of that lap still counts
    // as a recording. the result itself stays marked as assisted.
    if (!used && time !== 0) return;
    // at crawl speed a millimetre can be worth several hundredths. keep
    // every moving tick at launch and as the car comes to rest.
    const fastSample =
      (cars[0].speed !== 0 && Math.abs(cars[0].speed) < 2) ||
      cars.some((car) => car.impact > 1) ||
      // a braking point is only as exact as the frame that saw the pedal move.
      braking !== cars[0].brake > 0.05 ||
      driving !== cars[0].throttle > 0.05 ||
      gear !== cars[0].gear;
    if (time <= last || (!fastSample && time - last < 0.049 && phase !== "finished")) return;
    last = time;
    braking = cars[0].brake > 0.05;
    driving = cars[0].throttle > 0.05;
    gear = cars[0].gear;
    format ??= { online: state.online, detail: cars[0].angleFL === undefined ? 0 : latest };
    const { fields, extra, width } = layout(format, cars.length);
    if (!data) data = new Float32Array(width * 2048);
    if (used === data.length) {
      const next = new Float32Array(data.length * 2);
      next.set(data);
      data = next;
    }
    data[used++] = time;
    data[used++] = state.place;
    for (const car of cars) for (const key of fields) data[used++] = car[key];
    for (const key of extra) data[used++] = cars[0][key];
    // keep the two endpoints of a stationary interval. this preserves the
    // wait in both directions without recording an idle tab indefinitely.
    if (cars[0].speed === 0 && used >= 3 * width) {
      // hot tyres keep cooling while the car waits. that alone is not news.
      for (let i = used - width + 1; i < used - extra.length; i++) {
        if (data[i] !== data[i - width] || data[i] !== data[i - 2 * width]) return;
      }
      used -= width;
      data[used - width] = time;
    }
  }

  function finish(state, track) {
    const { circuit, formula, trial, time, place, sectors, assisted, cars, physics } = state;
    let frames = data?.slice(0, used);
    let { width, extra } = format ? layout(format, cars.length) : {};
    // a very long drive still has to fit in an account. its poses matter more
    // than the tyre channels, so the replay and ghost survive.
    if (frames && extra.length && frames.byteLength > maxRunBytes - 2048) {
      const narrow = width - extra.length;
      const kept = new Float32Array((used / width) * narrow);
      for (let i = 0; i * width < used; i++) kept.set(frames.subarray(i * width, i * width + narrow), i * narrow);
      frames = kept;
      width = narrow;
      extra = [];
    }
    // the engine times the crossing within a tick. the published pose can
    // be a fraction of a tick beyond the finish when the clock freezes.
    if (frames) frames[frames.length - width + 2] = 2 * track.length;
    const date = Date.now();
    const run = {
      id: date.toString(36) + "-" + Math.random().toString(36).slice(2),
      date,
      circuit,
      formula,
      ...(state.model ? { model: state.model } : {}),
      trial,
      time,
      place,
      sectors,
      assisted,
      hits: cars[0].hits,
      peak: Math.round(peak * 3.6),
      length: track.length,
      recorded: !!frames,
      ...(physics ? { physics, aids: aids[Math.min(level, aids.length - 1)].id, manual } : {}),
      ...(frames && extra.length ? { detail: format.detail } : {}),
      ...(state.online ? { online: true, drivers: cars.length, slot: state.slot } : {}),
    };
    return { run, frames };
  }
  return { sample, finish };
}

function lowerBound(size, value, at) {
  let lo = 0,
    hi = size - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (at(mid) < value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function playback(run, frames) {
  const count = run.trial ? 1 : run.drivers ?? 4;
  const { fields, extra, width } = layout(run, count);
  const size = frames?.length / width;
  if (
    !(frames instanceof Float32Array) ||
    !Number.isInteger(size) ||
    size < 2 ||
    frames[0] !== 0 ||
    !frames.every(Number.isFinite) ||
    Math.abs(frames[frames.length - width] - run.time) > 0.001
  ) {
    throw new Error("Incomplete drive");
  }
  const stamp = (i) => frames[i * width];
  const distance = (i) => frames[i * width + 2];
  // only index first crossings. when a driver reverses or stops, interpolate
  // from the frame immediately before the crossing, including the lost time.
  const crossings = [0];
  for (let i = 1; i < size; i++) {
    if (stamp(i) <= stamp(i - 1)) throw new Error("Invalid recording clock");
    if (distance(i) > distance(crossings.at(-1))) crossings.push(i);
  }
  const progress = (i) => distance(crossings[i]);
  let departure = 0;
  while (departure + 1 < size && distance(departure + 1) === distance(0)) departure++;
  function timeAt(s) {
    if (Math.fround(s) === distance(0)) return stamp(departure);
    if (s < distance(0)) return 0;
    if (s >= distance(size - 1)) return run.time;
    const i = crossings[lowerBound(crossings.length, s, progress)];
    const t = (s - distance(i - 1)) / (distance(i) - distance(i - 1));
    return stamp(i - 1) + (stamp(i) - stamp(i - 1)) * t;
  }

  function at(time, playerOnly = false) {
    const i = Math.max(1, lowerBound(size, time, stamp));
    const t = Math.max(0, Math.min(1, (time - stamp(i - 1)) / (stamp(i) - stamp(i - 1))));
    const a = (i - 1) * width;
    const nearest = t < 0.5 ? a : a + width;
    const cars = [];
    for (let j = 0; j < (playerOnly ? 1 : count); j++) {
      const car = {};
      if (run.online) car.slot = j === 0 ? run.slot : j <= run.slot ? j - 1 : j;
      let k = a + 2 + j * fields.length;
      for (const key of fields) {
        let d = frames[k + width] - frames[k];
        if (key === "h") d = Math.atan2(Math.sin(d), Math.cos(d));
        const value = frames[k] + d * t;
        car[key] = key === "finish" ? frames[k + nearest - a] : key === "gear" || key === "hits" ? Math.round(value) : value;
        k++;
      }
      cars.push(car);
    }
    let k = a + width - extra.length;
    for (const key of extra) {
      cars[0][key] = frames[k] + (frames[k + width] - frames[k]) * t;
      k++;
    }
    return { cars, place: frames[nearest + 1] };
  }
  function compare(time, s) {
    const ghost = time < run.time ? at(time, true).cars[0] : null;
    // both cars may still be waiting on the same grid mark.
    const level = ghost && Math.fround(ghost.s) === Math.fround(s);
    return { ghost, seconds: level ? 0 : time - timeAt(s) };
  }
  return { run, timeAt, at, compare };
}
