import { createView } from "./drive.js";
import { circuits, circuit } from "./track.js";
import { selector, showCircuit, location as trackLocation } from "./venues.js";
import { powerUnit } from "./sound.js";

const root = document.createElement("div");
root.id = "racing";
const glyphs = {
  camera: '<rect x="2" y="5" width="14" height="14" rx="2"/><path d="m16 10 6-4v12l-6-4z"/>',
  pause: '<path d="M8 5v14m8-14v14" stroke-width="4"/>',
  sound: '<path d="M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8M19 5q7 7 0 14"/>',
  mute: '<path d="M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6"/>',
  arrow: '<path d="M2 12h19m-7-7 7 7-7 7"/>',
  watch: '<path d="M6 3l14 9-14 9z"/>',
};
function icon(name) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${glyphs[name]}</svg>`;
}
let track = circuit(new URL(location.href).searchParams.get("track"));
const controls =
  "<span><kbd>W A S D</kbd> Drive</span><span><kbd>Space</kbd> Brake</span><span><kbd>C</kbd> Camera</span><span><kbd>Q</kbd> Look back</span><span><kbd>Esc</kbd> Pause</span>";
const action = (id, label) =>
  `<button data-action="${id}" class="primary"><span>${label}</span>${icon("arrow")}</button>`;
root.innerHTML = `
  <canvas id="asphalt"></canvas>
  <section id="loading" role="status">Preparing circuit</section>
  <section id="garage" hidden>
    <header><div class="wordmark"><i></i>EXACT <b>RACING</b></div>
      <nav class="venues" aria-label="Circuit">${selector}</nav>
      <button class="audio round" data-action="audio" aria-label="Toggle sound"></button></header>
    <div class="setup">
      <div class="eyebrow"></div>
      <h1 aria-live="polite"></h1>
      <div class="settings">
        <div class="switch" role="group" aria-label="Car class"><button data-action="formula">Formula</button><button data-action="gt">Vector GT</button></div>
        <div class="switch" role="group" aria-label="Session"><button data-action="race">Race</button><button data-action="trial">Time trial</button></div>
        <div class="details"></div>
        ${action("launch", "Start race")}
        <button data-action="watch" class="watch">${icon("watch")}Watch a run</button>
      </div>
    </div>
    <footer><div class="keys">${controls}</div><div id="record"></div></footer>
    <div class="inset"></div>
  </section>
  <section id="hud" hidden>
    <div id="position"><div id="place"></div><div id="lap"></div></div>
    <div class="timing"><strong id="clock"></strong><small id="split"></small></div>
    <div class="buttons"><button class="round" data-action="camera" aria-label="Switch camera">${icon("camera")}</button><button class="round" data-action="pause" aria-label="Pause">${icon("pause")}</button></div>
    <div id="minimap"></div>
    <div id="dash"><small id="target" hidden></small><div class="revs"><i></i></div><div class="numbers"><b id="speed">0</b><small>km/h</small><b id="gear">1</b></div>
    <div class="pedals"><i></i><i></i></div></div>
    <strong id="lights"></strong>
    <button id="direction" data-action="reverse" hidden></button>
    <button id="takeover" data-action="auto" hidden>Take control</button>
    <div class="touch"><button data-key="left" aria-label="Steer left">‹</button><button data-key="right" aria-label="Steer right">›</button><button data-key="brake">Brake</button><button data-key="gas">Gas</button></div>
  </section>
  <section id="pause" class="overlay" hidden>
    <div class="sheet"><div class="eyebrow"></div>
      <h2>Paused</h2>
      <div class="tuning"><button data-action="camera">Camera <b></b></button><button data-action="line">Racing line <b></b></button>
      <button data-action="audio">Sound <b></b></button>
      <button data-action="recover">Recover car</button></div>
      <div class="keys">${controls}</div>
      ${action("pause", "Resume")}
      <div class="other"><button data-action="restart">Restart</button><button data-action="menu">Exit to garage</button></div>
    </div>
  </section>
  <section id="finish" class="overlay" hidden>
    <div class="sheet"><div class="eyebrow"></div>
      <h2></h2><strong class="final-time"></strong>
      <table><thead><tr><th>Lap</th><th>S1</th><th>S2</th><th>S3</th><th>Time</th></tr></thead><tbody></tbody></table>
      <p></p>
      ${action("restart", "Race again")}
      <button data-action="menu">Exit to garage</button>
    </div>
  </section>
