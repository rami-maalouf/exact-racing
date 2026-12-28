import { maxRunBytes } from "./archive.js";
import { aids, aidIndex, wheels } from "./chassis.js";

// frames use simulation seconds, position in the field and a fixed set of
// channels per car. s is measured from the timing line and spans the whole race.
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
// nobody reads the telemetry of a rival, so it keeps only what moves it, sounds and shines.
const poses = channels.filter((name) => !["rearSlip", "hits", "kerb", "gravel", "slip"].includes(name));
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
// each row begins with its time. a race against the simulation has rows for the driver, and after them rows for all of
// the rivals together. in a room, and in a race from before there were more than four cars, one row holds everybody.
function layout({ online, detail }, count) {
  const fields = online ? networkChannels : channels;
  const extra = detail ? details[detail] : [];
  if (!extra) throw new Error("Unknown recording");
  return { fields, extra, width: 2 + count * fields.length + extra.length };
}
const rivalsWidth = (count) => 1 + (count - 1) * poses.length;

// a list of rows that grows. free: how many numbers at the end of a row may change while a car waits.
function tape(width, free = 0) {
  let data = new Float32Array(width * 1024),
    used = 0;
  // two equal rows are enough for a car that waits. this preserves the wait in both directions without recording an idle
  // tab indefinitely.
  function idle() {
    if (used < 3 * width) return false;
    for (let i = used - width + 1; i < used - free; i++) {
      if (data[i] !== data[i - width] || data[i] !== data[i - 2 * width]) return false;
    }
    return true;
  }
  return {
    truncate(time) {
      const from = Math.fround(time);
      while (used && data[used - width] >= from) used -= width;
    },
    write(...groups) {
      if (used === data.length) {
        const next = new Float32Array(data.length * 2);
        next.set(data);
        data = next;
      }
      const time = groups[0][0];
      for (const group of groups) for (const value of group) data[used++] = value;
      if (!idle()) return;
      used -= width;
      data[used - width] = time;
    },
    rows: () => data.slice(0, used),
  };
}

// takes the numbers from the end of each row, or every second row but the first and the last.
function narrower(data, width, less) {
  const next = width - less, kept = new Float32Array((data.length / width) * next);
  for (let i = 0; i * width < data.length; i++) kept.set(data.subarray(i * width, i * width + next), i * next);
  return kept;
}
function thinner(data, width) {
  const count = data.length / width, kept = [];
  for (let i = 0; i < count; i++) if (i % 2 === 0 || i === count - 1) kept.push(...data.subarray(i * width, (i + 1) * width));
  return Float32Array.from(kept);
}

