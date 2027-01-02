import "./unseen.js";
import { wordmark } from "./brand.js";
import { vehicle, vehicleId, selectedCar } from "./models.js";
import { carChoices, carPicker, pickerKeys, dismissOnBackdrop } from "./garage.js";
import { between } from "./between.js";
import { circuits, circuit, surveyed } from "./track.js";
import { ahead } from "./files.js";
import { framing, reach, room } from "./framing.js";
import { selector, showCircuit, location as trackLocation } from "./venues.js";
import { powerUnit } from "./sound.js";
import { recorder, playback } from "./recording.js";
import { raceBook, bestRun, recordKey, sameEvent, savedTime } from "./runs.js";
import { driverBook, profile } from "./sync.js";
import { accountPanel } from "./account.js";
import { multiplayer, colors } from "./multiplayer.js";
import { physics } from "./session.js";
import { loaded, parts, road, text } from "./roads.js";
import { physics as handling } from "./grid.js";
import { aids, aidIndex, readFrame } from "./chassis.js";
import { driverSetup, exposures, maxLaps } from "./setup.js";
import { fewest, most, constructorAt, teamOf, markOf as defaultMark, placeOn } from "./lineup.js";
import { neighbours, order } from "./near.js";
import { gridCheck } from "./agree.js";
import { level, levels, nextLevel } from "./levels.js";
import { shutter } from "./shutter.js";
import { livePanel } from "./live.js";
import { telemetryScreen } from "./telemetry.js";
import { leaderboard } from "./leaderboard.js";
import { eventOf, places } from "./standings.js";
import { soloGame } from "./solo.js";
import { rescue, rescueNote } from "./rewind.js";
import { raceHistory } from "./history.js";
import { time, gap, lapTable, lapTime } from "./timing.js";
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
  chevron: '<path d="m9 5 7 7-7 7"/>',
  configure: '<path d="M2 6h4m5 0h11M2 18h11m5 0h4"/><circle cx="8.5" cy="6" r="2.5"/><circle cx="15.5" cy="18" r="2.5"/>',
  watch: '<path d="M6 3l14 9-14 9z"/>',
  history: '<path d="M3 5v6h6M3 11a9 9 0 1 1 2.5 7.5M12 6v6l4 2.5"/>',
  board: '<path d="M3 21v-8h6v8m0-5V4h6v17m0-10h6v10"/>',
  close: '<path d="m5 5 14 14M5 19 19 5"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>',
  traces: '<path d="M3 4v16h18"/><path d="m6 15 4-7 4 4 6-8"/>',
  back: '<path d="M22 12H3m7-7-7 7 7 7"/>',
  driver: '<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 6 0 0 1 16 0v2"/>',
};
function icon(name) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${glyphs[name]}</svg>`;
}
const offline = document.documentElement.hasAttribute("data-offline");
let track = circuit(new URL(location.href).searchParams.get("track") ?? "spa");
const controls =
  "<span><kbd>W A S D</kbd> Drive</span><span><kbd>Space</kbd> Brake / reverse</span><span><kbd>C</kbd> Camera</span><span><kbd>Q</kbd> Look back</span><span><kbd>Esc</kbd> Pause</span>";
// two buttons around a number. a held button goes on by itself.
const stepper = (id, label, less, more) =>
  `<div id="${id}" class="adjustment">
    <span>${label}<small></small></span>
    <div class="stepper">
      <button data-action="${less}" data-held>−</button><b aria-live="polite"></b><button data-action="${more}" data-held>+</button>
    </div>
  </div>`;
const action = (id, label) =>
  `<button data-action="${id}" class="primary"><span>${label}</span>${icon("arrow")}</button>`;
root.innerHTML = `
  <div id="still"></div>
  <canvas id="asphalt"></canvas>
  <section id="loading" role="status" hidden></section>
  <section id="garage" aria-label="Garage. Drag the car or press A and D to rotate it.">
    <header><div class="wordmark">${wordmark}</div>
      <div class="garage-tools">
        <button data-action="controls" aria-label="Controls (K)" title="Controls (K)">${icon("controls")}<span>Controls</span></button>
        <button data-action="account">${icon("driver")}<span>Sign in</span></button>
        <button data-action="history" aria-label="Race history">${icon("history")} <span><span>Race </span>history</span><b></b></button>
        <button class="audio round" data-action="audio" aria-label="Toggle sound"></button>
      </div></header>
    <div class="setup">
      <div class="eyebrow"></div>
      <h1 aria-live="polite"></h1>
      <nav class="circuit-nav" aria-label="Circuit">
        <button data-action="tracks" aria-haspopup="dialog" aria-controls="track-picker">
          <span class="current-outline"></span>Change track
        </button>
        <button data-action="previous-track" aria-label="Previous track">${icon("chevron")}</button>
        <button data-action="next-track" aria-label="Next track">${icon("chevron")}</button>
      </nav>
      <div class="settings">
        ${carChoices}
        <div class="switch sessions" role="group" aria-label="Session">
          <button data-action="race">Race</button>
          <button data-action="trial">Time trial</button>
          <button data-action="online">Multiplayer</button>
        </div>
        <button data-action="configure" aria-haspopup="dialog" aria-controls="race-setup">
          ${icon("configure")}<span><b></b><small></small></span>${icon("chevron")}
        </button>
        <div class="details" role="status"></div>
        <div class="launch-row">
          ${action("launch", "Start race")}
          <button data-action="watch" class="watch" aria-label="Watch a run" title="Watch a run">${icon("watch")}Watch</button>
        </div>
      </div>
    </div>
    <footer><div class="keys">${controls}</div><div id="record"></div>
      <button data-action="leaderboard" title="Leaderboard (L)">${icon("board")}Leaderboard</button></footer>
    <dialog id="track-picker" aria-labelledby="tracks-heading">
      <header><h2 id="tracks-heading">Choose track</h2>
        <button data-action="close-tracks" aria-label="Close track selection">${icon("close")}</button>
      </header>
      <div class="venues">${selector}</div>
    </dialog>
    <dialog id="race-setup" aria-labelledby="setup-heading">
      <header><h2 id="setup-heading"></h2>
        <button data-action="close-setup" aria-label="Close setup">${icon("close")}</button>
      </header>
      <div class="adjustments">
        <div class="session-values">
          ${stepper("laps", "Distance", "fewer-laps", "more-laps")}
          <div class="lineup">
            ${stepper("cars", "Grid size", "fewer-cars", "more-cars")}
            ${stepper("start", "Start position", "start-ahead", "start-behind")}
          </div>
        </div>
        <div class="preferences">
          <div class="preference rival-level">
            <strong>Rival difficulty</strong>
            <div class="switch levels" role="group" aria-label="Rival difficulty" aria-describedby="level-hint">
              ${levels.map(({ id, label }) => `<button data-action="rivals-${id}">${label}</button>`).join("")}
            </div>
            <small id="level-hint"></small>
          </div>
          <div class="preference">
            <strong>Driving assists</strong>
            <div class="switch assists" role="group" aria-label="Driving assists" aria-describedby="assist-hint">
              ${aids.map(({ id, label }) => `<button data-action="assist-${id}">${label}</button>`).join("")}
            </div>
            <small id="assist-hint"></small>
          </div>
        </div>
        <button data-action="ghost">
          <span>Ghost car<small>Compare with your best run</small></span>
          <b></b><i aria-hidden="true"></i>
        </button>
      </div>
      <button data-action="done" class="primary">Done</button>
    </dialog>
  </section>
  <section id="hud" hidden>
    <div id="position"><div id="place"></div><div id="lap"></div></div>
    <div id="order" aria-label="Running order"></div>
    <div id="gap" hidden><span>Ghost</span><strong></strong><small></small></div>
    <div id="near" hidden><div><b></b><span></span></div><div><b></b><span></span></div></div>
    <div class="timing">
      <strong id="clock"></strong><small id="split"><span></span><b></b></small>
      <strong id="lights"></strong>
    </div>
    <div class="buttons"><button class="round" data-action="camera" aria-label="Switch camera">${icon("camera")}</button><button class="round" data-action="pause" aria-label="Pause">${icon("pause")}</button></div>
    <div id="minimap"></div>
    <div id="dash"><small id="target" hidden></small><div class="revs"><i></i></div><div class="numbers"><b id="speed">0</b><small>km/h</small><b id="gear">1</b></div>
    <div class="pedals"><i></i><i></i></div><div class="lamps" aria-hidden="true"><i>ABS</i><i>TC</i><i>ESC</i></div></div>
    <canvas id="live" role="img" aria-label="Live tyre temperature, slip, brakes and cornering force" hidden></canvas>
    ${rescue}
    <button id="takeover" data-action="auto" hidden>Take control</button>
    <div class="touch">
      <button data-key="left" aria-label="Steer left">‹</button><button data-key="right" aria-label="Steer right">›</button>${wheel}<button data-key="brake" aria-label="Brake, hold to reverse">Brake</button><button data-key="gas">Gas</button>
      <div class="axis steer-axis" aria-hidden="true"><b>Steer</b><i></i></div>
      <div class="axis pedal-axis" aria-hidden="true"><i></i><span><b>Gas</b><b>Brake</b></span></div>
    </div>
  </section>
  <div id="connection" role="status" hidden></div>
  <div id="control-message" role="status" hidden></div>
  <section id="pause" class="overlay" hidden>
    <div class="sheet"><div class="eyebrow"></div>
      <h2>Paused</h2>
      <div class="tuning"><button data-action="camera">Camera <b></b></button><button data-action="line">Racing line <b></b></button>
      <button data-action="audio">Sound <b></b></button>
      <button data-action="blur">Motion blur <b></b></button>
      <button data-action="ghost">Ghost <b></b></button>
      <button data-action="aids">Aids <b></b></button>
      <button data-action="live">Live tyres <b></b></button>
      <button data-action="rewinds" title="After a crash, R takes the race back to a good place">Rewind <b></b></button>
      <button data-action="recover">Recover car</button><button data-action="controls">Controls ${icon("controls")}</button></div>
      <div class="ghost-info"></div>
      <div class="keys">${controls}<span class="rewind-key"><kbd>R</kbd> Rewind</span><span class="restart-key"><kbd></kbd> Restart</span><span><kbd>H</kbd> Ghost</span><span><kbd>T</kbd> Live tyres</span></div>
      ${action("pause", "Resume")}
      <div class="other"><button data-action="restart">Restart</button><button data-action="menu">Exit to garage</button></div>
    </div>
  </section>
  <section id="finish" class="overlay" hidden>
    <div class="sheet"><div class="eyebrow"></div>
      <h2></h2><strong class="final-time"></strong>
      <span class="against" hidden></span>
      <span class="margin" hidden></span>
      <div id="classification" class="roster"></div>
      <div class="lap-table"></div>
      <div class="field" hidden></div>
      <div class="places" hidden><span>Your place with this car</span><div></div></div>
      <p></p>
      <div class="save-state" role="status"></div>
      ${action("restart", "Race again")}
      <button data-action="next-rivals" class="next-rivals" hidden></button>
      <div class="other"><button data-action="leaderboard">${icon("board")}Leaderboard</button>
        <button data-action="history">${icon("history")}Race history</button>
        <button data-action="telemetry">${icon("traces")}Telemetry</button>
        <button data-action="menu">Exit to garage</button></div>
    </div>
  </section>
  <section id="frost" class="overlay" aria-hidden="true"><i></i><div><i></i><b></b><svg viewBox="0 0 16 16">${'<path d="m2 8 4 4 8-8"/>'.repeat(7)}</svg></div></section>
