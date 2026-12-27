import { expect, test } from "bun:test";
import { axes, gamepad, layout } from "../deck/gamepad.js";
import { driverSetup } from "../deck/setup.js";
import { acrossScreen, analogSteering, thumbAxis, turn } from "../deck/touch.js";

test("thumb travel has a quiet center and reaches both stops even near the edge", () => {
  for (const sign of [-1, 1]) {
    assertAxis(sign, 64, 200);
    assertAxis(sign, 32, 40);
  }
  function assertAxis(sign, end, space) {
    expect(thumbAxis(4 * sign, 64, space)).toBe(0);
    expect(thumbAxis((end + 4) / 2 * sign, 64, space)).toBe(0.5 * sign);
    expect(thumbAxis(end * sign, 64, space)).toBe(sign);
    expect(thumbAxis(100 * sign, 64, space)).toBe(sign);
  }
});

test("speed softens small corrections without limiting steering travel", () => {
  expect(analogSteering(0.25, 0)).toBe(0.25);
  expect(analogSteering(0.25, 70)).toBeLessThan(analogSteering(0.25, 35));
  expect(analogSteering(-0.25, 70)).toBe(-analogSteering(0.25, 70));
  for (const x of [-1, 0, 1]) expect(analogSteering(x, 90)).toBe(x);
});

function device(id = "Xbox Wireless Controller", index = 0) {
  return {
    id, index, connected: true, mapping: "standard", axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
  };
}

test("standard pads use the actual analog travel, suppress drift and prioritize braking", () => {
  const p = device();
  p.axes[0] = -0.14;
  p.buttons[7].value = 0.575;
  expect(axes(p).x).toBe(0);
  expect(axes(p).y).toBeCloseTo(0.5);
  p.axes[0] = 0.575;
  expect(axes(p).x).toBeCloseTo(0.5);
  p.axes = [1, 1, -1, 0];
  p.buttons[6].pressed = true;
  expect(axes(p).x).toBeCloseTo(Math.SQRT1_2);
  expect(axes(p).lookX).toBe(-1);
  expect(axes(p).y).toBe(-1);
  p.buttons[6].value = 0.32;
  expect(axes(p).y).toBeCloseTo(-0.2);
  p.axes = [NaN, undefined, Infinity];
  expect(axes(p).x).toBe(0);
  expect(axes(p).lookX).toBe(0);
});

test("controller family changes button prompts without exposing a persistent hardware id", () => {
  for (const id of ["DualSense Wireless Controller", "DUALSHOCK 4", "Wireless Controller (Vendor: 054c Product: 09cc)"])
    expect(layout(id)).toBe("PlayStation");
  for (const id of ["Xbox One", "XInput STANDARD GAMEPAD", "045e"]) expect(layout(id)).toBe("Xbox");
  expect(layout("Unrecognized Device")).toBe("Gamepad");
});

test("wake presses, modal controls and held buttons must not fire in a different context", () => {
  const p = device();
  const { sample } = gamepad(() => [null, p]);
  p.buttons[0].pressed = true;
  expect(sample("menu").action).toBeFalsy();
  p.buttons[0].pressed = false;
  sample("menu");
  p.buttons[0].pressed = true;
  expect(sample("menu").action).toBe("select");
  expect(sample("drive").action).toBeFalsy();
  p.buttons[9].pressed = true;
  expect(sample("drive").action).toBe("pause");
  p.buttons[7].value = 0.75;
  p.axes[0] = 0.7;
  expect(sample("menu").action).toBe("right");
  p.axes[0] = 0.48;
  expect(sample("menu").action).toBeFalsy();
  p.axes[0] = 0.8;
  expect(sample("menu").action).toBeFalsy();
  expect(sample("drive").x).toBe(0);
  expect(sample("drive").y).toBe(0);
  p.axes[0] = p.buttons[7].value = 0;
  sample("drive");
  p.buttons[7].value = 1;
  p.axes[0] = -1;
  expect(sample("drive")).toMatchObject({ x: -1, y: 1 });
  p.buttons[3].pressed = true;
  expect(sample("off").action).toBeFalsy();
  expect(sample("drive").action).toBeFalsy();
});

test("switch to an active pad, drop disconnected input, tolerate blocked and nonstandard devices", () => {
  const a = device(), b = device("DualSense", 1);
  const { sample } = gamepad(() => [a, b]);
  expect(sample("drive").name).toBe("Xbox");
  b.buttons[6].value = 1;
  expect(sample("drive")).toMatchObject({ name: "PlayStation", y: -1 });
  b.connected = false;
  expect(sample("drive")).toMatchObject({ name: "Xbox", y: 0 });
  a.mapping = "";
  expect(sample("drive").issue).toContain("standard");
  expect(gamepad(() => { throw Error(); }).sample("drive").issue).toContain("blocked");
});

