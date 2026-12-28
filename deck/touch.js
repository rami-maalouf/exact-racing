// the same wheel, tilt calibration and independent pointers drive the game
// on a phone and the lightweight second-screen controller.
const clamp = n => Math.max(-1, Math.min(1, n));
const rad = Math.PI / 180;
export function acrossScreen(beta, gamma, angle) {
  const x = Math.sin(gamma * rad) * Math.cos(beta * rad);
  const y = Math.sin(beta * rad);
  return x * Math.cos(angle * rad) + y * Math.sin(angle * rad);
}

export function turn(delta) {
  return Math.sign(delta) * Math.min(1, Math.max(0, (Math.abs(delta) - 0.04) / 0.42)) || 0;
}

// keep a small neutral band and reach full travel before the edge of the glass.
export function thumbAxis(delta, range, available) {
  const distance = Math.min(range, Math.max(12, available - 8));
  return Math.sign(delta) * Math.min(1, Math.max(0, (Math.abs(delta) - 4) / (distance - 4))) || 0;
}

// soften small corrections on a straight without taking away full lock.
export function analogSteering(x, speed) {
  const fast = Math.min(1, Math.abs(speed) / 70);
  return x * (1 - 0.32 * fast * (1 - Math.abs(x)));
}

export const wheel = `<button type="button" data-wheel aria-label="Drag to steer">
  <svg viewBox="0 0 80 80" aria-hidden="true" fill="none">
    <g stroke="currentColor" stroke-width="6"><circle cx="40" cy="40" r="35"/>
    <path d="M5 37h70M40 39v36"/></g>
    <circle cx="40" cy="40" r="12" fill="currentColor"/><circle cx="40" cy="40" r="6" fill="#131e30"/>
    <path d="M34 5h12" stroke="var(--accent)" stroke-width="8"/>
  </svg><span>Drag to steer</span></button>`;

