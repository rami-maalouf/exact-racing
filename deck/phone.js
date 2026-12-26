import { wheelLink, wheelEndpoint } from "./wheel-link.js";
import { touchControls, wheel } from "./touch.js";

const $ = selector => document.querySelector(selector);
const deck = $("#deck");
const drive = $("#drive");
const menu = $("#menu");
const set = (selector, value) => {
  const el = $(selector);
  if (el.textContent !== String(value)) el.textContent = value;
};
let state, paired = false, lastSend = 0, lastReply = 0, toast, lock, dirty;
let chart, track;
const link = wheelLink(receive);
$("#wheel").innerHTML = wheel;

function notice(message) {
  clearTimeout(toast);
  set("#notice", message);
  $("#notice").hidden = false;
  toast = setTimeout(() => { $("#notice").hidden = true; }, 3000);
}

function transmit(action) {
  if (!paired || !state) return;
  const { mode, stamp } = state;
  const { x, y, rear, lookX, lookY } = touch.input;
  const input = mode === "drive" && !document.hidden
    ? { x, y, rear, lookX, lookY } : { x: 0, y: 0, lookX: 0, lookY: 0, rear: false };
  if (link.send({ type: "input", ...input, mode, stamp, action })) {
    lastSend = performance.now();
    dirty = false;
  }
}

const touch = touchControls(drive, {
  initial: "wheel",
  notice,
  update(input, mode) {
    $("#wheel-mode").setAttribute("aria-pressed", mode === "wheel");
    $("#tilt-mode").setAttribute("aria-pressed", mode === "tilt");
    dirty = true;
    if (paired && performance.now() - lastSend >= 20) transmit();
  },
});

function finish(title, help = "Open Controls in the game and select Phone to create a new code.") {
  link.close();
  paired = false;
  state = null;
  touch.setMode("wheel");
  lock?.release().catch(() => {});
  lock = null;
  deck.hidden = true;
  $("#pair").hidden = false;
  set("#title", title);
  set("#help", help);
  $("#connect").hidden = false;
  $("#cancel").hidden = true;
  $("#code").value = "";
}

// load just the surveyed paths on demand. the game supplies station numbers
// and this page draws them on its own local circuit, never remote markup.
const offMap = () => notice("Map unavailable. Check your connection.");
function drawMap() {
  if (!chart || !state?.positions) return;
  if (track?.key !== state.circuit) {
    track = chart.circuit(state.circuit);
    chart.surveyed(track.key).then(drawMap, offMap);
    $("#map").innerHTML = chart.outline(track);
    const svg = $("#map svg");
    const radius = Math.max(svg.viewBox.baseVal.width, svg.viewBox.baseVal.height) * 0.036;
    for (let i = 3; i >= 0; i--) {
      const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      dot.setAttribute("r", i ? radius * 0.7 : radius);
      dot.setAttribute("fill", i ? "#90ebff" : "#ff572b");
      dot.setAttribute("stroke", "#fff");
      dot.setAttribute("stroke-width", radius / 4);
      svg.append(dot);
    }
  }
  for (const [i, dot] of $("#map").querySelectorAll("circle").entries()) {
    const s = state.positions[3 - i];
    const known = track.points && Number.isFinite(s);
    dot.style.display = known ? "" : "none";
    if (!known) continue;
    const pos = track.at(s);
    dot.setAttribute("cx", pos.x);
    dot.setAttribute("cy", pos.z);
  }
  set("#gauge small", state.speed + " km/h   ·   " + (state.gear || "R"));
}

$("#map-mode").onclick = async () => {
  const button = $("#map-mode");
  button.disabled = true;
  try {
    if (!chart) {
      const [{ circuit, surveyed }, { outline }] = await Promise.all([import("./track.js"), import("./venues.js")]);
      chart = { circuit, surveyed, outline };
    }
    const show = $("#gauge").classList.toggle("mapping");
    button.setAttribute("aria-pressed", show);
    button.textContent = show ? "Dash" : "Map";
    if (show) drawMap();
    else set("#gauge small", "Drag to look");
  } catch {
    offMap();
  } finally {
    button.disabled = false;
  }
};

function open(code, token) {
  set("#title", "Connecting");
  set("#help", "Keep the pairing window open in the game.");
  $("#connect").hidden = true;
  $("#cancel").hidden = false;
  $("#code").blur();
  link.open(wheelEndpoint("phone/" + code), { type: "pair", token });
}