// a car whose four tyres roll on asphalt. the order is front left, front right, rear left, rear right.
function rolling(speed) {
  const tyre = () => ({ kerb: 0, gravel: 0, grass: 0, blow: 0, load: 2.45 });
  return { speed, gear: 3, hits: 0, impact: 0, throttle: 0, brake: 0, ride: { tyres: [tyre(), tyre(), tyre(), tyre()], body: { scrape: 0 }, help: { brake: 0, gas: 0 } } };
}
function shaking(effects) {
  const p = device(), events = [];
  p.vibrationActuator = { effects, playEffect: (kind, config) => events.push({ kind, ...config }) };
  const pad = gamepad(() => [p]);
  pad.sample("drive");
  let now = 1000;
  // one picture later.
  return { events, step: (car, enabled = true) => pad.feedback((now += 1000 / 60), car, enabled) };
}

test("a kerb shakes the hand of its side, first for the front wheel and then for the rear one", () => {
  const { events, step } = shaking(), car = rolling(40), blow = (i) => {
    car.ride.tyres[i].blow = 0.9;
    step(car);
    car.ride.tyres[i].blow = 0;
  };
  step(car);
  expect(events).toHaveLength(0);
  blow(0);
  const front = events.at(-1);
  expect(front.strongMagnitude).toBeGreaterThan(2 * front.weakMagnitude);
  for (let i = 0; i < 12; i++) step(car);
  const quiet = events.length;
  step(car);
  expect(events).toHaveLength(quiet);
  blow(2);
  expect(events.at(-1).strongMagnitude).toBeGreaterThan(0.8);
  for (let i = 0; i < 12; i++) step(car);
  blow(1);
  expect(events.at(-1).weakMagnitude).toBeGreaterThan(2 * events.at(-1).strongMagnitude);
});

test("a wall is stronger than a gear, sliding tyres reach the triggers, and nothing plays when it is off", () => {
  const { events, step } = shaking(["dual-rumble", "trigger-rumble"]), car = rolling(40);
  step(car);
  car.gear = 4;
  step(car);
  const gear = events.at(-1).strongMagnitude;
  for (let i = 0; i < 20; i++) step(car);
  car.hits = 1;
  car.impact = 12;
  step(car);
  expect(events.at(-1).strongMagnitude).toBeGreaterThan(2 * gear);
  for (let i = 0; i < 30; i++) step(car);
  Object.assign(car, { brake: 1, slideFL: 4 });
  events.length = 0;
  for (let i = 0; i < 12; i++) step(car);
  expect(events[0].kind).toBe("trigger-rumble");
  expect(Math.max(...events.map((e) => e.leftTrigger))).toBeGreaterThan(0.4);
  expect(Math.max(...events.map((e) => e.rightTrigger))).toBe(0);
  // the electronics hold the wheels before they slide, and the pedal still knocks.
  car.slideFL = 0.9;
  car.ride.help.brake = 1;
  events.length = 0;
  for (let i = 0; i < 12; i++) step(car);
  expect(Math.max(...events.map((e) => e.leftTrigger))).toBeGreaterThan(0.4);
  car.ride.help.brake = 0;
  events.length = 0;
  for (let i = 0; i < 12; i++) step(car, false);
  expect(events).toHaveLength(0);
});

test("the motion blur is kept between visits, and a broken value falls back", () => {
  const box = {}, storage = { getItem: (key) => box[key] ?? null, setItem: (key, value) => (box[key] = value) };
  const first = driverSetup(storage);
  expect(first.blur).toBe("off");
  first.cycleBlur();
  expect(driverSetup(storage).blur).toBe("low");
  first.cycleBlur();
  expect(driverSetup(storage).blur).toBe("full");
  box["exact-racing:setup"] = JSON.stringify({ blur: "wild" });
  expect(driverSetup(storage).blur).toBe("off");
});

test("gravity projected across the display turns the same way in either landscape and portrait", () => {
  expect(acrossScreen(0, 30, 0)).toBeCloseTo(0.5);
  expect(acrossScreen(30, 0, 90)).toBeCloseTo(0.5);
  expect(acrossScreen(-30, 0, 270)).toBeCloseTo(0.5);
  expect(acrossScreen(30, -30, 180)).toBeCloseTo(Math.sqrt(3) / 4);
  expect(turn(-0.03)).toBe(0);
  expect(turn(0.25)).toBeCloseTo(0.5);
  expect(turn(-0.6)).toBe(-1);
  expect(turn(0.6)).toBe(1);
});
