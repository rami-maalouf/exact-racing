import { expect, test } from "bun:test";
import { axes, gamepad, layout } from "../deck/gamepad.js";
import { acrossScreen, turn } from "../deck/touch.js";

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

test("kerbs give short pulses and one impact triggers one stronger pulse", () => {
  const p = device(), events = [];
  p.vibrationActuator = { playEffect: (_, config) => events.push(config) };
  const pad = gamepad(() => [p]);
  pad.sample("drive");
  const car = { hits: 0, impact: 0, speed: 30, kerb: 0.8 };
  pad.feedback(1000, car, true);
  pad.feedback(1100, car, true);
  car.hits = 1;
  car.impact = 14;
  pad.feedback(1101, car, true);
  pad.feedback(1102, car, true);
  pad.feedback(1500, car, false);
  expect(events.map(e => e.duration)).toEqual([60, 125]);
  expect(events[0].strongMagnitude).toBeLessThan(events[1].strongMagnitude);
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