`;
document.body.append(root);
const $ = (s) => root.querySelector(s);
const test = (id) => document.querySelector('[data-testid="' + id + '"]');
// what every picture needs from the page. a search for each of them, sixty times in a second, takes its time.
const kept = new Map();
function keep(name, find = $) {
  let node = kept.get(name);
  if (!node?.isConnected) kept.set(name, (node = find(name)));
  return node;
}
const guest = raceBook(circuits);
const signedIn = profile();
let book = guest;
let account, identity, log, scope, board, online, solo, counter;
const options = {
  model: selectedCar(new URL(location.href).searchParams.get("car")),
  get formula() { return this.model === "formula"; },
  trial: false,
  physics: handling,
  setup: driverSetup(),
  // a ghost brings its own distance, grid size and starting place.
  get laps() { return pinned ? pinned.run.laps ?? 2 : this.setup.laps; },
  get grid() {
    if (pinned) {
      const { drivers = 4, start = drivers } = pinned.run;
      return { cars: drivers, place: start };
    }
    const { drivers, start } = this.setup;
    return { cars: drivers, place: placeOn(drivers, start) };
  },
  get start() { return this.trial ? undefined : this.grid.place; },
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
const note = rescueNote(root);
let attempt, pinned, ghostCar, finishedRun;
// the garage needs nothing from the simulation, so it opens before that has started.
let state = { phase: "menu", time: 0, cars: [], guide: [], sectors: [] },
  ready = false,
  previous,
  previousPhase;
export function telemetry() {
  return structuredClone(state);
}

// three.js and the circuits follow the page. the renderer works for the last car and circuit that it was asked for.
let view, asked, prepared, prepareSeq = 0;
const renderer = import("./drive.js").then(({ createView }) => (view = createView($("#asphalt"), $("#garage"))));
async function prepare(id, key = track.key) {
  const seq = ++prepareSeq;
  const name = (asked = key + "/" + id);
  if (prepared !== name) prepared = undefined;
  try {
    await Promise.all([renderer.then((view) => view.prepare(id, key)), surveyed(key)]);
    if (seq === prepareSeq) prepared = name;
    misses = 0;
  } catch (error) {
    // the loop asks again after a while.
    setTimeout(() => { if (seq === prepareSeq && asked === name) asked = undefined; }, 3000);
    if (seq === prepareSeq && ++misses === 2) renew();
    throw error;
  }
}
// after a release the files of the server do not fit to a page that is still open, and it could never build another circuit.
// so when two tries in a row have failed and the server answers, an old page loads itself again in the garage.
let misses = 0;
async function renew() {
  if (offline || performance.now() < 60000) return;
  const { ok } = await fetch(location.href, { method: "HEAD", cache: "no-store" }).catch(() => ({}));
  if (ok && state.phase === "menu" && !root.querySelector("dialog[open]")) location.reload();
}
const picker = carPicker(root, options, prepare, choices);
// a race, the account and the history need more than the page. a click on them counts as soon as that is there.
const booted = () => ready;
const able = () =>
  ready && (solo || state.circuit === track.key) && !picker.loading && prepared === track.key + "/" + options.model;
const needs = { launch: able, watch: able, online: booted, account: booted, history: booted, leaderboard: booted };
// for the checks: resolves when all that this car can show on this circuit is prepared, also its seat.
export async function settled() {
  while (!able()) await new Promise(requestAnimationFrame);
  await view.settled();
}
let wish,
  failed = "";

// a page that writes the same again has to be laid out again.
const set = (selector, value) => {
  const node = keep(selector);
  if (node.textContent !== String(value)) node.textContent = value;
};
const hide = (selector, value) => {
  const node = keep(selector);
  if (node.hidden !== value) node.hidden = value;
};
function record() {
  const saved = book.number ? 0 : savedTime(track.key, options);
  const best = bestRun(book.runs, { ...options, circuit: track.key, length: track.length }, false);
  return best && (!saved || best.time < saved) ? best.time : saved;
}
// the best time on each circuit with this car, from any place of the grid.
function circuitTimes() {
  for (const { key, length, name } of circuits) {
    const event = { ...options, circuit: key, start: undefined },
      runs = book.runs.filter((run) => !run.assisted && run.length === length && sameEvent(run, event));
    const best = Math.min(...runs.map((run) => run.time));
    const text = runs.length ? time(best) : "",
      button = '[data-action="venue-' + key + '"]';
    set(button + " small", text);
    keep(button).setAttribute("aria-label", name + (text && ", your best time " + text));
  }
}
function selectTrack(next) {
  if (track === next) return;
  track = next;
  ahead(track.key);
  failed = "";
  showCircuit(root, track, dots);
  show(false);
  const url = new URL(location.href);
  url.searchParams.set("track", track.key);
  if (!offline) history.replaceState(history.state, "", url);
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
function startAttempt(s, capture = recorder()) {
  const session = { capture, drive: pinned };
  attempt = session;
  if (s.auto) return;
  // the sectors of the best run on this circuit, or of the chosen ghost.
  session.best = pinned?.run ?? bestRun(book.runs, { ...s, start: options.start, length: track.length }, false);
  if (pinned) return;
  const best = bestRun(book.runs, { ...s, start: options.start, length: track.length });
  if (!best) return;
  // keep a single reference throughout the run, including after a pause.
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
  hide("#gap", !active);
  if (active) set("#gap span", drive?.estimated ? "Est. ghost" : "Ghost");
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
              ? "Finish without using Recover car to record a ghost."
              : (drive.estimated ? "Estimated ghost   " : pinned ? "Selected ghost   " : "Best ghost   ") + time(drive.run.time),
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
// the time of the last sector, or of the last completed lap, and how it compares with the best run.
function updateSplit(s) {
  const k = s.sectors.length,
    lap = k > 0 && k % 3 === 0,
    best = attempt?.best;
  const last = (sectors) => (lap ? lapTime(sectors, k - 3) : sectors[k - 1]);
  set(
    "#split span",
    k === 0
      ? best
        ? (attempt.drive?.estimated ? "Target   " : "Best   ") + time(best.time)
        : vehicle(vehicleId(s)).short
      : lap
        ? "Lap " + k / 3 + "   " + time(s.last)
        : "S" + (((k - 1) % 3) + 1) + "   " + s.sectors[k - 1].toFixed(3),
  );
  const change = k && best?.sectors?.length ? gap(last(s.sectors) - last(best.sectors), 3) : undefined;
  keep("#split b").dataset.gap = change?.label ?? "";
  set("#split b", change?.value ?? "");
}
// the place of the car ahead and of the car behind, and the time to them. four times in a second is enough to read it.
const near = neighbours();
let told = { at: 0 };
const away = ({ seconds, metres }) =>
  seconds === undefined ? Math.round(Math.abs(metres)) + " m" : Math.abs(seconds).toFixed(Math.abs(seconds) < 10 ? 2 : 1) + " s";
const markOf = car => options.formula ? constructorAt(teamOf(car)).base : defaultMark(car);

function updateNear(s) {
  const show = s.phase === "racing" && !s.trial && !s.online;
  hide("#near", !show);
  if (!show) return;
  const field = order(s.cars),
    place = field.indexOf(0),
    cars = field[place - 1] + "," + field[place + 1];
  if (cars === told.cars && s.time >= told.at && s.time < told.at + 0.25) return;
  told = { cars, at: s.time };
  [place - 1, place + 1].forEach((i, row) => {
    const car = field[i],
      line = "#near div:nth-child(" + (row + 1) + ")";
    hide(line, car === undefined);
    if (car === undefined) return;
    keep(line).style.setProperty("--team", markOf(car));
    set(line + " b", "P" + (i + 1));
    set(line + " span", away(near.to(s, car)));
  });
}
// a place that is gained or lost lights up for a moment.
let placeLight;
function lightPlace(s) {
  if (s.trial || s.phase !== "racing" || previous?.phase !== "racing" || !previous.place || s.place === previous.place) return;
  const background = s.place < previous.place ? "#83ffbd" : "#ffac87";
  placeLight?.cancel();
  placeLight = keep("#place").animate([{ background }, { background, offset: 0.45 }, {}], 1300);
}
// the winner, the driver and the cars around the driver at the finish.
function finishOrder(s, alone) {
  const node = $("#finish .field");
  node.hidden = alone;
  if (alone) return;
  const field = order(s.cars),
    place = field.indexOf(0);
  const rows = [...new Set([0, place - 1, place, place + 1])].filter((i) => field[i] !== undefined);
  node.replaceChildren(
    ...rows.map((i) => {
      const car = field[i],
        cell = document.createElement("div"),
        name = document.createElement("b"),
        lead = document.createElement("span");
      cell.style.setProperty("--team", markOf(car));
      cell.classList.toggle("own", !car);
      name.textContent = "P" + (i + 1);
      lead.textContent = car ? (i < place ? "−" : "+") + away(near.to(s, car)) : "You";
      cell.append(name, lead);
      return cell;
    }),
  );
}
// show the choices that affect the next start, including a challenge's pinned grid.
function lineUp() {
  const { trial, laps, grid: { cars, place }, setup } = options;
  const rivals = level(setup.rivals);
  const aid = aids[aidIndex(setup.aids)];
  const distance = laps + (laps === 1 ? " lap" : " laps");
  const title = trial ? "Time trial setup" : "Race setup";
  const summary = trial
    ? [distance, aid.id === "off" ? "Assists off" : aid.label + " assists", options.ghost ? "Ghost on" : "Ghost off"]
    : [distance, cars + " cars", "P" + place, rivals.label];
  set('[data-action="configure"] b', title);
  set('[data-action="configure"] small', summary.join(" · "));
  keep('[data-action="configure"]').setAttribute("aria-label", [title, ...summary].join(", "));
  set("#setup-heading", title);
  hide("#garage .lineup", trial);
  hide("#race-setup .rival-level", trial);
  for (const { id } of levels) keep('[data-action="rivals-' + id + '"]').setAttribute("aria-pressed", id === rivals.id);
  for (const { id } of aids) keep('[data-action="assist-' + id + '"]').setAttribute("aria-pressed", id === aid.id);
  set("#level-hint", rivals.hint);
  set("#assist-hint", aid.hint);
  set("#laps b", distance);
  set("#laps small", (track.length * laps / 1000).toFixed(2) + " km");
  const where = place === 1 ? "first" : place === cars ? "last" : "P" + place;
  set("#cars b", cars + " cars");
  set("#cars small", cars === 2 ? "1 rival" : cars - 1 + " rivals");
  set("#start b", "P" + place);
  set("#start small", place === 1 ? "Pole position" : place === cars ? "Last" : cars - place + " behind you");
  for (const [id, off, label] of [
    ["fewer-laps", laps === 1, "Fewer laps. Now " + laps],
    ["more-laps", laps === maxLaps, "More laps. Now " + laps],
    ["fewer-cars", cars === fewest, "Fewer cars. Now " + cars],
    ["more-cars", cars === most, "More cars. Now " + cars],
    ["start-ahead", place === 1, "Start further ahead. Now " + where],
    ["start-behind", place === cars, "Start further behind. Now " + where],
  ]) {
    const button = keep('[data-action="' + id + '"]');
    // a button that is really disabled would lose the focus of the keyboard and the gamepad.
    button.setAttribute("aria-disabled", off);
    button.setAttribute("aria-label", label);
  }
}
function choices() {
  picker.refresh();
  lineUp();
  circuitTimes();
  for (const [id, active] of Object.entries({
    formula: options.formula,
    gt: !options.formula,
    race: !options.trial,
    trial: options.trial,
  })) {
    $('[data-action="' + id + '"]').setAttribute("aria-pressed", active);
  }
  set(".details", failed);
  const launch = wish === "launch" ? "Preparing circuit" : options.trial ? "Start time trial" : "Start race";
  set(".launch-row .primary span", launch);
  keep(".launch-row .primary").setAttribute("aria-label", launch + " " + keep("#laps b").textContent);
  for (const id of Object.keys(needs)) $('#garage [data-action="' + id + '"]').setAttribute("aria-busy", wish === id);
  const best = record();
  set("#record", best ? "Personal best   " + time(best) : "");
  set('#garage [data-action="history"] b', book.runs.length || "");
  for (const node of root.querySelectorAll('[data-action="ghost"]')) {
    node.setAttribute("aria-label", options.ghost ? "Ghost car on" : "Ghost car off");
    node.setAttribute("aria-pressed", options.ghost);
    node.querySelector("b").textContent = options.ghost ? "On" : "Off";
    node.title = pinned
      ? "H · Show the selected run"
      : "H · Show your fastest recorded run for this car, circuit and session";
  }
  const shared = !!state?.online;
  const aid = aids[aidIndex(options.setup.aids)];
  const assist = keep('#pause [data-action="aids"]');
  set('#pause [data-action="aids"] b', aid.label);
  assist.title = aid.hint;
  assist.hidden = shared;
  for (const id of ["ghost", "recover", "rewinds"]) $('#pause [data-action="' + id + '"]').hidden = shared;
  $(".rewind-key").hidden = !options.setup.rewind;
  set(".restart-key kbd", options.setup.rewind ? "Shift R" : "R");
  $("#live").hidden = !options.setup.live;
  $(".audio").innerHTML = icon(options.sound ? "sound" : "mute");
  $(".audio").setAttribute("aria-pressed", options.sound);
  $("#hud").dataset.camera = options.camera;
  for (const [id, value] of Object.entries({
    camera: options.camera,
    line: options.line,
    audio: options.sound ? "on" : "off",
    live: options.setup.live ? "on" : "off",
    rewinds: options.setup.rewind ? "on" : "off",
    blur: options.setup.blur,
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
  finishOrder(s, s.trial || s.online || s.retired);
  const type = vehicle(vehicleId(s)).label;
  set("#finish .eyebrow", type + " / " + track.name);
  const alone = s.trial || s.online;
  hide("#finish .against", alone);
  if (!alone) set("#finish .against", "against " + level(s.rivals).label + " rivals");
  const next = alone || s.auto ? undefined : nextLevel(s);
  hide("#finish .next-rivals", !next);
  if (next) set("#finish .next-rivals", (s.place === 1 ? "Move up to " : "Try ") + next.label + " rivals");
  finishedRun = undefined;
  drawPlaces();
  const lapScreen = $('#finish [data-action="telemetry"]');
  lapScreen.hidden = true;
  $("#finish .primary").disabled = false;
  if (s.retired) {
    set("#finish h2", "Did not finish");
    set("#finish .final-time", "");
    $("#finish .margin").hidden = true;
    $("#finish .lap-table").replaceChildren();
    set("#finish p", "The race has ended.");
    set(".save-state", "Only completed races are saved.");
    online.drawResults();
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
    set("#finish .margin", (attempt.drive.estimated ? "Est. ghost   " : "Ghost   ") + value + "   " + label);
  }
  const gained = s.online || s.trial || s.auto ? 0 : options.start - s.place;
  const places = Math.abs(gained) + (Math.abs(gained) === 1 ? " place " : " places ") + (gained > 0 ? "gained" : "lost");
  set(
    "#finish p",
    (gained ? places + "   /   " : "") +
      (s.assisted
        ? "Demo or recovery used. Personal best unchanged."
        : improved
          ? "New personal best"
          : "Personal best   " + time(best)),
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
  lapScreen.hidden = !finishedRun?.recorded;
  drawPlaces();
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
// there is nothing to take back on the grid, in a demonstration and in a race that others share.
const rewindable = () => options.setup.rewind && state.phase === "racing" && !state.auto && !online?.playing;
// after a finish the board begins with that result. from the history it shows the circuit that is chosen there.
function showBoard(section) {
  const run = state.phase === "finished" ? finishedRun : undefined;
  board.open({
    circuit: log.circuit || track.key, chosen: options.model, laps: options.laps, run,
    ...(run && { section: section ?? "race", car: vehicleId(run), session: (section ?? "race") === "race" ? eventOf(run) : "" }),
  });
}
// the finish screen says where this run stands with this car, in the whole race, its best lap and each sector.
function drawPlaces() {
  const node = $("#finish .places");
  const list = finishedRun ? places(book.runs, finishedRun, track) : [];
  node.hidden = !list.length;
  node.querySelector("div").replaceChildren(
    ...list.map(({ id, label, title, place, of, gap }) => {
      const button = document.createElement("button");
      button.dataset.section = id;
      button.title = `${title}: place ${place} of ${of}` + (gap ? `, ${gap.toFixed(3)} s behind` : "");
      button.setAttribute("aria-label", button.title);
      button.innerHTML = `<small>${label}</small><b>${place}<sup>${["st", "nd", "rd"][place % 100 > 10 && place % 100 < 14 ? 3 : (place % 10) - 1] ?? "th"}</sup></b>`;
      button.classList.toggle("first", place === 1);
      return button;
    }),
  );
}
function act(id) {
  // a chosen ghost waits together with its race. whoever does something else takes both back.
  if (wish && wish !== id) pinned = undefined;
  wish = undefined;
  if (state.phase === "menu" && needs[id] && !needs[id]()) {
    // unlock web audio inside the original user gesture even when launch waits on warmup.
    if (options.sound && (id === "launch" || id === "watch")) engine.start();
    wish = id;
    choices();
    return;
  }
  if (id === "controls") {
    if (!inputs.open && !state.paused && ["grid", "racing"].includes(state.phase)) act("pause");
    inputs.toggle();
    return;
  }
  if (id === "auto" && !state.auto) return;
  if (online?.playing) {
    if (id === "menu") return online.leave();
    if (id === "restart") return online.ready();
    if (id === "pause") {
      release();
      online.pause();
      return;
    }
    if (!["camera", "audio", "line", "live", "blur", "telemetry", "leaderboard"].includes(id)) return;
  }
  if (state.phase === "menu" && picker.act(id)) return;
  if (id === "tracks") {
    const dialog = $("#track-picker");
    dialog.showModal();
    const chosen = dialog.querySelector('[aria-pressed="true"]');
    chosen.focus({ preventScroll: true });
    chosen.scrollIntoView({ block: "nearest" });
    return;
  }
  if (id === "close-tracks") return $("#track-picker").close();
  if (id === "configure") {
    $("#race-setup").showModal();
    $(".adjustments").scrollTop = 0;
    return;
  }
  if (id === "done" || id === "close-setup") return $("#race-setup").close();
  if (id === "previous-track" || id === "next-track") {
    const direction = id === "next-track" ? 1 : -1;
    const index = (circuits.indexOf(track) + direction + circuits.length) % circuits.length;
    id = "venue-" + circuits[index].key;
  }
  if (id.startsWith("venue-") && state.phase === "menu") {
    $("#track-picker").close();
    selectTrack(circuit(id.slice(6)));
    choices();
    return;
  }
  if (id.startsWith("assist-") && state.phase === "menu") {
    options.setup.chooseAids(id.slice(7));
    choices();
    return;
  }
  if (id.startsWith("rivals-") && state.phase === "menu") {
    options.setup.against(id.slice(7));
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
    case "leaderboard":
      if (!["menu", "finished"].includes(state.phase)) return;
      picker.cancel();
      showBoard();
      return;
    case "telemetry":
      if (state.phase === "finished" && finishedRun?.recorded)
        scope.open(finishedRun).catch(() => set(".save-state", "The recording could not be opened."));
      return;
    case "ghost":
      setGhost(!options.ghost);
      updateGhost(state);
      break;
    case "trial":
    case "race":
      options.trial = id === "trial";
      break;
    case "fewer-laps":
    case "more-laps":
      options.setup.addLaps(id === "more-laps" ? 1 : -1);
      break;
    case "fewer-cars":
    case "more-cars":
      options.setup.addCars(id === "more-cars" ? 1 : -1);
      break;
    case "start-ahead":
    case "start-behind":
      options.setup.moveStart(id === "start-behind" ? 1 : -1);
      break;
    case "launch":
    case "watch":
      if (options.sound) engine.start();
      if (solo) {
        solo.launch(road(track.key), options, id === "watch");
        document.activeElement?.blur();
        break;
      }
      give("selected-car", options.model);
      launched = options.grid.cars + "," + options.grid.place;
      give("selected-grid", launched);
      give("selected-laps", String(options.laps));
      give("selected-rivals", options.setup.rivals);
      // a ghost can call from the finish line of one circuit straight to the grid of another.
      steps = state.circuit === track.key ? [] : laying(road(track.key));
      for (const step of steps.splice(0)) step();
      test("venue-" + track.key).click();
      send(
        (id === "watch" ? "demo-" : "") +
          (options.trial ? "trial-" : "start-") +
          (options.formula ? "formula" : "gt"),
      );
      break;
    case "next-rivals":
      options.setup.against(nextLevel(state).id);
      give("selected-rivals", options.setup.rivals);
      send("restart");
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
    case "live":
      options.setup.toggleLive();
      break;
    case "rewinds":
      options.setup.toggleRewind();
      break;
    case "blur":
      options.setup.cycleBlur();
      break;
    case "line":
      options.line = { full: "corners", corners: "off", off: "full" }[options.line];
      break;
    case "recover":
      send("recover");
      if (state.paused) send("pause");
      break;
    case "rewind":
      if (!rewindable()) return;
      send("rewind");
      if (state.paused) send("pause");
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
// a button with a number goes on while it is held. the click at the end of that is no further step.
let holding, stepped = false;
const letGo = () => clearTimeout(holding);
root.addEventListener("pointerdown", (event) => {
  letGo();
  stepped = false;
  const id = event.target.closest("[data-held]")?.dataset.action;
  if (!id || !event.isPrimary || event.button !== 0) return;
  const again = () => {
    stepped = true;
    act(id);
    holding = setTimeout(again, 90);
  };
  holding = setTimeout(again, 420);
});
for (const end of ["pointerup", "pointercancel", "blur"]) window.addEventListener(end, letGo);
root.addEventListener("pointerout", (event) => {
  if (event.target.closest("[data-held]") && !event.relatedTarget?.closest?.("[data-held]")) letGo();
});
root.addEventListener("click", (event) => {
  if (stepped && event.detail) {
    stepped = false;
    if (event.target.closest("[data-held]")) return;
  }
  const part = event.target.closest("#finish [data-section]");
  if (part) return showBoard(part.dataset.section);
  const id = event.target.closest("[data-action]")?.dataset.action;
  if (id) act(id);
});
// two thumbs steering and braking are not a pinch. if the browser has already
// zoomed, give it the gestures back so the driver can pinch out again.
const viewport = window.visualViewport;
const zoomed = () => viewport?.scale > 1.01;
const fit = () => root.toggleAttribute("data-zoomed", zoomed());
viewport?.addEventListener("resize", fit);
fit();
root.addEventListener("gesturestart", (event) => {
  if (!zoomed()) event.preventDefault();
});
// safari can merge two quick taps into one click, or omit the click entirely
// while the other thumb holds a pedal. consume the native gesture and use
// each contact once. mouse, keyboard and assistive clicks still work above.
function drivingTouch(event) {
  if (zoomed()) return;
  // after a drag, a new finger can arrive without a cancelable gesture or a click.
  if (event.cancelable) event.preventDefault();
  else if (event.touches.length === 1) return;
  const mic = event.target.closest(".voice-control");
  if (mic) return mic.click();
  const button = event.target.closest("[data-action]");
  if (button) act(button.dataset.action);
}
for (const surface of [$("#asphalt"), $("#hud")])
  surface.addEventListener("touchstart", drivingTouch, { passive: false });
// a short tap steps once. holding already advanced the number on a timer.
for (const button of root.querySelectorAll("[data-held]")) {
  button.addEventListener("touchend", (event) => {
    if (zoomed() || !event.cancelable) return;
    event.preventDefault();
    const { clientX, clientY } = event.changedTouches[0];
    if (!stepped && !button.disabled && button.contains(document.elementFromPoint(clientX, clientY)))
      act(button.dataset.action);
  }, { passive: false });
}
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
// a hidden field of the page carries a value into the simulation.
function give(name, value) {
  const field = keep(name, test);
  if (!field || field.value === value) return;
  field.value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
}
const analog = (held) => give("analog", options.setup.packet(held));
// the text of a road is long, and it would hold up the start of a race. so the simulation gets it in the garage, and it
// stands on the chosen circuit before a race can begin. it hears of the car and the rivals too, because the pilots study
// the road with them. each step waits for the next picture, so that none of them stops.
const laying = (file) => Array.from({ length: parts }, (_, i) => () => give("road" + (i + 1), text(file, i)));
// a world that has just started can miss a word, and nobody tells the page: a race would then never start. so the page
// gives the road again when the world has not moved to it in time.
const firstWait = 1500;
let going,
  patience = Infinity,
  wait = firstWait,
  steps = [];
const rest = (frames) => Array.from({ length: frames }, () => () => {});
const say = (name, value) => {
  const field = test(name);
  field.value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
};
let launched;
const agree = gridCheck(say, send);
function follow() {
  if (!raw) return;
  give("selected-car", options.model);
  give("selected-rivals", options.setup.rivals);
  give("selected-laps", String(options.laps));
  const late = !steps.length && performance.now() > patience;
  if (state.circuit === track.key) {
    if (going) steps = [() => test("forget-road").click()];
    going = undefined;
  } else if ((going !== track.key || late) && loaded(track.key)) {
    const twice = going === track.key,
      key = (going = track.key);
    wait = twice ? Math.min(2 * wait, 12000) : firstWait;
    // it looks for the road when it begins again on another circuit. only a word that differs from the last one arrives,
    // so the second time everything is forgotten first.
    steps = [
      ...(twice ? [() => test("forget-road").click(), ...rest(12)] : []),
      ...Array.from({ length: parts }, (_, i) => () => say("road" + (i + 1), text(road(key), i))),
      () => test("venue-" + key).click(),
      () => test("menu").click(),
      () => (patience = performance.now() + wait),
    ];
    patience = Infinity;
  }
  steps.shift()?.();
}
function release() {
  online?.release();
  solo?.input.release();
  inputs.release();
  options.behind = false;
  if (!online?.playing && !solo && state.phase !== "menu") analog([0, 0]);
}
window.addEventListener(
  "keydown",
  (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || (e.repeat && e.code !== "KeyQ")) return;
    if (e.code === "KeyK" && (inputs.open || !root.querySelector("dialog[open]"))) {
      e.preventDefault();
      act("controls");
      return;
    }
    if (root.querySelector("dialog[open]")) return;
    syncState();
    const playing = ["grid", "racing"].includes(state.phase);
    if (playing && e.code === "KeyQ") {
      e.preventDefault();
      inputs.rear(true);
      return;
    }
    if (playing && !state.paused && online?.key(e.code, true)) {
      e.preventDefault();
      return;
    }
    if (e.code === "KeyH" && (playing || state.phase === "menu")) {
      act("ghost");
      if (!playing) inputs.notify(options.ghost ? "Ghost car on" : "Ghost car off");
      return;
    }
    if (state.phase === "menu" && ["KeyA", "KeyD"].includes(e.code)) {
      options.previewAngle += ((e.code === "KeyA" ? 1 : -1) * Math.PI) / 8;
      return;
    }
    if (state.phase === "menu" && ["ArrowLeft", "ArrowRight"].includes(e.code)) {
      e.preventDefault();
      act(e.code === "ArrowRight" ? "next-track" : "previous-track");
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
      if (!online?.playing && !state.paused && solo?.input.key(e.code, true)) e.preventDefault();
      const id = { Escape: "pause", KeyR: !e.shiftKey && rewindable() ? "rewind" : "restart", KeyC: "camera", KeyG: "line", KeyT: "live" }[e.code];
      if (id) {
        e.preventDefault();
        act(id);
      }
    } else if (e.code === "KeyL" && state.phase !== "loading") {
      act("leaderboard");
    } else if (state.phase === "finished" && ["KeyR", "KeyT"].includes(e.code)) {
      act(e.code === "KeyR" ? "restart" : "telemetry");
    }
  },
  true,
);
window.addEventListener("keyup", (e) => {
  online?.key(e.code, false);
  solo?.input.key(e.code, false);
  if (e.code === "KeyQ") inputs.rear(false);
});
window.addEventListener("blur", () => {
  inputs.rear(false);
  release();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) inputs.rear(false);
  if (document.hidden && !state.paused && ["grid", "racing"].includes(state.phase)) act("pause");
});
const dots = Array.from({ length: most }, () => {
  const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  dot.setAttribute("stroke", "white");
  return dot;
});
showCircuit(root, track, dots);
pickerKeys($("#track-picker"), [$(".venues")]);
for (const dialog of garage.querySelectorAll("dialog")) dismissOnBackdrop(dialog);
function status(s) {
  if (s.phase !== "menu" && s.circuit && s.circuit !== track.key) {
    track = circuit(s.circuit);
    ahead(track.key);
    showCircuit(root, track, dots);
  }
  counter?.follow(s, s.online ? (online.quick ? "public" : "private") : s.trial ? "trial" : "solo", track.key);
  if (!s.online) near.sample(s);
  const phase = s.paused ? "paused" : s.phase;
  if (s.phase === "menu") {
    // the simulation also speaks when it moves to another circuit, and then a chosen ghost and its car still wait.
    if (previousPhase !== "menu") {
      if (options.model === "vector") options.model = selectedCar(new URL(location.href).searchParams.get("car"));
      attempt = pinned = finishedRun = undefined;
    }
  } else if (s.online) {
    if (attempt?.capture !== online.capture) attempt = { capture: online.capture };
  } else {
    // a race that begins again with another car or another field needs its own ghost, best time and recording.
    const line = (r) => [r.model, r.cars.length, r.place, r.laps].join(),
      fresh = s.phase === "grid" && (previous?.phase !== "grid" || line(previous) !== line(s));
    if (!attempt || fresh) {
      startAttempt(s);
    } else if (previous?.auto && !s.auto) {
      // taking control loads the driver's ghost but continues the same recording.
      startAttempt(s, attempt.capture);
    }
    attempt.capture.sample(s);
  }
  updateGhost(s);
  if (phase !== previousPhase) {
    // a pedal held on the grid must carry through the green light.
    if (phase !== "racing" || previousPhase !== "grid") release();
    // the simulation has read the road once the cars stand on it. so much text would slow down every frame.
    if (phase !== "menu" && keep("road1", test)?.value) test("forget-road").click();
    $("#loading").hidden = true;
    garage.hidden = phase !== "menu";
    if (garage.hidden) {
      turning = undefined;
      options.previewAngle = 0;
    }
    $("#hud").hidden = !["grid", "racing"].includes(phase);
    if (phase === "grid" && previousPhase !== "paused") $("#hud").removeAttribute("data-driven");
    $("#pause").hidden = phase !== "paused";
    set("#pause h2", s.online ? "Race menu" : "Paused");
    $('#hud [data-action="pause"]').setAttribute("aria-label", s.online ? "Race menu" : "Pause");
    $("#finish").hidden = phase !== "finished";
    if (phase === "finished") results(s);
    previousPhase = phase;
    choices();
  }
  if (keep("#hud").hidden) return;
  const c = s.cars[0];
  note(s, options.setup.rewind, inputs.hand);
  set("#turn", trackLocation(track, c.s));
  hide("#takeover", !s.auto);
  hide(".touch", s.auto);
  set("#place", s.trial ? "Solo" : "P" + s.place + " / " + s.cars.length);
  set("#lap", s.lap === s.laps && s.laps > 1 ? "Final lap" : "Lap " + s.lap + " / " + s.laps);
  set("#clock", time(s.time));
  updateSplit(s);
  updateNear(s);
  lightPlace(s);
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
  hide("#target", !showTarget);
  if (showTarget) {
    set("#target", "Target  " + Math.round(point[2] * 3.6) + " km/h");
    keep("#target").classList.toggle("over", c.speed > point[2] + 1);
  }
  set("#speed", Math.round(Math.hypot(c.speed, c.lateral) * 3.6));
  set("#gear", c.gear === 0 ? "R" : c.gear);

  keep(".revs i").style.clipPath = "inset(0 " + (100 - (100 * c.rpm) / vehicle(vehicleId(s)).rpm) + "% 0 0)";
  if (options.setup.live) live(c, vehicleId(s), performance.now());
  keep(".pedals i").style.transform = "scaleX(" + c.brake + ")";
  keep(".pedals i+i").style.transform = "scaleX(" + c.throttle + ")";
  set("#lights", s.countdown || (s.time < 0.85 ? "Go" : ""));
  dots.forEach((dot, i) => {
    const car = s.cars[i];
    dot.style.display = car && !(car.finish < 0) ? "" : "none";
    if (!car) return;
    dot.setAttribute("fill", s.online ? (vehicleId(s) === "formula" ? constructorAt(teamOf(car.slot ?? i), true).base : colors[car.slot ?? i]) : markOf(i));
    const p = track.at(car.s);
    dot.setAttribute("cx", p.x);
    dot.setAttribute("cy", p.z);
  });
}

// exact can publish a restart between animation frames. accept the next key immediately.
let raw;
function syncState() {
  if (online?.playing) return;
  const incoming = solo?.frame ?? keep("race-state", test)?.textContent;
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
  if (!identity || checkingProfile || document.hidden || state.phase !== "menu" || online?.playing) return;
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
  // the phone bundles the same rust simulation as the browser fallback, without a second world behind it.
  if (offline) {
    await startSolo();
    if (!solo) return;
  }
  requestAnimationFrame(tick);
  identity = await signedIn;
  // the public site counts its visits and races. a local game, the phone app and a check send nothing, and nobody waits.
  if (identity && !navigator.webdriver)
    import("./activity.js").then(({ playCounter }) => (counter = playCounter())).catch(() => {});
  function changed() {
    account?.draw();
    if (state.phase === "menu") choices();
    board?.refresh();
    if (state.phase === "finished" && finishedRun) drawPlaces();
    if (finishedRun && book.backed?.(finishedRun)) set(".save-state", "Saved to your account");
  }
  book = identity?.player ? driverBook(circuits, identity.player.number, changed) : guest;
  await Promise.all([book.ready, guest.ready]);
  account = accountPanel(root, icon, identity, book, guest, changed);
  online = multiplayer(root, identity, icon, {
    accountChanged,
    voices: engine.voices,
    pause: () => act("pause"),
    audio() {
      if (options.sound) engine.start();
    },
    prepare,
    start(room) {
      scope.close();
      board.close();
      release();
      selectTrack(circuit(room.circuit));
      options.model = vehicleId(room);
      options.trial = false;
      pinned = attempt = finishedRun = previousPhase = undefined;
    },
    garage() {
      scope.close();
      board.close();
      release();
      raw = previousPhase = undefined;
      syncState();
    },
  });
  log = raceHistory(root, book, icon, challenge, () => {
    if (options.sound) engine.start();
  }, prepare, (run) => scope.open(run));
  // the lap screen comes last, because it opens over the other two.
  board = leaderboard(root, book, icon, (subject, place) => scope.open(subject, place));
  scope = telemetryScreen(root, book, icon);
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
  choices();
  if (location.hash === "#multiplayer" || location.hash.startsWith("#join-"))
    online.open(track, options.model, location.hash.slice(6).toUpperCase());
}

// an error that leaves nothing to play with takes the place of the garage.
function trouble(text) {
  set("#loading", text);
  if (offline) {
    const retry = document.createElement("button");
    retry.textContent = "Retry";
    retry.className = "primary";
    retry.onclick = () => location.reload();
    $("#loading").append(retry);
  }
  $("#loading").hidden = false;
  garage.hidden = true;
  previousPhase = undefined;
}

let fallback;
async function startSolo() {
  try {
    solo = soloGame(await physics(), options.setup);
    document.querySelector("#exact-root")?.setAttribute("inert", "");
  } catch {
    trouble(offline ? "Unable to load the simulation." : "Unable to load the simulation. Check your connection and reload.");
  }
}

// a still picture of the circuit stands in the garage until the first real one covers it. it lies where the scene will
// be drawn, so that nothing moves.
let drawn;
function lay() {
  const { clientWidth, clientHeight } = root;
  const { span, x, y } = framing(clientWidth, clientHeight, room(garage));
  const unit = clientWidth / 2 / span;
  Object.assign($("#still").style, {
    width: (reach.left + reach.right) * unit + "px",
    height: (reach.up + reach.down) * unit + "px",
    transform: `translate(${clientWidth / 2 + x - reach.left * unit}px, ${clientHeight / 2 + y - reach.up * unit}px)`,
  });
}
function show(picture) {
  if (picture === drawn) return;
  drawn = picture;
  if (!drawn && !garage.hidden) lay();
  root.classList.toggle("drawn", drawn);
  if (drawn) $("#frost")?.remove();
}
const laid = new ResizeObserver(() => !drawn && !garage.hidden && lay());
for (const part of [root, $("#garage h1"), $("#garage .settings")]) laid.observe(part);

// the garage lives while somebody is there. when nobody has touched anything for a while, and behind a dialog, its time
// runs out slowly. then its picture stands still, and the view has nothing to draw.
const calm = matchMedia("(prefers-reduced-motion: reduce)");
let touched = 0,
  pace = calm.matches ? 0 : 1;
for (const sign of ["pointermove", "pointerdown", "wheel", "keydown", "focusin"])
  window.addEventListener(sign, () => (touched = performance.now()), { capture: true, passive: true });
function breathe(now, dt) {
  const rest = calm.matches || now - touched > 45000 || !!root.querySelector("dialog[open]");
  pace += ((rest ? 0 : 1) - pace) * (1 - Math.exp(-dt * (rest ? 0.8 : 4)));
  if (rest && pace < 0.01) pace = 0;
  return pace;
}

// the simulation works in the same frames as the page, and it has to come first: then the picture shows what it has just
// made, a key reaches the eye one frame earlier, and the browser lays out the page once. when a newer state is there
// right after a frame, the simulation came second, and the page goes to the end of the line.
let ticket,
  looked = 0;
function queue(now) {
  ticket = requestAnimationFrame(tick);
  if (solo || online?.playing || now - looked < 500) return;
  looked = now;
  setTimeout(() => {
    if (test("race-state")?.textContent === raw) return;
    cancelAnimationFrame(ticket);
    ticket = requestAnimationFrame(tick);
  });
}

// a lamp lights at the moment at which you hear the electronics and feel them in the triggers.
function lamps(car) {
  if (!car?.ride || keep("#hud").hidden) return;
  const { brake, gas } = car.ride.help, work = [brake, gas, 5 * car.esc];
  $(".lamps").childNodes.forEach((lamp, i) => lamp.classList.toggle("on", work[i] > 0.2));
}

const moment = between();
let last = 0,
  owed = 0;
const started = performance.now();
function tick(now) {
  queue(now);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const held = inputs.sample(now, dt, state, options, track);
  if (online?.playing) {
    const next = online.render(now, held);
    if (next && next !== state) {
      previous = state;
      state = next;
      status(state);
    }
  } else {
    if (solo && state.phase !== "finished") solo.advance(dt, held);
    if (!solo && !state.paused && ["grid", "racing"].includes(state.phase)) analog(held);
    syncState();
    if (!solo) {
      if (state.phase === "menu") follow();
      agree(state, { model: options.model, rivals: options.setup.rivals, grid: launched, laps: options.laps });
    }
    if (!raw && !fallback && document.querySelector("[data-gpu-refusal]")) fallback = startSolo();
  }
  if (wish && needs[wish]()) act(wish);
  if (counter && !counter.running && able()) counter.start();
  const replay = log?.frame(dt);
  shutter.value = state.paused && !replay ? 0 : exposures[options.setup.blur];
  if (replay) {
    show(!!view?.draw(replay.state, replay.options, replay.dt, now, replay.track));
    engine.update(options.sound, replay.state, replay.options, replay.track, now);
    return;
  }
  const id = vehicleId(state.phase === "menu" ? options : state);
  const want = track.key + "/" + id;
  if (asked !== want && !root.querySelector("dialog[open]")) {
    const message = "Couldn’t load " + track.name + ". Trying again…";
    prepare(id).then(() => "", () => message).then((text) => {
      if (asked !== want || failed === text) return;
      failed = text;
      choices();
    });
  }
  if (!raw && !fallback && now - started > 12000) trouble("Waiting for the simulation. Reload to retry.");
  const menu = state.phase === "menu";
  owed += dt;
  // the garage moves slowly: sixty pictures in a second are enough for it, on every screen.
  if (menu && !turning && owed < 0.0105) return;
  const shown = moment(state, ghostCar, owed, track);
  // with less motion there is no film of the way back: the last picture stays until the car is at its new place.
  if (!state.rewinding || !calm.matches)
    show(!!view?.draw(shown.state, options, menu ? owed * breathe(now, owed) : owed, now, track, shown.ghost));
  engine.update(options.sound, shown.state, options, track, now);
  if (!state.rewinding) inputs.feel(now, shown.state);
  lamps(shown.state.cars[0]);
  owed = 0;
  previous = state;
}
renderer.catch((error) => {
  trouble("Unable to start the circuit. Check WebGL 2 and reload.");
  console.error(error);
});
status(state);
show(false);
boot().catch((error) => {
  trouble("Unable to start the circuit. Reload to retry.");
  console.error(error);
});
