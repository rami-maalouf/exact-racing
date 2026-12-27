import { vehicle, vehicleId } from "./models.js";
import { gamepad } from "./gamepad.js";
import { analogSteering, touchControls } from "./touch.js";
import { controllerPanel } from "./controller-panel.js";
import { navigation } from "./navigation.js";

export function nextCamera(camera) {
  return { chase: "nose", nose: "cockpit", cockpit: "chase" }[camera];
}

export function driverControls(root, icon, act) {
  const pad = gamepad();
  const cursor = navigation(root);
  const toast = root.querySelector("#control-message");
  let timer, panel, phone, phoneStamp = 0, lastSend = -Infinity, lastMode, previousMode;
  let keyRear = false, lastPad, hand = "", activeTouch, cameraX = 0, cameraY = 0;
  const landscape = matchMedia("(pointer: coarse) and (orientation: landscape) and (max-height: 560px)");
  const defaultMode = () => landscape.matches ? "analog" : "buttons";
  let preference;
  try {
    const saved = localStorage.getItem("exact-racing:steering");
    if (["analog", "buttons", "wheel"].includes(saved)) preference = saved;
  } catch {}
  function remember(mode) {
    preference = mode;
    try { localStorage.setItem("exact-racing:steering", mode); } catch {}
  }
  function notify(text) {
    clearTimeout(timer);
    toast.textContent = text;
    toast.hidden = false;
    timer = setTimeout(() => { toast.hidden = true; }, 2600);
  }
  const touch = touchControls(root.querySelector("#hud"), {
    initial: preference || defaultMode(), road: root.querySelector("#asphalt"),
    remember,
    notice(text) {
      if (panel.open) panel.mode(touch.mode, text);
      else notify(text);
    },
    update(input, mode) {
      if (activeTouch === mode) return;
      activeTouch = mode;
      panel.mode(mode);
    },
  });
  activeTouch = touch.mode;
  landscape.addEventListener("change", () => {
    if (!preference && touch.mode !== "tilt") touch.setMode(defaultMode());
  });

  function mode() {
    if (document.hidden || !document.hasFocus()) return "off";
    if (root.querySelector("dialog[open]") || root.querySelector("#hud").hidden) return "menu";
    return "drive";
  }
  function action(id, remote = false) {
    const context = mode();
    if (context === "off") return;
    if (id === "controls" && !remote) {
      if (panel.open || !root.querySelector("dialog[open]")) act("controls");
    } else if (context === "menu") cursor.act(id, remote);
    else if (["camera", "line", "reverse", "pause", "auto", "rewind", "shift-up", "shift-down"].includes(id)) act(id);
  }

  panel = controllerPanel(root, icon, touch, notify, msg => {
    if (!msg) {
      phone = null;
      phoneStamp = 0;
      cursor.clear();
      lastSend = -Infinity;
      return;
    }
    // the phone echoes the last game timestamp. reject late traffic even if
    // the network releases a queue of old pedal samples all at once.
    const now = performance.now();
    if (msg.stamp > now || now - msg.stamp > 650 || msg.stamp < phoneStamp) return;
    const context = mode();
    if (context === "off" || context !== msg.mode || panel.open) return;
    phoneStamp = msg.stamp;
    phone = { ...msg, received: now };
    if (msg.action) action(msg.action, true);
  });

  function release() {
    keyRear = false;
    phone = null;
    touch.release();
    cursor.clear();
    cameraX = cameraY = 0;
  }

  function sendState(now, state, context, track) {
    if (lastMode === context && now - lastSend < (context === "drive" ? 80 : 160)) return;
    let menu;
    if (context === "menu") menu = cursor.label();
    const mode = context === "drive" || menu ? context : "off";
    lastMode = context;
    lastSend = now;
    const car = state.cars[0];
    panel.send({
      type: "state", mode, menu, stamp: Math.floor(now), track: track.name,
      circuit: track.key,
      positions: mode === "drive" ? state.cars.map(c => c.finish < 0 ? null : Math.round(c.s)) : undefined,
      speed: Math.round(Math.hypot(car.speed, car.lateral) * 3.6), gear: car.gear,
      revs: Math.round(100 * car.rpm / vehicle(vehicleId(state)).rpm),
      lap: state.lap, place: state.trial ? null : state.place,
      auto: state.auto, online: !!state.online, paused: !!state.paused, lights: state.countdown,
    });
  }

  function sample(now, dt, state, options, track) {
    const context = mode();
    const gears = options.setup.gears && !state?.online;
    options.setup.remote = panel.connected;
    const device = pad.sample(context, gears);
    panel.padInfo(device, gears);
    if (!device.name) hand = "";
    else if (device.x || device.y || device.action) hand = device.name;
    if (device.name !== lastPad || context !== previousMode) {
      cursor.clear();
      if (device.name && context === "menu" && !panel.connected) cursor.focus(false);
      previousMode = context;
      lastPad = device.name;
    }
    if (context === "menu" && device.name) cursor.refresh();
    if (device.action) action(device.action);
    if (panel.connected && state.cars.length) sendState(now, state, context, track);
    if (phone && (now - phone.received > 350 || now - phone.stamp > 650)) phone = null;
    const driving = context === "drive" && state && !state.paused;
    const fingers = touch.input;
    const dx = fingers.lookX || phone?.lookX || device.lookX || 0;
    const dy = fingers.lookY || phone?.lookY || device.lookY || 0;
    const blend = 1 - Math.exp(-dt * 16);
    cameraX = driving ? cameraX + (dx - cameraX) * blend : 0;
    cameraY = driving ? cameraY + (dy - cameraY) * blend : 0;
    options.pan = cameraX;
    options.tilt = cameraY;
    options.centerDash = landscape.matches && touch.mode === "analog" && !state?.auto;
    options.behind = !!(driving && (keyRear || fingers.rear || phone?.rear || device.rear));
    if (!driving || state.auto) return [0, 0];
    const steer = touch.mode === "analog" ? analogSteering(fingers.x, state.cars[0].speed) : fingers.x;
    const x = steer || phone?.x || device.x || 0;
    const brake = Math.min(0, fingers.y, phone?.y || 0, device.y || 0);
    const y = brake || fingers.y || phone?.y || device.y || 0;
    return [x, y];
  }

  window.addEventListener("keydown", () => { hand = ""; });

  return {
    sample, release,
    // the controller that drives now, so that a note names its button and not a key.
    get hand() { return hand; },
    // after the picture of this state, so the hands feel the wheels that the eye sees.
    feel(now, state) {
      if (mode() === "drive" && !state.paused) pad.feedback(now, state.cars[0], panel.rumble && !state.auto);
    },
    toggle() { panel.toggle(); },
    rear(value) { keyRear = value; },
    get open() { return panel.open; },
  };
}
