import { vehicle, vehicleId, selectedCar } from "./models.js";
import { carChoices, carPicker } from "./garage.js";
import { createView } from "./drive.js";
import { circuits, circuit } from "./track.js";
import { selector, showCircuit, location as trackLocation } from "./venues.js";
import { powerUnit } from "./sound.js";
import { recorder, playback } from "./recording.js";
import { raceBook, bestRun, recordKey, savedTime } from "./runs.js";
import { driverBook, profile } from "./sync.js";
import { accountPanel } from "./account.js";
import { multiplayer, colors } from "./multiplayer.js";
import { physics } from "./session.js";
import { physics as handling } from "./grid.js";
import { aids, aidIndex, readFrame } from "./chassis.js";
import { driverSetup } from "./setup.js";
import { livePanel } from "./live.js";
import { telemetryScreen } from "./telemetry.js";
import { debrief } from "./debrief.js";
import { leaderboard } from "./leaderboard.js";
import { places } from "./standings.js";
import { soloGame } from "./solo.js";
import { raceHistory } from "./history.js";
import { time, gap, lapTable } from "./timing.js";
import { driverControls, nextCamera } from "./controls.js";
import { wheel } from "./touch.js";

const root = document.createElement("div");
root.id = "racing";
const glyphs = {
  controls:
    '<path d="M7 5h10c2.8 0 4.2 3.4 5 10.2.5 4-2 5.4-4.3 3.2L15.2 16H8.8l-2.5 2.4C4 20.6 1.5 19.2 2 15.2 2.8 8.4 4.2 5 7 5Z"/><path d="M5 11h6m-3-3v6m7-2h2m0-3h2"/>',
  camera: '<rect x="2" y="5" width="14" height="14" rx="2"/><path d="m16 10 6-4v12l-6-4z"/>',
  pause: '<path d="M8 5v14m8-14v14" stroke-width="4"/>',
  sound: '<path d="M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8M19 5q7 7 0 14"/>',
  mute: '<path d="M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6"/>',
  arrow: '<path d="M2 12h19m-7-7 7 7-7 7"/>',
  watch: '<path d="M6 3l14 9-14 9z"/>',
  history: '<path d="M3 5v6h6M3 11a9 9 0 1 1 2.5 7.5M12 6v6l4 2.5"/>',
  ghost: '<path d="M4 21V10a8 8 0 1 1 16 0v11l-4-2.5-4 2.5-4-2.5zM9 9v4m6-4v4"/>',
  close: '<path d="m5 5 14 14M5 19 19 5"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>',
  traces: '<path d="M3 4v16h18"/><path d="m6 15 4-7 4 4 6-8"/>',
  board: '<path d="M7 3h10v7a5 5 0 0 1-10 0zM7 5H3v2a4 4 0 0 0 4 4m10-6h4v2a4 4 0 0 1-4 4m-5 4v4m-5 2h10"/>',
  back: '<path d="M22 12H3m7-7-7 7 7 7"/>',
  driver: '<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 6 0 0 1 16 0v2"/>',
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
  <section id="garage" aria-label="Garage. Drag the car or press A and D to rotate it." hidden>
    <header><div class="wordmark"><i></i>EXACT <b>RACING</b></div>
      <nav class="venues" aria-label="Circuit">${selector}</nav>
      <div class="garage-tools">
        <button data-action="controls" aria-label="Controls (K)" title="Controls (K)">${icon("controls")}<span>Controls</span></button>
        <button data-action="account">${icon("driver")}<span>Sign in</span></button>
        <button data-action="history" aria-label="Race history">${icon("history")} <span><span>Race </span>history</span><b></b></button>
        <button class="audio round" data-action="audio" aria-label="Toggle sound"></button>
      </div></header>
    <div class="setup">
      <div class="eyebrow"></div>
      <h1 aria-live="polite"></h1>
      <div class="settings">
        ${carChoices}
        <div class="switch sessions" role="group" aria-label="Session"><button data-action="race">Race</button><button data-action="trial">Time trial</button><button data-action="online">Multiplayer</button></div>
        <div class="details"></div>
        ${action("launch", "Start race")}
        <div class="secondary">
          <button data-action="watch" class="watch">${icon("watch")}Watch a run</button>
          <button data-action="ghost">${icon("ghost")}Ghost <b></b></button>
        </div>
        <div class="secondary tweaks">
          <button data-action="aids">Aids <b></b></button>
          <button data-action="gears">Gears <b></b></button>
        </div>
      </div>
    </div>
    <footer><div class="keys">${controls}</div><div id="record"></div>
      <div class="insights"><button data-action="leaderboard" title="Leaderboard (L)">${icon("board")}Leaderboard</button><button data-action="telemetry" title="Telemetry (T)">${icon("traces")}Telemetry</button></div></footer>
    <div class="inset"></div>
  </section>
  <section id="hud" hidden>
    <div id="position"><div id="place"></div><div id="lap"></div></div>
    <div id="order" aria-label="Running order"></div>
    <div id="gap" hidden><span>Ghost</span><strong></strong><small></small></div>
    <div class="timing">
      <strong id="clock"></strong><small id="split"></small>
      <strong id="lights"></strong>
    </div>
    <div class="buttons"><button class="round" data-action="camera" aria-label="Switch camera">${icon("camera")}</button><button class="round" data-action="pause" aria-label="Pause">${icon("pause")}</button></div>
    <div id="minimap"></div>
    <div id="dash"><small id="target" hidden></small><div class="revs"><i></i></div><div class="numbers"><b id="speed">0</b><small>km/h</small><b id="gear">1</b></div>
    <div class="pedals"><i></i><i></i></div><div class="lamps" aria-hidden="true"><i>ABS</i><i>TC</i><i>ESC</i></div></div>
    <canvas id="live" role="img" aria-label="Live tyre temperature, slip, brakes and cornering force" hidden></canvas>
    <div class="paddles" hidden><button data-shift="-1" aria-label="Gear down">−</button><button data-shift="1" aria-label="Gear up">+</button></div>
    <button id="direction" data-action="reverse" hidden></button>
    <button id="takeover" data-action="auto" hidden>Take control</button>
    <div class="touch"><button data-key="left" aria-label="Steer left">‹</button><button data-key="right" aria-label="Steer right">›</button>${wheel}<button data-key="brake">Brake</button><button data-key="gas">Gas</button></div>
  </section>
  <div id="connection" role="status" hidden></div>
  <div id="control-message" role="status" hidden></div>
  <section id="pause" class="overlay" hidden>
    <div class="sheet"><div class="eyebrow"></div>
      <h2>Paused</h2>
      <div class="tuning"><button data-action="camera">Camera <b></b></button><button data-action="line">Racing line <b></b></button>
      <button data-action="audio">Sound <b></b></button>
      <button data-action="ghost">Ghost <b></b></button>
      <button data-action="aids">Aids <b></b></button><button data-action="gears">Gears <b></b></button>
      <button data-action="live">Live tyres <b></b></button>
      <button data-action="recover">Recover car</button><button data-action="controls">Controls ${icon("controls")}</button></div>
      <div class="ghost-info"></div>
      <div class="keys">${controls}<span><kbd>H</kbd> Ghost</span><span><kbd>T</kbd> Live tyres</span><span class="shift-keys"><kbd>E F</kbd> Gear up, down</span></div>
      ${action("pause", "Resume")}
      <div class="other"><button data-action="restart">Restart</button><button data-action="menu">Exit to garage</button></div>
    </div>
  </section>
  <section id="finish" class="overlay" hidden>
    <div class="sheet"><div class="result"><div class="eyebrow"></div>
      <h2></h2><strong class="final-time"></strong>
      <span class="margin" hidden></span>
      <div id="classification" class="roster"></div>
      <div class="lap-table"></div>
      <div class="places" hidden><span></span><div></div></div>
      <p></p>
      <div class="save-state" role="status"></div>
      ${action("restart", "Race again")}
      <div class="other"><button data-action="leaderboard">${icon("board")}Leaderboard</button>
        <button data-action="history">${icon("history")}Race history</button>
        <button data-action="menu">Exit to garage</button></div></div>
      <div class="debrief" role="group" aria-label="Lap analysis"></div>
    </div>
  </section>
`;
document.body.append(root);
const $ = (s) => root.querySelector(s);
const test = (id) => document.querySelector('[data-testid="' + id + '"]');
const guest = raceBook(circuits);
const signedIn = profile();
let book, account, identity, log, scope, board, study, online, solo, picker;
const options = {
  model: selectedCar(new URL(location.href).searchParams.get("car")),
  get formula() { return this.model === "formula"; },
  trial: false,
  physics: handling,
  setup: driverSetup(),
  camera: "chase",
  line: "full",
  behind: false,
  sound: true,
  ghost: true,
  previewAngle: 0,
};
try {
  options.ghost = localStorage.getItem("exact-racing:ghost") !== "off";
} catch {}
const engine = powerUnit();
const live = livePanel($("#live"));
const inputs = driverControls(root, icon, act);
let attempt, pinned, ghostCar, finishedRun;
let state,
  ready = false,
  previous,
  previousPhase;
export function telemetry() {
  return state && structuredClone(state);
}
const set = (selector, value) => {
  const node = $(selector);
  if (node.textContent !== String(value)) node.textContent = value;
};
function record() {
  const saved = book.number ? 0 : savedTime(track.key, options);
  const best = bestRun(book.runs, { ...options, circuit: track.key, length: track.length }, false);
  return best && (!saved || best.time < saved) ? best.time : saved;
}
function selectTrack(next) {
  if (track === next) return;
  track = next;
  showCircuit(root, track, dots);
  const url = new URL(location.href);
  url.searchParams.set("track", track.key);
  history.replaceState(history.state, "", url);
}
function setGhost(enabled) {
  options.ghost = enabled;
  try {
    localStorage.setItem("exact-racing:ghost", enabled ? "on" : "off");
  } catch {}
}
function challenge(drive) {
  pinned = drive;
  setGhost(true);
  options.model = vehicleId(drive.run);
  options.trial = drive.run.trial;
  selectTrack(circuit(drive.run.circuit));
  act("launch");
}
function startAttempt(s) {
  const session = { capture: recorder(), drive: pinned };
  attempt = session;
  if (s.auto || pinned) return;
  const best = bestRun(book.runs, { ...s, length: track.length });
  if (!best) return;
  // keep a single reference throughout both laps, including after a pause.
  session.loading = true;
  book
    .read(best)
    .then((frames) => {
      if (attempt !== session) return;
      session.drive = playback(best, frames);
    })
    .catch(() => {
      session.unavailable = true;
    })
    .finally(() => {
      session.loading = false;
      if (attempt === session) updateGhost(state);
    });
}
function updateGhost(s) {
  const drive = attempt?.drive;
  const marker = $("#ghost-dot");
  const enabled = options.ghost && !s.auto && !s.online;
  const grid = s.phase === "grid";
  const active = enabled && (grid || (s.phase === "racing" && drive));
  const comparison = active && drive ? drive.compare(s.time, s.cars[0].s) : null;
  ghostCar = comparison?.ghost;
  marker.style.display = ghostCar ? "" : "none";
  if (ghostCar) {
    const p = track.at(ghostCar.s);
    marker.setAttribute("transform", "translate(" + p.x + " " + p.z + ") rotate(45)");
  }
  $("#gap").hidden = !active;
  if (s.paused) {
    set(
      ".ghost-info",
      s.online
        ? "The race continues while this menu is open. Your car is braking."
        : s.auto
          ? "Ghost unavailable during a demo."
          : attempt.unavailable
            ? "The saved recording could not be loaded."
            : !drive
              ? "Finish without recovery to record a ghost."
              : (pinned ? "Selected ghost   " : "Best ghost   ") + time(drive.run.time),
    );
  }
  if (!active) return;
  if (grid) {
    $("#gap").dataset.gap = "";
    set(
      "#gap strong",
      drive
        ? time(drive.run.time)
        : attempt.loading
          ? "Loading…"
          : attempt.unavailable
            ? "Unavailable"
            : "Finish to record",
    );
    set("#gap small", "");
    return;
  }
  const delta = gap(comparison.seconds);
  $("#gap").dataset.gap = delta.label;
  set("#gap strong", delta.value);
  set("#gap small", delta.label);
}
function choices() {
  picker?.refresh();
  for (const [id, active] of Object.entries({
    formula: options.formula,
    gt: !options.formula,
    race: !options.trial,
    trial: options.trial,
  })) {
    $('[data-action="' + id + '"]').setAttribute("aria-pressed", active);
  }
  const mode = options.trial ? "Solo" : "4 drivers";
  set(".details", mode + "   /   2 laps");
  set(".primary span", options.trial ? "Start time trial" : "Start race");
  const best = record();
  set("#record", best ? "Personal best   " + time(best) : "");
  set('#garage [data-action="history"] b', book.runs.length || "");
  for (const node of root.querySelectorAll('[data-action="ghost"]')) {
    node.setAttribute("aria-pressed", options.ghost);
    node.querySelector("b").textContent = options.ghost ? "On" : "Off";
    node.title = pinned
      ? "H · Show the selected run"
      : "H · Show your fastest recorded run for this car, circuit and session";
  }
  const { aids: level, manual, gears } = options.setup;
  const shared = !!state?.online;
  for (const [id, value] of [
    ["aids", aids[aidIndex(level)]],
    ["gears", { label: manual ? "Manual" : "Automatic", hint: "E shifts up and F shifts down. On a gamepad, use the shoulder buttons" }],
  ]) {
    for (const node of root.querySelectorAll('[data-action="' + id + '"]')) {
      node.querySelector("b").textContent = value.label;
      node.title = value.hint;
      // every car on a shared grid has the same aids and an automatic gearbox.
      node.hidden = shared;
    }
  }
  for (const id of ["ghost", "recover"]) $('#pause [data-action="' + id + '"]').hidden = shared;
  $(".shift-keys").hidden = shared || !gears;
  $(".paddles").hidden = shared || !gears;
  $("#live").hidden = !options.setup.live;
  $(".audio").innerHTML = icon(options.sound ? "sound" : "mute");
  $(".audio").setAttribute("aria-pressed", options.sound);
  $("#hud").dataset.camera = options.camera;
  if (!state) return;
  for (const [id, value] of Object.entries({
    camera: options.camera,
    line: options.line,
    audio: options.sound ? "on" : "off",
    live: options.setup.live ? "on" : "off",
  })) {
    set('#pause [data-action="' + id + '"] b', value);
  }
}
function results(s) {
  // reconnecting during the results must not replace a replay with a
  // partial recording or count a second finish for the same grid slot.
  const stored = s.online && book.runs.find((run) => run.id === online.resultId);
  const best = s.online
    ? bestRun(
        book.runs.filter((run) => run !== stored),
        { ...s, length: track.length },
        false,
      )?.time
    : record();
  const improved = !s.assisted && !s.retired && (!best || s.time < best);
  if (improved && !s.online && !book.number)
    try {
      localStorage.setItem(recordKey(track.key, options), String(s.time));
    } catch {}
  const type = vehicle(vehicleId(s)).label;
  set("#finish .eyebrow", type + " / " + track.name);
  finishedRun = undefined;
  $("#finish .places").hidden = true;
  $("#finish .primary").disabled = false;
  $("#finish").scrollTop = 0;
  // every finish gets an analysis. without a recording of your own it is the
  // reference driver's lap in the same car.
  const analyse = (message) => study.show({ run: finishedRun?.recorded ? finishedRun : undefined, key: track.key, model: vehicleId(s), message });
  if (s.retired) {
    set("#finish h2", "Did not finish");
    set("#finish .final-time", "");
    $("#finish .margin").hidden = true;
    $("#finish .lap-table").replaceChildren();
    set("#finish p", "The race has ended.");
    set(".save-state", "Only completed races are saved.");
    online.drawResults();
    analyse("You did not finish, so there is no lap of yours to study. This is the reference driver's lap.");
    return;
  }
  set("#finish h2", s.trial ? "Trial complete" : s.place === 1 ? "Victory" : "Finished P" + s.place);
  set("#finish .final-time", time(s.time));
  $("#finish .lap-table").innerHTML = lapTable(s.sectors);
  const comparison = options.ghost && attempt?.drive && !s.auto;
  $("#finish .margin").hidden = !comparison;
  if (comparison) {
    const { label, value } = gap(s.time - attempt.drive.run.time, 3);
    $("#finish .margin").dataset.gap = label;
    set("#finish .margin", "Ghost   " + value + "   " + label);
  }
  set(
    "#finish p",
    s.assisted
      ? s.auto
        ? "Demo complete"
        : "Demo or Recover car used. No record, and no place on the leaderboard."
      : improved
        ? "New personal best"
        : "Personal best   " + time(best),
  );
  set("#finish .primary span", s.auto ? "Watch again" : s.trial ? "Retry time trial" : "Race again");
  if (s.online) online.drawResults();
  if (s.auto) {
    set(".save-state", "Demo runs aren't saved.");
  } else if (stored) {
    finishedRun = stored;
    set(
      ".save-state",
      book.backed?.(stored)
        ? "Saved to your account"
        : stored.recorded
          ? "Result and replay saved"
          : "Result saved without replay",
    );
  } else {
    const result = attempt.capture.finish(s, track);
    if (s.online) result.run.id = online.resultId;
    finishedRun = result.run;
    set(".save-state", "Saving…");
    book.save(result).then((saved) => {
      if (finishedRun !== result.run) return;
      set(
        ".save-state",
        !saved
          ? "Storage unavailable. This result is only in this tab."
          : result.run.recorded
            ? "Result and replay saved"
            : "Result saved without replay",
      );
    });
  }
  if (finishedRun) ranks(finishedRun);
  analyse(
    finishedRun?.recorded
      ? ""
      : s.auto
        ? "A demo is not recorded, so this is the reference driver's lap. Drive the race yourself to see your own."
        : "This run was not recorded from the start, so this is the reference driver's lap.",
  );
}
// where this run stands among your runs in the same car.
function ranks(run) {
  const list = places(book.runs, run, track);
  $("#finish .places").hidden = !list.length;
  if (!list.length) return;
  set("#finish .places span", "Leaderboard for " + vehicle(vehicleId(run)).label);
  $("#finish .places div").innerHTML = list
    .map(
      ({ id, label, title, place, of, gap }) =>
        `<button data-action="leaderboard" data-section="${id}" ${place === 1 ? "class='fast'" : ""} aria-label="${title}: place ${place} of ${of}. Open the leaderboard"><small>${label}</small><b>P${place}</b><i>${gap ? "+" + gap.toFixed(gap < 100 ? 2 : 1) : "Fastest"}</i></button>`,
    )
    .join("");
}
function send(id) {
  if (solo) {
    solo.action(id);
    document.activeElement?.blur();
    return;
  }
  test(id).click();
  test("world").focus({ preventScroll: true });
}
function act(id, { section } = {}) {
  if (!ready || !state) return;
  if (id === "controls") {
    if (!inputs.open && !state.paused && ["grid", "racing"].includes(state.phase)) act("pause");
    inputs.toggle();
    return;
  }
  if (id === "auto" && !state.auto) return;
  if (online.playing) {
    if (id === "menu") return online.leave();
    if (id === "restart") return online.ready();
    if (id === "pause") {
      release();
      online.pause();
      return;
    }
    if (id === "reverse" && Math.abs(state.cars[0].speed) < 1.5) online.reverse();
    if (!["camera", "audio", "line", "live", ...(state.phase === "finished" ? ["telemetry", "leaderboard"] : [])].includes(id)) return;
  }
  if (state.phase === "menu" && picker.act(id)) return;
  if (picker.loading && ["launch", "watch", "online"].includes(id)) return;
  if (id.startsWith("venue-") && state.phase === "menu") {
    selectTrack(circuit(id.slice(6)));
    choices();
    return;
  }
  switch (id) {
    case "online":
      online.open(track, options.model);
      return;
    case "account":
      account.open();
      return;
    case "history":
      picker.cancel();
      log.open(state.phase === "finished" ? finishedRun : undefined);
      return;
    case "telemetry":
      picker.cancel();
      if (state.phase === "finished") {
        if (study.subject) scope.open(study.subject).catch(() => set(".save-state", "The recording could not be opened."));
      } else if (state.phase === "menu") {
        // your latest run with this car here, or the lap to learn from.
        const run = book.runs.find((run) => run.recorded && run.circuit === track.key && run.length === track.length && vehicleId(run) === options.model);
        const lesson = { reference: true, circuit: track.key, model: options.model };
        scope.open(run ?? lesson).catch(() => scope.open(lesson));
      }
      return;
    case "leaderboard":
      picker.cancel();
      if (state.phase === "finished") board.open({ circuit: track.key, section, car: finishedRun ? vehicleId(finishedRun) : "", chosen: vehicleId(state), run: finishedRun });
      else if (state.phase === "menu") board.open({ circuit: track.key, chosen: options.model });
      return;
    case "ghost":
      setGhost(!options.ghost);
      updateGhost(state);
      break;
    case "trial":
    case "race":
      options.trial = id === "trial";
      break;
    case "launch":
    case "watch":
      if (options.sound) engine.start();
      if (solo) {
        solo.launch(track.key, options, id === "watch");
        document.activeElement?.blur();
        break;
      }
      const model = test("selected-car");
      model.value = options.model;
      model.dispatchEvent(new Event("input", { bubbles: true }));
      test("venue-" + track.key).click();
      send(
        (id === "watch" ? "demo-" : "") +
          (options.trial ? "trial-" : "start-") +
          (options.formula ? "formula" : "gt"),
      );
      break;
    case "camera":
      options.camera = nextCamera(options.camera);
      break;
    case "audio":
      options.sound = !options.sound;
      if (options.sound) engine.start();
      break;
    case "aids":
      options.setup.cycleAids();
      break;
    case "gears":
      options.setup.toggleGears();
      break;
    case "live":
      options.setup.toggleLive();
      break;
    case "shift-up":
    case "shift-down":
      options.setup.shift(id === "shift-up" ? 1 : -1);
      return;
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
  const button = event.target.closest("[data-action]");
  if (button) act(button.dataset.action, button.dataset);
});
// a second finger on the glass never makes a click, so shift on contact.
$(".paddles").addEventListener("pointerdown", (event) => {
  const step = event.target.closest("[data-shift]")?.dataset.shift;
  if (step) act(step > 0 ? "shift-up" : "shift-down");
});
// use only the empty area of the garage. a swipe that starts over a menu
// control must never turn the car, even when it finishes over the asphalt.
const garage = $("#garage");
let turning;
garage.addEventListener("pointerdown", (event) => {
  if (!event.isPrimary || event.button !== 0 || turning) return;
  if (event.target !== garage && !event.target.matches(".setup")) return;
  garage.setPointerCapture(event.pointerId);
  turning = { id: event.pointerId, x: event.clientX, angle: options.previewAngle };
});
garage.addEventListener("pointermove", (event) => {
  if (turning?.id !== event.pointerId || garage.hidden) return;
  const travel = Math.min(760, garage.clientWidth * 0.8);
  options.previewAngle = turning.angle + ((turning.x - event.clientX) / travel) * 2 * Math.PI;
});
garage.addEventListener("lostpointercapture", (event) => {
  if (turning?.id === event.pointerId) turning = undefined;
});
function analog(held) {
  const field = test("analog");
  const value = options.setup.packet(held);
  if (!field || field.value === value) return;
  field.value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
}
function release() {
  online?.release();
  solo?.input.release();
  inputs.release();
  options.behind = false;
  if (!online?.playing && !solo && state?.phase !== "menu") analog([0, 0]);
}
window.addEventListener(
  "keydown",
  (e) => {
    if (!state || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.code === "KeyK" && (inputs.open || !root.querySelector("dialog[open]"))) {
      e.preventDefault();
      act("controls");
      return;
    }
    if (root.querySelector("dialog[open]")) return;
    syncState();
    const playing = ["grid", "racing"].includes(state.phase);
    if (playing && !state.paused && online.key(e.code, true)) {
      e.preventDefault();
      return;
    }
    if (e.code === "KeyH" && (playing || state.phase === "menu")) {
      act("ghost");
      return;
    }
    if (state.phase === "menu" && ["KeyA", "KeyD"].includes(e.code)) {
      options.previewAngle += ((e.code === "KeyA" ? 1 : -1) * Math.PI) / 8;
      return;
    }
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
      if (!online.playing && !state.paused && solo?.input.key(e.code, true)) e.preventDefault();
      if (e.code === "KeyQ") inputs.rear(true);
      const id = { Escape: "pause", KeyR: "restart", KeyC: "camera", KeyG: "line", KeyV: "reverse", KeyT: "live", KeyE: "shift-up", KeyF: "shift-down" }[e.code];
      if (id) {
        e.preventDefault();
        act(id);
      }
    } else {
      const id = { KeyR: "restart", KeyT: "telemetry", KeyL: "leaderboard" }[e.code];
      if (id && (state.phase === "finished" || id !== "restart")) act(id);
    }
  },
  true,
);
window.addEventListener("keyup", (e) => {
  online?.key(e.code, false);
  solo?.input.key(e.code, false);
  if (e.code === "KeyQ") inputs.rear(false);
});
window.addEventListener("blur", release);
document.addEventListener("visibilitychange", () => {
  if (document.hidden && state && !state.paused && ["grid", "racing"].includes(state.phase)) act("pause");
});
const dots = colors.map((color) => {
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
  if (s.phase === "menu") {
    if (options.model === "vector") options.model = selectedCar(new URL(location.href).searchParams.get("car"));
    attempt = pinned = finishedRun = undefined;
  } else if (s.online) {
    if (attempt?.capture !== online.capture) attempt = { capture: online.capture };
  } else {
    if (!attempt || (s.phase === "grid" && previous?.phase !== "grid") || (previous?.auto && !s.auto)) {
      startAttempt(s);
    }
    attempt.capture.sample(s);
  }
  updateGhost(s);
  if (phase !== previousPhase) {
    // a pedal held on the grid must carry through the green light.
    if (phase !== "racing" || previousPhase !== "grid") release();
    $("#loading").hidden = true;
    garage.hidden = phase !== "menu";
    if (garage.hidden) {
      turning = undefined;
      options.previewAngle = 0;
    }
    $("#hud").hidden = !["grid", "racing"].includes(phase);
    $("#pause").hidden = phase !== "paused";
    set("#pause h2", s.online ? "Race menu" : "Paused");
    $('#hud [data-action="pause"]').setAttribute("aria-label", s.online ? "Race menu" : "Pause");
    $("#finish").hidden = phase !== "finished";
    if (phase === "finished") results(s);
    else study.clear();
    // a rematch can start while a driver still reads the last race.
    if (phase === "grid") for (const screen of [scope, board]) screen.close();
    previousPhase = phase;
    choices();
  }
  if ($("#hud").hidden) return;
  const c = s.cars[0];
  set("#turn", trackLocation(track, c.s));
  $("#takeover").hidden = !s.auto;
  $(".touch").hidden = s.auto;
  set("#place", s.trial ? "Solo" : "P" + s.place + " / " + s.cars.length);
  set("#lap", "Lap " + s.lap + " / 2");
  set("#clock", time(s.time));
  const k = s.sectors.length;
  set(
    "#split",
    k === 0
      ? vehicle(vehicleId(s)).short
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
  set("#direction", c.gear === 0 ? "Drive" : "Reverse");
  $(".revs i").style.transform = "scaleX(" + c.rpm / vehicle(vehicleId(s)).rpm + ")";
  $(".lamps").childNodes.forEach((lamp, i) => lamp.classList.toggle("on", c[["abs", "tc", "esc"][i]] > 0.04));
  if (options.setup.live) live(c, vehicleId(s), performance.now());
  $(".pedals i").style.transform = "scaleX(" + c.brake + ")";
  $(".pedals i+i").style.transform = "scaleX(" + c.throttle + ")";
  set("#lights", s.countdown || (s.time < 0.85 ? "Go" : ""));
  dots.forEach((dot, i) => {
    const car = s.cars[i];
    dot.style.display = car && !(car.finish < 0) ? "" : "none";
    if (!car) return;
    dot.setAttribute("fill", colors[car.slot ?? i]);
    const p = track.at(car.s);
    dot.setAttribute("cx", p.x);
    dot.setAttribute("cy", p.z);
  });
}

// exact can publish a restart between animation frames. accept the next key immediately.
let raw;
function syncState() {
  if (online?.playing) return;
  const incoming = solo?.frame ?? test("race-state")?.textContent;
  if (incoming && incoming !== raw) {
    previous = state;
    state = readFrame(incoming);
    raw = incoming;
    status(state);
  }
}

// reopen storage for the current driver before showing any more local results.
function accountChanged() {
  history.replaceState(null, "", location.pathname + location.search + "#account-changed");
  location.reload();
}

let checkingProfile = false;
async function refreshProfile() {
  if (!identity || checkingProfile || document.hidden || state?.phase !== "menu" || online?.playing) return;
  checkingProfile = true;
  const latest = await profile();
  checkingProfile = false;
  if (!latest || state.phase !== "menu" || online.playing) return;
  if (latest.player?.number !== identity.player?.number || latest.guest !== identity.guest)
    return accountChanged();
  if (latest.player && latest.player.username !== identity.player.username) {
    Object.assign(identity.player, latest.player);
    account.draw();
  }
}

async function boot() {
  const view = createView($("#asphalt"), $("#garage .settings"));
  const initial = view.prepare(options.model);
  picker = carPicker(root, options, view.prepare, choices);
  identity = await signedIn;
  function changed() {
    account?.draw();
    if (!state || state.phase === "menu") choices();
    if (finishedRun && book.backed?.(finishedRun)) set(".save-state", "Saved to your account");
  }
  book = identity?.player ? driverBook(circuits, identity.player.number, changed) : guest;
  await Promise.all([initial, view.models, book.ready, guest.ready]);
  account = accountPanel(root, icon, identity, book, guest, changed);
  online = multiplayer(root, identity, icon, {
    accountChanged,
    audio() {
      if (options.sound) engine.start();
    },
    prepare: view.prepare,
    start(room) {
      release();
      selectTrack(circuit(room.circuit));
      options.model = vehicleId(room);
      options.trial = false;
      pinned = attempt = finishedRun = previousPhase = undefined;
    },
    garage() {
      release();
      raw = previousPhase = undefined;
      syncState();
    },
  });
  log = raceHistory(root, book, icon, challenge, () => {
    if (options.sound) engine.start();
  }, view.prepare, (run) => scope.open(run));
  // the lap screen comes last, because it opens over the other two.
  board = leaderboard(root, book, icon, (subject, place) => scope.open(subject, place));
  scope = telemetryScreen(root, book, icon);
  study = debrief($(".debrief"), book, icon, (subject, place) =>
    scope.open(subject, place).catch(() => set(".save-state", "The recording could not be opened.")));
  if (book.number) {
    book.sync();
    window.addEventListener("online", () => book.sync());
  }
  if (identity) {
    document.addEventListener("visibilitychange", refreshProfile);
    window.addEventListener("focus", refreshProfile);
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) refreshProfile();
    });
  }
  if (["#account", "#sign-in-expired", "#account-changed"].includes(location.hash)) {
    const message =
      location.hash === "#account-changed"
        ? identity?.player
          ? "Your driver profile changed."
          : "Your session ended. Sign in or keep racing as a guest."
        : identity?.player
          ? ""
          : "Sign-in expired. Try again.";
    history.replaceState(null, "", location.pathname + location.search);
    account.open(message);
  }
  ready = true;
  if (location.hash === "#multiplayer" || location.hash.startsWith("#join-"))
    online.open(track, options.model, location.hash.slice(6).toUpperCase());
  let fallback;
  async function startSolo() {
    try {
      solo = soloGame(await physics(), options.setup);
      document.querySelector("#exact-root")?.setAttribute("inert", "");
    } catch {
      set("#loading", "Unable to load the simulation. Check your connection and reload.");
    }
  }
  let last = 0,
    started = performance.now(),
    lastDraw = 0;
  function tick(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const held = inputs.sample(now, dt, state, options, track);
    if (online.playing) {
      const next = online.render(now, held);
      if (next && next !== state) {
        previous = state;
        state = next;
        status(state);
      }
    } else {
      if (solo && state?.phase !== "finished") solo.advance(dt, held);
      if (!solo && state && !state.paused && ["grid", "racing"].includes(state.phase)) analog(held);
      syncState();
      if (!raw && !fallback && document.querySelector("[data-gpu-refusal]")) fallback = startSolo();
    }
    const replay = log.frame(dt);
    if (replay) {
      view.draw(replay.state, replay.options, replay.dt, now, replay.track);
      engine.update(replay.state, options.sound);
      lastDraw = 0;
    } else if (state) {
      const resting = state.paused || state.phase === "finished";
      if (!resting || now - lastDraw > 120 || state !== previous) {
        view.draw(state, options, dt, now, track, ghostCar);
        engine.update(state, options.sound);
        lastDraw = now;
        previous = state;
      }
    } else if (!fallback && now - started > 12000) {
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