export function touchControls(surface, { initial, road, update, notice, remember }) {
  const handle = surface.querySelector("[data-wheel]");
  const rim = handle.querySelector("svg");
  const hint = handle.querySelector("span");
  const keys = surface.querySelectorAll("[data-key]");
  const steer = surface.querySelector(".steer-axis");
  const pedals = surface.querySelector(".pedal-axis");
  const pointers = new Map();
  const input = { x: 0, y: 0, lookX: 0, lookY: 0, rear: false };
  let mode = initial, previous = initial, sensor, timer, steering = 0;

  function refresh() {
    const pressed = new Set();
    input.lookX = input.lookY = 0;
    input.x = steering;
    input.y = 0;
    for (const p of pointers.values()) {
      if (p.role === "key") pressed.add(p.key);
      if (p.role === "wheel" || p.role === "steer") input.x = p.x;
      if (p.role === "pedals") input.y = p.y;
      if (p.role === "look") {
        input.lookX = p.x;
        input.lookY = p.y;
      }
    }
    if (pressed.has("brake")) pressed.delete("gas");
    if (pressed.has("left") || pressed.has("right")) input.x = +pressed.has("right") - +pressed.has("left");
    if (pressed.has("gas") || pressed.has("brake")) input.y = +pressed.has("gas") - +pressed.has("brake");
    input.rear = pressed.has("rear");
    if (mode !== "analog") {
      for (const key of keys) key.classList.toggle("on", pressed.has(key.dataset.key));
      rim.style.transform = "rotate(" + input.x * 118 + "deg)";
    }
    update(input, mode);
  }

  function label() {
    surface.dataset.steering = mode;
    const text = mode !== "tilt" ? "Drag to steer" : sensor?.centre == null ? "Hold steady" : "Recenter";
    handle.setAttribute("aria-label", text);
    hint.textContent = text;
  }

  function release() {
    for (const [id, p] of pointers) {
      p.axis?.classList.remove("held");
      if (p.el.hasPointerCapture(id)) p.el.releasePointerCapture(id);
    }
    pointers.clear();
    steering = 0;
    refresh();
  }

  function centre() {
    steering = 0;
    if (sensor) {
      sensor.centre = null;
      label();
      clearTimeout(timer);
      if (!document.hidden && sensor.allowed) timer = setTimeout(() => {
        setMode(previous);
        notice("No motion detected. Use touch or try Tilt again.");
      }, 3000);
    }
    refresh();
  }

  function orientation({ beta, gamma }) {
    if (!sensor || document.hidden || !Number.isFinite(beta) || !Number.isFinite(gamma)) return;
    const angle = screen.orientation?.angle ?? window.orientation ?? 0;
    const x = acrossScreen(beta, gamma, angle);
    if (sensor.centre == null || angle !== sensor.angle) {
      clearTimeout(timer);
      sensor.angle = angle;
      sensor.centre = x;
      label();
    }
    const value = turn(x - sensor.centre);
    if (steering === value) return;
    steering = value;
    refresh();
  }

  async function setMode(next) {
    clearTimeout(timer);
    window.removeEventListener("deviceorientation", orientation);
    sensor = null;
    mode = next;
    if (next !== "tilt") previous = next;
    release();
    label();
    if (mode !== "tilt") return;
    const calibration = sensor = {};
    function fallback(text) {
      if (calibration !== sensor) return;
      setMode(previous);
      notice(text);
    }
    if (!window.isSecureContext || !window.DeviceOrientationEvent) {
      fallback("Tilt needs motion sensors and HTTPS. Touch is available.");
      return;
    }
    try {
      // request permission directly in the button's user activation on ios.
      const access = await DeviceOrientationEvent.requestPermission?.();
      if (access && access !== "granted") return fallback("Motion access denied. Touch is available.");
    } catch {
      return fallback("Motion access unavailable. Touch is available.");
    }
    if (calibration !== sensor) return;
    sensor.allowed = true;
    centre();
    window.addEventListener("deviceorientation", orientation);
  }

  function move(e, p) {
    if (p.role === "key") {
      p.key = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-key]")?.dataset.key;
    } else if (p.axis) {
      const dx = e.clientX - p.startX;
      const dy = p.startY - e.clientY;
      if (p.role === "steer") p.x = thumbAxis(dx, p.range, dx < 0 ? p.startX : innerWidth - p.startX);
      else p.y = thumbAxis(dy, p.range, dy > 0 ? p.startY : innerHeight - p.startY);
      p.axis.style.setProperty("--value", p.x || p.y);
      p.axis.classList.toggle("braking", p.y < 0);
    } else {
      const dx = e.clientX - p.startX;
      if (p.role === "wheel" && mode === "tilt" && Math.abs(dx) > 8) {
        // drag the wheel to take over from a motion sensor at any time.
        clearTimeout(timer);
        window.removeEventListener("deviceorientation", orientation);
        sensor = null;
        previous = mode = "wheel";
        remember?.(mode);
        steering = 0;
        label();
      }
      p.x = clamp(dx / p.range);
      p.y = clamp((e.clientY - p.startY) / p.range);
    }
    refresh();
  }

  // in landscape the gauges stay on the dash. only portrait needs floating guides.
  function showAxis(p) {
    p.axis.classList.add("held");
    if (matchMedia("(orientation: landscape)").matches) {
      surface.setAttribute("data-driven", "");
      return;
    }
    const horizontal = p.role === "steer";
    const instrument = surface.querySelector(horizontal ? "#minimap" : "#dash").getBoundingClientRect();
    let x = p.startX, y = p.startY;
    if (horizontal) {
      y -= 40;
      if (x - p.range - 14 < instrument.right && y + 16 > instrument.top && y - 16 < instrument.bottom)
        y = instrument.bottom + 20 < innerHeight - 30 ? instrument.bottom + 20 : instrument.top - 20;
    } else {
      x -= 44;
      if (x + 16 > instrument.left && x - 16 < instrument.right && y + p.range > instrument.top - 40)
        x = instrument.right + 60 < innerWidth && surface.dataset.camera === "cockpit"
          ? instrument.right + 24 : instrument.left - 24;
    }
    p.axis.style.setProperty("--x", x + "px");
    p.axis.style.setProperty("--y", y + "px");
    p.axis.style.setProperty("--range", p.range + "px");
  }

  function down(e) {
    if (e.button !== 0 || pointers.has(e.pointerId)) return;
    const el = e.target.closest("[data-key],[data-wheel],[data-look]") || (e.target === road && road);
    if (!el) return;
    let role = el.hasAttribute("data-key") ? "key" : el.hasAttribute("data-wheel") ? "wheel" : "look";
    if (el === road) {
      if (surface.hidden || surface.querySelector(".touch").hidden || e.pointerType === "mouse") return;
      const left = e.clientX < innerWidth / 2;
      if (mode === "analog") role = left ? "steer" : "pedals";
      else if (left) role = "wheel";
    }
    if (role !== "key" && [...pointers.values()].some(p => p.role === role)) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    const range = Math.max(48, Math.min(108, (el === road ? innerWidth / 2 : el.clientWidth) * 0.4));
    const p = { role, el, range, startX: e.clientX, startY: e.clientY, x: 0, y: 0 };
    if (role === "steer" || role === "pedals") {
      p.axis = role === "steer" ? steer : pedals;
      p.range = Math.max(44, Math.min(72, Math.min(innerWidth, innerHeight) * 0.17));
      showAxis(p);
    }
    pointers.set(e.pointerId, p);
    if (mode === "tilt" && role === "wheel") centre();
    move(e, p);
  }

  function up(e) {
    pointers.get(e.pointerId)?.axis?.classList.remove("held");
    if (pointers.delete(e.pointerId)) refresh();
  }

  for (const el of [surface, road].filter(Boolean)) {
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", e => {
      const p = pointers.get(e.pointerId);
      if (p) move(e, p);
    });
    for (const event of ["pointercancel", "pointerup", "lostpointercapture"]) el.addEventListener(event, up);
    el.addEventListener("contextmenu", e => e.preventDefault());
  }
  function reset() {
    release();
    if (sensor) centre();
  }
  for (const name of ["blur", "pagehide", "orientationchange"]) window.addEventListener(name, reset);
  screen.orientation?.addEventListener?.("change", reset);
  document.addEventListener("visibilitychange", reset);
  label();
  function choose(next) {
    if (next !== "tilt") remember?.(next);
    return setMode(next);
  }
  return { input, release, centre, setMode, choose, get mode() { return mode; } };
}
