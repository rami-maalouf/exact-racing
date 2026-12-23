import { wheels } from "./chassis.js";

// standard browser positions match the controls in open city streets.
const menuKeys = { 0: "select", 1: "back", 8: "controls", 9: "start", 12: "up", 13: "down", 14: "left", 15: "right" };
const driveKeys = { 0: "auto", 2: "line", 3: "reverse", 5: "camera", 8: "controls", 9: "pause" };
// with manual gears the shoulder buttons shift, as they do on a race wheel.
const shiftKeys = { ...driveKeys, 4: "shift-down", 5: "shift-up", 12: "camera" };
const clamp = value => Math.min(1, Math.max(-1, Number.isFinite(value) ? value : 0));
const pressed = (pad, i) => !!pad.buttons[i]?.pressed;
const pressure = (pad, i) => Math.max(0, clamp(pad.buttons[i]?.value || +pressed(pad, i)));

function stick(pad, start) {
  const x = clamp(pad.axes[start]);
  const y = clamp(pad.axes[start + 1]);
  const radius = Math.hypot(x, y);
  if (radius <= 0.15) return [0, 0];
  const scale = Math.min(1, (radius - 0.15) / 0.85) / radius;
  return [x * scale, y * scale];
}

export function layout(id = "") {
  if (/dualsense|dualshock|playstation|sony|054c|wireless controller.*(?:0ce6|09cc|05c4)/i.test(id)) return "PlayStation";
  if (/xbox|xinput|microsoft|045e/i.test(id)) return "Xbox";
  return "Gamepad";
}

export function axes(pad, gears = false) {
  const [x] = stick(pad, 0);
  const [lookX, lookY] = stick(pad, 2);
  const gas = pressure(pad, 7);
  const brake = pressure(pad, 6);
  // use the same dead zone as the exact host in solo and online races.
  const travel = brake > 0.15 ? -brake : gas;
  const y = Math.sign(travel) * Math.max(0, (Math.abs(travel) - 0.15) / 0.85) || 0;
  return { x, y, gas, brake, lookX, lookY, rear: pressed(pad, gears ? 13 : 4) };
}

function rumble(pad, strength, duration) {
  const motor = pad?.vibrationActuator;
  if (!motor?.playEffect) return;
  try {
    motor.playEffect("dual-rumble", {
      duration, startDelay: 0, weakMagnitude: Math.min(1, strength * 1.35), strongMagnitude: strength,
    })?.catch(() => {});
  } catch {}
}

export function gamepad(read = () => navigator.getGamepads?.()) {
  let current, previous = [], direction, lastPulse = 0, hits, steerBlocked, pedalBlocked;
  function sample(mode, gears = false) {
    let devices;
    try {
      devices = read();
    } catch {
      current = undefined;
      return { issue: "Controller access is blocked in this browser." };
    }
    const pads = Array.from(devices ?? []).filter(p => p && p.connected !== false);
    const standard = pads.filter(p => p.mapping === "standard");
    const active = standard.find(p => p.index === current?.index && p.id === current?.id);
    const moving = p => p.buttons.some(b => b?.pressed || b?.value > 0.15) || p.axes.some(v => Math.abs(v) > 0.3);
    const pad = (active && moving(active) && active) || standard.find(moving) || active || standard[0];
    if (!pad) {
      current = undefined;
      return { issue: !devices ? "This browser does not support gamepads."
        : pads.length ? "No standard button layout. Try USB or another browser." : "" };
    }
    const fresh = !active || pad !== active;
    current = pad;
    const input = axes(pad, gears);
    const keys = mode !== "drive" ? menuKeys : gears ? shiftKeys : driveKeys;
    let action;
    // a press used to wake the controller must never confirm a menu item.
    for (let i = 0; i <= 15; i++) {
      const down = pressed(pad, i);
      if (!fresh && down && !previous[i]) action ??= keys[i];
      previous[i] = down;
    }
    const [x, y] = pad.axes;
    const next = Math.max(Math.abs(x), Math.abs(y)) < (direction ? 0.32 : 0.62) ? null
      : Math.abs(x) > Math.abs(y) ? (x > 0 ? "right" : "left") : (y > 0 ? "down" : "up");
    if (mode === "menu" && !fresh && !direction) action ??= next;
    direction = next;
    if (fresh) {
      hits = undefined;
      steerBlocked = pedalBlocked = false;
    }
    if (!input.x || mode !== "drive") steerBlocked = !!input.x;
    if (!input.y || mode !== "drive") pedalBlocked = !!input.y;
    if (mode === "drive" && steerBlocked) input.x = 0;
    if (mode === "drive" && pedalBlocked) input.y = 0;
    return {
      ...input, name: layout(pad.id), haptics: !!pad.vibrationActuator?.playEffect,
      action: mode === "off" ? null : action,
    };
  }

  function feedback(now, car, enabled) {
    const impact = hits != null && car?.hits > hits;
    hits = car?.hits;
    if (!current || !enabled || !car) return;
    if (impact) {
      rumble(current, Math.min(1, 0.2 + car.impact / 14), 125);
      lastPulse = now;
    } else if (car.kerb > 0.05 && Math.abs(car.speed) > 6 && now - lastPulse > 140) {
      rumble(current, Math.min(0.38, car.kerb * Math.abs(car.speed) / 120), 60);
      lastPulse = now;
    } else if (now - lastPulse > 70) {
      // a locked or spinning tyre shudders. the controllers pulse against it.
      const slide = wheels.reduce((most, wheel) => Math.max(most, Math.abs(car["slide" + wheel] ?? 0)), 0);
      const strength = Math.max(0.3 * Math.min(1, (slide - 1.2) / 3), 0.16 * (car.abs > 0.05), 0.1 * (car.tc > 0.05));
      if (Math.abs(car.speed) < 3 || strength < 0.04) return;
      rumble(current, strength, 45);
      lastPulse = now;
    }
  }
  return { sample, feedback };
}
