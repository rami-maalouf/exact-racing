import { readChassis, words as chassis } from "./chassis.js";
import { vehicle, vehicleId } from "./models.js";
import { lay, nameOf } from "./roads.js";
import { levels } from "./levels.js";
import { fewest, most } from "./lineup.js";

// shared by the room and browser. only the room accepts controls over the
// network. all clients receive the same compact, resumable physics snapshot.
export const courses = ["aurelia", "spa", "spielberg", "vegas", "monaco", "silverstone", "suzuka", "interlagos", "austin", "montreal", "monza", "miami"];
export const hz = 60;
// keep records and predictions separate when handling changes. version 5
// speeds up steering above 80 km/h while keeping the gradual start.
export const physics = 5;
const detail = 35;
export const width = detail + chassis.length;
const base = (slot) => 2 + width * slot;
const channels = [
  "s", "offset", "speed", "lateral", "yaw", "relative", "steer", "wheel", "throttle", "brake",
  "gear", "rpm", "finish", "hits", "impact", "slip", "ax", "ay", "kerb", "gravel", "rearSlip",
];

export function ranking(frame) {
  return Array.from({ length: frame[1] }, (_, slot) => ({
    slot, s: frame[base(slot)], finish: frame[base(slot) + 12],
  })).sort((a, b) => {
    if (a.finish < 0 || b.finish < 0) return b.finish - a.finish;
    if (a.finish || b.finish) return (a.finish || Infinity) - (b.finish || Infinity);
    return b.s - a.s;
  });
}

export function acknowledged(frame, slot) {
  return frame[base(slot) + 28];
}

// the road is the file of a circuit in deck/roads, unpacked.
export function grid(module, road, formula, count, model = vehicleId({ formula }), ai = [], order) {
  if ((model === "formula") !== formula) throw Error("Invalid class");
  if (!Number.isInteger(count) || count < fewest || count > most) throw Error("Invalid grid");
  const circuit = nameOf(road);
  const sim = new WebAssembly.Instance(module).exports;
  const ptr = sim.grid(lay(sim, road), vehicle(model).index, count);
  // starting positions change without moving a driver's controls, colour or replay to another slot.
  if (order) {
    if (order.length !== count || new Set(order).size !== count ||
        order.some(slot => !Number.isInteger(slot) || slot < 0 || slot >= count)) throw Error("Invalid starting order");
    order.forEach((slot, row) => sim.start_position(slot, row));
  }
  // human slots come first. the room and every predictor keep the same drivers across restores.
  if (ai.length >= count) throw Error("Missing human driver");
  ai.forEach((id, index) => {
    const difficulty = levels.findIndex(level => level.id === id);
    if (difficulty < 0) throw Error("Invalid difficulty");
    sim.opponent(count - ai.length + index, difficulty);
  });
  const words = base(count);
  const frame = () => new Float32Array(sim.memory.buffer, ptr, words);

  function snapshot(ticks = 0) {
    sim.step(ticks);
    return frame().slice();
  }

  function restore(data) {
    if (data.length !== words || data[1] !== count) throw Error("Wrong grid size");
    frame().set(data);
    sim.restore();
  }

  function guide(slot) {
    const offset = sim.guide(slot);
    const panels = new Float32Array(sim.memory.buffer, offset, 48 * 4);
    const result = [];
    for (let i = 0; i < panels.length; i += 4)
      result.push([panels[i], panels[i + 1], panels[i + 2], panels[i + 3]]);
    return result;
  }

  function state(slot, forecast = true) {
    const data = frame();
    const tick = data[0];
    const cars = [];
    for (let i = 0; i < count; i++) {
      const start = base(i);
      const car = { slot: i, h: data[start + 24] };
      for (let j = 0; j < channels.length; j++) car[channels[j]] = data[start + j];
      readChassis(car, data, start + detail);
      if (i === slot) cars.unshift(car);
      else cars.push(car);
    }
    const finish = cars[0].finish;
    const sectors = [];
    let last = 0;
    for (let i = 0; i < 6; i++) {
      const at = data[base(slot) + 29 + i];
      if (!at) break;
      sectors.push(at - last);
      last = at;
    }
    return {
      online: true, physics, aids: "standard", manual: false, slot, formula, model, circuit, cars, sectors, paused: false, trial: false, auto: false, assisted: false,
      phase: finish > 0 ? "finished" : tick < 0 ? "grid" : "racing",
      countdown: Math.max(0, Math.ceil(-tick / hz)),
      time: finish > 0 ? finish : Math.max(0, tick / hz),
      laps: 2,
      lap: sectors.length >= 3 ? 2 : 1,
      place: 1 + ranking(data).findIndex(row => row.slot === slot),
      last: sectors.length >= 3 ? data[base(slot) + 31] : 0,
      guide: forecast ? guide(slot) : [],
    };
  }
  sim.step(0);
  return { snapshot, restore, state, control: sim.control, retire: sim.retire, step: sim.step };
}
