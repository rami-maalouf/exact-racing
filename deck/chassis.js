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
  "side", "rack", "line", "hold", "abs", "tc", "esc", "tow", "wash",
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