async function awake() {
  if (!paired || document.hidden || (lock && !lock.released)) return;
  try {
    lock = await navigator.wakeLock?.request("screen");
    if (!paired) await lock?.release();
  } catch {}
}

function receive(msg) {
  if (msg.type === "pending") {
    set("#title", "Match " + msg.pin);
    set("#help", "If the number matches, choose Connect phone in the game.");
  } else if (msg.type === "connected") {
    paired = true;
    lastReply = performance.now();
    awake();
  } else if (msg.type === "state" && paired) {
    lastReply = performance.now();
    const { mode } = msg;
    if (state?.mode !== mode) {
      state = null;
      touch.release();
      $("#pair").hidden = true;
      deck.hidden = false;
      drive.hidden = mode !== "drive";
      $("#map-mode").hidden = drive.hidden;
      menu.hidden = mode !== "menu";
      $("#waiting").hidden = mode !== "off";
    }
    state = msg;
    set("#track", msg.track);
    set("#info", mode === "drive" ? msg.lights > 0 ? "Start in " + msg.lights
      : (msg.place ? "P" + msg.place + "  ·  " : "") + "Lap " + msg.lap + " / 2"
      : msg.paused ? "Paused" : "Connected");
    if (mode === "menu") set("#selection", msg.menu);
    if (mode !== "drive") return;
    set("#speed", msg.speed);
    set("#gear", msg.gear === 0 ? "R" : msg.gear);
    if ($("#gauge").classList.contains("mapping")) drawMap();
    const revs = Math.max(0, Math.min(100, msg.revs));
    $("#rpm").style.strokeDashoffset = 100 - revs;
    $("#rpm").classList.toggle("high", revs > 90);
    const gear = '[data-command="reverse"]';
    set(gear, msg.gear === 0 ? "Drive" : "Reverse");
    $(gear).disabled = msg.speed > 5 || msg.lights > 0 || !!msg.auto;
    set('[data-command="pause"]', msg.online ? "Menu" : "Pause");
    $("#takeover").hidden = !msg.auto;
  } else if (msg.type === "expired") finish("Code expired");
  else if (msg.type === "offline" || msg.type === "disconnected") {
    if (paired) finish("Phone disconnected");
    else finish("Couldn’t connect", "Check the six digits or scan a fresh QR code. Only one phone can connect at a time.");
  }
}

$("#connect").onsubmit = e => {
  e.preventDefault();
  open($("#code").value);
};
$("#code").oninput = e => {
  const digits = e.target.value.replace(/\D/g, "").slice(0, 6);
  if (digits !== e.target.value) e.target.value = digits;
  // reveal connect above the phone keyboard without submitting the code.
  if (digits.length === 6 && !e.isComposing) e.target.blur();
};
$("#cancel").onclick = () => finish("Pair your phone");
$("#disconnect").onclick = () => finish("Disconnected");
$("#wheel-mode").onclick = () => touch.setMode("wheel");
$("#tilt-mode").onclick = async () => {
  await touch.setMode("tilt");
  if (touch.mode === "tilt") notice("Hold the phone steady. Tap the wheel to recenter.");
};
for (const button of document.querySelectorAll("[data-command]")) {
  button.onclick = () => transmit(button.dataset.command);
  // a secondary touch doesn't always produce a click when a pedal is held.
  button.onpointerdown = e => {
    if (e.pointerType === "touch" && !e.isPrimary) {
      e.preventDefault();
      button.click();
    }
  };
}
function release() {
  touch.release();
  transmit();
}
window.addEventListener("blur", release);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) release();
  else awake();
});
setInterval(() => {
  if (!paired || document.hidden) return;
  const now = performance.now();
  if (now - lastReply > 1600) {
    if (state) {
      state = null;
      touch.release();
      menu.hidden = drive.hidden = true;
      $("#waiting").hidden = false;
    }
    return;
  }
  if (dirty || now - lastSend >= 95) transmit();
}, 25);

function scan() {
  if (!location.hash) return;
  const query = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, "", location.pathname);
  const token = query.get("token");
  const code = query.get("code");
  if (!paired && token && /^\d{6}$/.test(code)) open(code, token);
}
window.addEventListener("hashchange", scan);
scan();