`;
document.body.append(root);
const $ = (s) => root.querySelector(s);
const test = (id) => document.querySelector('[data-testid="' + id + '"]');
const time = (s) => {
  const ms = Math.round(s * 1000);
  return (
    Math.floor(ms / 60000) +
    ":" +
    String(Math.floor(ms / 1000) % 60).padStart(2, "0") +
    "." +
    String(ms % 1000).padStart(3, "0")
  );
};
const options = { formula: true, trial: false, camera: "chase", line: "full", behind: false, sound: true };
const engine = powerUnit();
const held = new Map();
let state,
  ready = false,
  previous,
  previousPhase;
const set = (selector, value) => {
  const node = $(selector);
  if (node.textContent !== String(value)) node.textContent = value;
};
const recordKey = () =>
  "exact-racing:" +
  (track.key === "aurelia" ? "aurelia2" : track.key) +
  ":" +
  Number(options.formula) +
  ":" +
  Number(options.trial);
function record() {
  try {
    return Number(localStorage.getItem(recordKey())) || 0;
  } catch {
    return 0;
  }
}
function choices() {
  for (const [id, active] of Object.entries({
    formula: options.formula,
    gt: !options.formula,
    race: !options.trial,
    trial: options.trial,
  })) {
    $('[data-action="' + id + '"]').setAttribute("aria-pressed", active);
  }
  const mode = options.trial ? "Solo" : "4 drivers";
  set(".details", mode + "   /   2 laps   /   Manual steering");
  set(".primary span", options.trial ? "Start time trial" : "Start race");
  set("#record", record() ? "Personal best   " + time(record()) : "");
  $(".audio").innerHTML = icon(options.sound ? "sound" : "mute");
  $(".audio").setAttribute("aria-pressed", options.sound);
  if (!state) return;
  for (const [id, value] of Object.entries({
    camera: options.camera,
    line: options.line,
    audio: options.sound ? "on" : "off",
  })) {
    set('#pause [data-action="' + id + '"] b', value);
  }
}
function results(s) {
  const best = record();
  const improved = !s.assisted && (!best || s.time < best);
  if (improved)
    try {
      localStorage.setItem(recordKey(), String(s.time));
    } catch {}
  const type = s.formula ? "Formula" : "Vector GT";
  set("#finish .eyebrow", type + " / " + track.name);
  set("#finish h2", s.trial ? "Trial complete" : s.place === 1 ? "Victory" : "Finished P" + s.place);
  set("#finish .final-time", time(s.time));
  const sec = s.sectors;
  $("#finish tbody").innerHTML = [0, 3]
    .map((start, j) => {
      const row = sec.slice(start, start + 3);
      const lapTime = row.reduce((a, b) => a + b, 0);
      return `<tr><th>${j + 1}</th>${row.map((n, i) => `<td class="${n <= sec[3 - start + i] ? "fast" : ""}">${n.toFixed(3)}</td>`).join("")}<td>${time(lapTime)}</td></tr>`;
    })
    .join("");
  set(
    "#finish p",
    s.assisted
      ? "Demo or recovery used. Personal best unchanged."
      : improved
        ? "New personal best"
        : "Personal best   " + time(best),
  );
  set("#finish .primary span", s.auto ? "Watch again" : s.trial ? "Retry time trial" : "Race again");
}
function send(id) {
  test(id).click();
  test("world").focus({ preventScroll: true });
}
function act(id) {
  if (!ready || !state) return;
  if (id.startsWith("venue-") && state.phase === "menu") {
    const next = circuit(id.slice(6));
    if (track === next) return;
    track = next;
    showCircuit(root, track, dots);
    const url = new URL(location.href);
    url.searchParams.set("track", track.key);
    history.replaceState(history.state, "", url);
    choices();
    return;
  }
  switch (id) {
    case "formula":
    case "gt":
      options.formula = id === "formula";
      break;
    case "trial":
    case "race":
      options.trial = id === "trial";
      break;
    case "launch":
    case "watch":
      if (options.sound) engine.start();
      test("venue-" + track.key).click();
      send(
        (id === "watch" ? "demo-" : "") +
          (options.trial ? "trial-" : "start-") +
          (options.formula ? "formula" : "gt"),
      );
      break;
    case "camera":
      options.camera = options.camera === "chase" ? "nose" : "chase";
      break;
    case "audio":
      options.sound = !options.sound;
      if (options.sound) engine.start();
      break;
    case "line":
      options.line = { full: "corners", corners: "off", off: "full" }[options.line];
      break;
    case "recover":
      send("recover");
      if (state.paused) send("pause");
      break;
    case "reverse":
      if (!state.auto && Math.abs(state.cars[0].speed) < 1.5) send("reverse");
      break;
    case "auto":
      release();
      send("auto");
      break;
    default:
      send(id);
  }
  choices();
}
root.addEventListener("click", (event) => {
  const id = event.target.closest("[data-action]")?.dataset.action;
  if (id) act(id);
});
function analog() {
  const keys = new Set(held.values());
  if (keys.has("brake")) keys.delete("gas");
  const field = test("analog");
  field.value = [
    Number(keys.has("right")) - Number(keys.has("left")),
    Number(keys.has("gas")) - Number(keys.has("brake")),
  ].join(",");
  field.dispatchEvent(new Event("input", { bubbles: true }));
  for (const element of root.querySelectorAll("[data-key]"))
    element.classList.toggle("on", keys.has(element.dataset.key));
}
function release() {
  options.behind = false;
  if (held.size) {
    held.clear();
    analog();
  }
}
root.addEventListener("pointerdown", (e) => {
  if (!e.target.dataset.key) return;
  e.preventDefault();
  e.target.setPointerCapture(e.pointerId);
  held.set(e.pointerId, e.target.dataset.key);
  analog();
});
// pointer capture keeps the original target even after a thumb slides
// from gas to brake. read the button under each finger until it lifts.
root.addEventListener("pointermove", (e) => {
  if (!held.has(e.pointerId)) return;
  const key = document.elementFromPoint(e.clientX, e.clientY)?.dataset.key;
  if (key === held.get(e.pointerId)) return;
  held.set(e.pointerId, key);
  analog();
});
root.addEventListener("lostpointercapture", (e) => {
  if (held.delete(e.pointerId)) analog();
});
window.addEventListener(
  "keydown",
  (e) => {
    if (!state || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
    syncState();
    const playing = ["grid", "racing"].includes(state.phase);
    if (state.phase === "menu" && ["ArrowLeft", "ArrowRight"].includes(e.code)) {
      e.preventDefault();
      const index =
        (circuits.indexOf(track) + (e.code === "ArrowRight" ? 1 : -1) + circuits.length) % circuits.length;
      act("venue-" + circuits[index].key);
      if (e.target.closest?.(".venues")) $('.venues [aria-pressed="true"]').focus();
      return;
    }
    if (e.code === "Enter" && e.target.tagName !== "BUTTON" && (!playing || state.paused)) {
      act(state.paused ? "pause" : state.phase === "menu" ? "launch" : "restart");
    } else if (playing) {
      if (
        state.auto &&
        !state.paused &&
        ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(
          e.code,
        )
      )
        act("auto");
      if (e.code === "KeyQ") options.behind = true;
      const id = { Escape: "pause", KeyR: "restart", KeyC: "camera", KeyG: "line", KeyV: "reverse" }[e.code];
      if (id) {
        e.preventDefault();
        act(id);
      }
    } else if (e.code === "KeyR" && state.phase === "finished") act("restart");
  },
  true,
);
window.addEventListener("keyup", (e) => {
  if (e.code === "KeyQ") options.behind = false;
});
window.addEventListener("blur", release);
document.addEventListener("visibilitychange", () => {
  if (document.hidden && state && !state.paused && ["grid", "racing"].includes(state.phase)) act("pause");
});
const dots = ["#ff542a", "#40d5fd", "#ffdc4a", "#bf8aff"].map((color) => {
  const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  dot.setAttribute("fill", color);
  dot.setAttribute("stroke", "white");
  return dot;
});
showCircuit(root, track, dots);
function status(s) {
  if (s.phase !== "menu" && s.circuit && s.circuit !== track.key) {
    track = circuit(s.circuit);
    showCircuit(root, track, dots);
  }
  const phase = s.paused ? "paused" : s.phase;
  if (phase !== previousPhase) {
    // a pedal held on the grid must carry through the green light.
    if (phase !== "racing" || previousPhase !== "grid") release();
    $("#loading").hidden = true;
    $("#garage").hidden = phase !== "menu";
    $("#hud").hidden = !["grid", "racing"].includes(phase);
    $("#pause").hidden = phase !== "paused";
    $("#finish").hidden = phase !== "finished";
    if (phase === "finished") results(s);
    previousPhase = phase;
    choices();
  }
  if ($("#hud").hidden) return;
  const c = s.cars[0];
  set("#turn", trackLocation(track, c.s));
  $("#takeover").hidden = !s.auto;
  $(".touch").hidden = s.auto;
  set("#place", s.trial ? "Solo" : "P" + s.place + " / 4");
  set("#lap", "Lap " + s.lap + " / 2");
  set("#clock", time(s.time));
  const k = s.sectors.length;
  set(
    "#split",
    k === 0
      ? s.formula
        ? "Formula"
        : "Vector GT"
      : k === 3
        ? "Lap 1   " + time(s.last)
        : "S" + (((k - 1) % 3) + 1) + "   " + s.sectors[k - 1].toFixed(3),
  );
  // read the same speed envelope as the road panels. this display has no input path.
  const point = s.guide.find(([station]) => station >= c.s + Math.max(4, c.speed * 0.18));
  const showTarget =
    options.line !== "off" &&
    point &&
    s.phase === "racing" &&
    c.gear !== 0 &&
    !options.behind &&
    Math.cos(c.h - track.at(c.s).h) > 0.3 &&
    (options.line === "full" || point[3] > 0.04 || Math.abs(track.at(point[0]).bend) > 0.003);
  $("#target").hidden = !showTarget;
  if (showTarget) {
    set("#target", "Target  " + Math.round(point[2] * 3.6) + " km/h");
    $("#target").classList.toggle("over", c.speed > point[2] + 1);
  }
  set("#speed", Math.round(Math.hypot(c.speed, c.lateral) * 3.6));
  set("#gear", c.gear === 0 ? "R" : c.gear);
  $("#direction").hidden = s.auto || s.phase !== "racing" || Math.abs(c.speed) >= 1.5;
  set("#direction", c.gear === 0 ? "V  ·  Drive" : "V  ·  Reverse");
  $(".revs i").style.transform = "scaleX(" + c.rpm / (s.formula ? 13000 : 8200) + ")";
  $(".pedals i").style.transform = "scaleX(" + c.brake + ")";
  $(".pedals i+i").style.transform = "scaleX(" + c.throttle + ")";
  set("#lights", s.countdown || (s.time < 0.85 ? "Go" : ""));
  dots.forEach((dot, i) => {
    const car = s.cars[i];
    dot.style.display = car ? "" : "none";
    if (!car) return;
    const p = track.at(car.s);
    dot.setAttribute("cx", p.x);
    dot.setAttribute("cy", p.z);
  });
}

// exact can publish a restart between animation frames. accept the next key immediately.
let raw;
function syncState() {
  const incoming = test("race-state")?.textContent;
  if (incoming && incoming !== raw) {
    previous = state;
    state = JSON.parse(incoming);
    raw = incoming;
    status(state);
  }
}

async function boot() {
  const view = createView($("#asphalt"));
  await view.models;
  ready = true;
  let last = 0,
    started = performance.now(),
    lastDraw = 0;
  function tick(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    syncState();
    if (state) {
      const resting = state.paused || state.phase === "finished";
      if (!resting || now - lastDraw > 120 || state !== previous) {
        view.draw(state, options, dt, now, track);
        engine.update(state, options.sound);
        lastDraw = now;
        previous = state;
      }
    } else if (now - started > 12000) {
      set("#loading", "Waiting for the simulation. Reload to retry.");
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}
boot().catch((error) => {
  set("#loading", "Unable to start the circuit. Check WebGL 2 and reload.");
  console.error(error);
});
