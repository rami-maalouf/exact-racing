import { vehicle } from "./models.js";

// names for the values in logic/src/chassis.rs, in the order it writes them.
// both the published frame and the network snapshot carry this list.
export const wheels = ["FL", "FR", "RL", "RR"];
const each = (name) => wheels.map((wheel) => name + wheel);

export const words = [
  // tread speed in m/s, then slip angle and longitudinal slip. a slip of one
  // is where the tyre gives its peak force.
  ...each("spin"), ...each("angle"), ...each("slide"),
  // newtons per kilogram of car, then degrees celsius and worn tread.
  ...each("load"), ...each("surface"), ...each("core"), ...each("disc"), ...each("wear"),
  "pitch", "pitchRate", "roll", "rollRate", "heave", "heaveRate",
  "side", "rack", "line", "hold", "abs", "tc", "esc", "tow", "wash", "urge",
];

export function readChassis(car, values, from = 0) {
  for (let i = 0; i < words.length; i++) car[words[i]] = values[from + i];
  return car;
}

// one published frame, with each car's chassis under its own names.
export function readFrame(text) {
  const state = JSON.parse(text);
  for (const car of state.cars) {
    readChassis(car, car.chassis);
    delete car.chassis;
  }
  return state;
}

export const aids = [
  { id: "standard", label: "Standard", hint: "Full ABS, traction and stability control" },
  { id: "sport", label: "Sport", hint: "Late ABS, some wheelspin, light stability" },
  { id: "off", label: "Off", hint: "Wheels lock and spin. Every slide is yours" },
];
export const aidIndex = (id) => Math.max(0, aids.findIndex((aid) => aid.id === id));

// tread temperatures in degrees celsius where each compound gives all of its
// grip. these mirror Spec::window in logic/src/chassis.rs, where a car that
// leans on downforce runs the harder track compound.
export function tyreWindow(model) {
  if (model === "formula") return [82, 112];
  return model === "vector" || vehicle(model).aero > 0.0003 ? [72, 106] : [58, 98];
}
export const tread = (car, wheel) => 0.6 * car["surface" + wheel] + 0.4 * car["core" + wheel];

// slip on one axle over the slip at peak grip, weighted by load. an unloaded
// inside wheel can slide a long way without mattering to the car.
export function axleSlip(car, axle, read = (wheel) => Math.hypot(car["angle" + wheel], car["slide" + wheel])) {
  let total = 0, load = 0;
  for (const wheel of [axle + "L", axle + "R"]) {
    total += read(wheel) * car["load" + wheel];
    load += car["load" + wheel];
  }
  return load ? total / load : 0;
}
