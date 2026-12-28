import { aids } from "./chassis.js";
import { courses } from "./grid.js";
import { fewest, most } from "./lineup.js";
import { levels } from "./levels.js";
import { maxLaps } from "./setup.js";
import { vehicle } from "./models.js";

// a length-prefixed summary followed by the original float32 recording.
// align the start of the recording so loading a replay needs no second copy.
export const maxRunBytes = 8 * 1024 * 1024;
const validId = /^[a-zA-Z0-9:_.-]{1,96}$/;
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const positive = (n) => Number.isFinite(n) && n > 0 && n < 86400;

export function summary(input) {
  const { id, circuit, formula, trial, time, date, length, assisted, recorded, place, hits, peak, sectors } = input;
  const online = input.online === true;
  // races from before there was a choice had four cars.
  const drivers = trial ? 1 : online ? input.drivers : input.drivers ?? 4;
  if (
    typeof id !== "string" ||
    !validId.test(id) ||
    !courses.includes(circuit) ||
    ![formula, trial, assisted, recorded].every((v) => typeof v === "boolean") ||
    !positive(time) || !positive(length)
  ) throw Error("Invalid result");
  const base = { id, circuit, formula, trial, time, length, assisted, recorded };
  if (input.laps !== undefined) {
    if (!integer(input.laps, 1, maxLaps) || ((online || input.legacy) && input.laps !== 2)) throw Error("Invalid laps");
    base.laps = input.laps;
  }
  if (input.model !== undefined) {
    const { id } = vehicle(input.model);
    if (formula !== (id === "formula")) throw Error("Invalid class");
    base.model = id;
  }
  // runs from before the four tyre model carry none of these.
  if (input.physics !== undefined) {
    if (!integer(input.physics, 1, 1000)) throw Error("Invalid physics");
    base.physics = input.physics;
  }
  if (input.legacy === true && !recorded && !assisted && !online) {
    return { ...base, legacy: true, date: null };
  }
  if (
    !integer(date, 1, 8640000000000000) ||
    !integer(place, 1, drivers) ||
    !integer(hits, 0, 10000000) || !integer(peak, 0, 2000) ||
    !Array.isArray(sectors) || sectors.length !== 3 * (base.laps ?? 2) || !sectors.every(positive) ||
    Math.abs(sectors.reduce((total, t) => total + t, 0) - time) > 0.1 ||
    (!trial && !integer(drivers, fewest, most)) ||
    (online && (trial || !integer(input.slot, 0, drivers - 1)))
  ) throw Error("Invalid splits or classification");
  if (input.aids !== undefined) {
    if (!aids.some((aid) => aid.id === input.aids) || typeof input.manual !== "boolean") throw Error("Invalid setup");
    base.aids = input.aids;
    base.manual = input.manual;
  }
  // races from before there was a choice do not name their rivals.
  if (input.rivals !== undefined) {
    if (trial || online || !levels.some(({ id }) => id === input.rivals)) throw Error("Invalid rivals");
    base.rivals = input.rivals;
  }
  if (input.detail !== undefined) {
    if (!recorded || !integer(input.detail, 1, 1000)) throw Error("Invalid recording");
    base.detail = input.detail;
  }
  if (!trial && !online) {
    if (input.drivers !== undefined) base.drivers = drivers;
    if (input.start !== undefined) {
      if (!integer(input.start, 1, drivers)) throw Error("Invalid grid");
      base.start = input.start;
    }
    // how many rows of the recording hold the rivals.
    if (input.poses !== undefined) {
      if (!recorded || !integer(input.poses, 2, 1000000)) throw Error("Invalid recording");
      base.poses = input.poses;
    }
  }
  return {
    ...base, date, place, hits, peak, sectors,
    ...(online ? { online, drivers: input.drivers, slot: input.slot } : {}),
  };
}

export function pack(run, frames, ghost) {
  const entry = summary(run);
  if (ghost) {
    if (frames || entry.online || entry.recorded) throw Error("Invalid estimated ghost");
    entry.estimated = true;
    frames = ghost;
  }
  const json = new TextEncoder().encode(JSON.stringify(entry));
  const start = 4 + Math.ceil(json.length / 4) * 4;
  const data = new Uint8Array(start + (frames?.byteLength ?? 0));
  new DataView(data.buffer).setUint32(0, json.byteLength, true);
  data.set(json, 4);
  if (frames) data.set(new Uint8Array(frames.buffer, frames.byteOffset, frames.byteLength), start);
  return data.buffer;
}

export function unpack(buffer) {
  const size = new DataView(buffer).getUint32(0, true);
  const start = 4 + Math.ceil(size / 4) * 4;
  if (size > 2048 || start > buffer.byteLength || buffer.byteLength % 4) throw Error("Invalid file");
  const entry = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size)));
  const run = summary(entry);
  const frames = start === buffer.byteLength ? null : new Float32Array(buffer, start);
  if (entry.estimated === true) {
    if (run.online || run.recorded || !frames) throw Error("Invalid estimated ghost");
    return { run, frames: null, ghost: frames };
  }
  if (!!frames !== run.recorded) throw Error("Missing recording");
  return { run, frames };
}