export function recorder() {
  // only changes to the run summary need a timestamp to undo them on rewind.
  const summaries = [{ time: -Infinity, peak: 0, level: Infinity, manual: true }];
  let driver,
    rivals,
    last = -Infinity,
    lastRivals = -Infinity,
    previous = -Infinity,
    start,
    format,
    braking,
    driving,
    gear;
  function sample(state) {
    const { time, phase, cars, paused, online } = state;
    // keep the demo from the grid in case the driver takes over. assistance
    // decides which times count, independently of what can be replayed.
    if (paused || state.rewinding) return;
    if (time === 0) start = state.place;
    // the first frame after a rewind replaces the abandoned drive for the entire field.
    // the clock can jump back even when no frame of the rewind was shown.
    if (!online && time < previous) {
      driver?.truncate(time);
      rivals?.truncate(time);
      last = lastRivals = -Infinity;
      while (summaries.at(-1).time >= time) summaries.pop();
    }
    previous = time;
    const prior = summaries.at(-1);
    const peak = Math.max(prior.peak, Math.round(Math.hypot(cars[0].speed, cars[0].lateral) * 3.6));
    // the grid still shows the defaults until the first tick reads the driver.
    const level = time > 0 ? Math.min(prior.level, aidIndex(state.aids)) : prior.level;
    const manual = prior.manual && (time === 0 || !!state.manual);
    if (peak !== prior.peak || level !== prior.level || manual !== prior.manual) {
      summaries.push({ time, peak, level, manual });
    }
    if (!driver) {
      // a late connection has no recording of the start.
      if (time !== 0) return;
      format = { online, detail: cars[0].angleFL === undefined ? 0 : latest };
      const { extra, width } = layout(format, online ? cars.length : 1);
      // hot tyres keep cooling while the car waits. that alone is not news.
      driver = tape(width, extra.length);
      if (!online && cars.length > 1) rivals = tape(rivalsWidth(cars.length));
    }
    const finished = phase === "finished";
    const struck = (list) => list.some((car) => car.impact > 1);
    if (rivals && time > lastRivals && (finished || time - lastRivals >= (cars.length > 8 ? 0.099 : 0.049) || struck(cars.slice(1)))) {
      lastRivals = time;
      rivals.write([time], ...cars.slice(1).map((car) => poses.map((key) => car[key])));
    }
    const seen = online ? cars : cars.slice(0, 1);
    // at crawl speed a millimetre can be worth several hundredths. keep
    // every moving tick at launch and as the car comes to rest.
    const fastSample =
      (cars[0].speed !== 0 && Math.abs(cars[0].speed) < 2) ||
      struck(seen) ||
      // a braking point is only as exact as the frame that saw the pedal move.
      braking !== cars[0].brake > 0.05 ||
      driving !== cars[0].throttle > 0.05 ||
      gear !== cars[0].gear;
    if (time <= last || (!fastSample && time - last < 0.049 && !finished)) return;
    last = time;
    braking = cars[0].brake > 0.05;
    driving = cars[0].throttle > 0.05;
    gear = cars[0].gear;
    const { fields, extra } = layout(format, 1);
    driver.write([time, state.place], ...seen.map((car) => fields.map((key) => car[key])), extra.map((key) => cars[0][key]));
  }

  function finish(state, track) {
    const { circuit, formula, trial, time, place, sectors, assisted, cars, physics, online } = state;
    const { peak, level, manual } = summaries.at(-1);
    const recorded = !!driver;
    let own, others, frames, width, extra;
    if (recorded) {
      ({ width, extra } = layout(format, online ? cars.length : 1));
      own = driver.rows();
      // the engine times the crossing within a tick. the published pose can
      // be a fraction of a tick beyond the finish when the clock freezes.
      own[own.length - width + 2] = (state.laps ?? 2) * track.length;
      others = rivals?.rows() ?? new Float32Array();
      // a very long drive still has to fit in an account. its poses matter more
      // than the tyre channels, so the replay and ghost survive.
      const over = () => own.byteLength + others.byteLength > maxRunBytes - 2048;
      if (over() && extra.length) {
        own = narrower(own, width, extra.length);
        width -= extra.length;
        extra = [];
      }
      while (over() && others.length > 2 * rivalsWidth(cars.length)) others = thinner(others, rivalsWidth(cars.length));
      while (over() && own.length > 2 * width) {
        own = thinner(own, width);
      }
      frames = new Float32Array(own.length + others.length);
      frames.set(own);
      frames.set(others, own.length);
    }
    const date = Date.now();
    const run = {
      id: date.toString(36) + "-" + Math.random().toString(36).slice(2),
      date,
      circuit,
      formula,
      ...(state.model ? { model: state.model } : {}),
      trial,
      ...(state.rivals && !trial && !state.online ? { rivals: state.rivals } : {}),
      time,
      place,
      sectors,
      ...(state.laps !== undefined ? { laps: state.laps } : {}),
      assisted,
      hits: cars[0].hits,
      peak,
      length: track.length,
      recorded,
      ...(physics ? { physics, aids: aids[Math.min(level, aids.length - 1)].id, manual } : {}),
      ...(recorded && extra.length ? { detail: format.detail } : {}),
      ...(trial ? {} : { drivers: cars.length }),
      ...(online ? { online, slot: state.slot } : {}),
      ...(!trial && !online && start ? { start } : {}),
      ...(others?.length ? { poses: others.length / rivalsWidth(cars.length) } : {}),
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

// an estimate has one car, no rival positions, and no measured telemetry.
export function ghostFrames(samples) {
  const rows = tape(2 + channels.length);
  for (const { time, car } of samples) rows.write([time, 1], channels.map((key) => car[key]));
  return rows.rows();
}

export function estimatedGhost(run, frames) {
  if (run.recorded || run.online) throw Error("Expected a time-only solo result");
  const drive = playback({ trial: true, time: run.time }, frames);
  const finish = (run.laps ?? 2) * run.length;
  if (Math.abs(drive.at(run.time).cars[0].s - finish) > 0.02) throw Error("Invalid ghost distance");
  return { run, estimated: true, compare: drive.compare, timeAt: drive.timeAt };
}

export function playback(run, data) {
  const count = run.trial ? 1 : run.drivers ?? 4;
  const together = run.poses ? 1 : count;
  const { fields, extra, width } = layout(run, together);
  const wide = rivalsWidth(count),
    end = data?.length - (run.poses ?? 0) * wide;
  const size = end / width;
  if (
    !(data instanceof Float32Array) ||
    !Number.isInteger(size) ||
    size < 2 ||
    data[0] !== 0 ||
    !data.every(Number.isFinite) ||
    Math.abs(data[end - width] - run.time) > 0.001
  ) {
    throw new Error("Incomplete drive");
  }
  const frames = data.subarray(0, end),
    others = data.subarray(end);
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

  // the car whose numbers begin at a and, one row later, at b.
  function blend(rows, a, b, t, names) {
    const car = {};
    names.forEach((key, k) => {
      const from = rows[a + k], to = rows[b + k];
      let d = to - from;
      if (key === "h") d = Math.atan2(Math.sin(d), Math.cos(d));
      const value = from + d * t;
      car[key] = key === "finish" ? (t < 0.5 ? from : to) : key === "gear" || key === "hits" ? Math.round(value) : value;
    });
    return car;
  }
  // the row before this moment, and how far it is from there to the next one.
  function moment(time, size, stamp) {
    const i = Math.max(1, lowerBound(size, time, stamp));
    return [i - 1, Math.max(0, Math.min(1, (time - stamp(i - 1)) / (stamp(i) - stamp(i - 1))))];
  }
  function at(time, playerOnly = false) {
    const [row, t] = moment(time, size, stamp),
      a = row * width;
    const cars = [];
    for (let j = 0; j < (playerOnly ? 1 : together); j++) {
      const k = a + 2 + j * fields.length, car = blend(frames, k, k + width, t, fields);
      if (run.online) car.slot = j === 0 ? run.slot : j <= run.slot ? j - 1 : j;
      cars.push(car);
    }
    const k = a + width - extra.length;
    Object.assign(cars[0], blend(frames, k, k + width, t, extra));
    if (run.poses && !playerOnly) {
      const [row, t] = moment(time, run.poses, (i) => others[i * wide]);
      for (let j = 1; j < count; j++) {
        const k = row * wide + 1 + (j - 1) * poses.length;
        cars.push(blend(others, k, k + wide, t, poses));
      }
    }
    return { cars, place: frames[(t < 0.5 ? a : a + width) + 1] };
  }
  function compare(time, s) {
    const ghost = time < run.time ? at(time, true).cars[0] : null;
    // both cars may still be waiting on the same grid mark.
    const level = ghost && Math.fround(ghost.s) === Math.fround(s);
    return { ghost, seconds: level ? 0 : time - timeAt(s) };
  }
  return { run, timeAt, at, compare };
}
