import { vehicleId, vehicle as modelInfo, vehicles } from "./models.js";
import { nextCamera } from "./controls.js";
import { circuit, circuits } from "./track.js";
import { outline } from "./venues.js";
import { playback } from "./recording.js";
import { estimate } from "./reference.js";
import { handling, mode, sameEvent } from "./runs.js";
import { aids } from "./chassis.js";
import { level } from "./levels.js";
import { physics } from "./grid.js";
import { lapAt, lapTable, lapTimes, time } from "./timing.js";

const car = (run) => modelInfo(vehicleId(run)).label;
const rivals = (run) => (run.rivals ? level(run.rivals).label : "");
const session = (run) =>
  [mode(run), (run.laps ?? 2) + (run.laps === 1 ? " lap" : " laps"), rivals(run), run.trial || run.legacy ? "" : "P" + run.place].filter(Boolean).join(" · ");
const date = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
// what the driver chose for this run. shared grids fix it, older runs lack it.
const setup = (run) =>
  run.aids && !run.online
    ? aids.find(({ id }) => id === run.aids).label + " aids · " + (run.manual ? "Manual gears" : "Automatic")
    : "";
const when = (run) => (run.legacy ? "Earlier record · time only" : date.format(run.date));

function download(runs) {
  const count = runs.reduce((n, run) => Math.max(n, run.laps ?? 2), 1);
  const laps = Array.from({ length: count }, (_, i) => i + 1);
  const lines = [[
    "Date (UTC),Circuit,Car,Mode,Rivals,Place,Assisted,Contacts,Peak km/h,Handling,Aids,Gears,Time (s)",
    ...laps.map((i) => "Lap " + i),
    ...laps.flatMap((i) => [1, 2, 3].map((j) => "L" + i + " S" + j)),
  ].join(",")];
  for (const run of runs) {
    const sec = run.sectors ?? [];
    const times = lapTimes(sec);
    const splits = [
      ...laps.map((i) => times[i - 1]?.toFixed(3) ?? ""),
      ...Array.from({ length: count * 3 }, (_, i) => sec[i]?.toFixed(3) ?? ""),
    ];
    lines.push(
      [
        run.legacy ? "" : new Date(run.date).toISOString(),
        circuit(run.circuit).name,
        car(run),
        mode(run),
        rivals(run),
        run.trial ? "" : run.place,
        run.assisted,
        run.hits,
        run.peak,
        handling(run),
        run.aids ?? "",
        run.aids ? (run.manual ? "manual" : "automatic") : "",
        run.time.toFixed(3),
        ...splits,
      ].join(","),
    );
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/csv" }));
  link.download = "open-grand-prix-history.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function raceHistory(root, book, icon, challenge, startAudio, prepare, analyse) {
  const dialog = document.createElement("dialog");
  dialog.id = "history";
  dialog.setAttribute("aria-labelledby", "history-title");
  dialog.innerHTML = `
    <div class="log sheet">
      <div class="log-head">
        <div>
          <div class="eyebrow" id="log-count"></div>
          <h2 id="history-title">Race history</h2>
        </div>
        <button class="export" data-action="leaderboard" aria-label="Leaderboard">${icon("board")}<span>Leaderboard</span></button>
        <button class="export" data-log="export" aria-label="Export results as CSV">${icon("download")}<span>Export CSV</span></button>
        <button class="round" data-log="close" aria-label="Close history" autofocus>${icon("close")}</button>
      </div>
      <div class="filters">
        <select aria-label="Circuit"><option value="">All circuits</option>${circuits.map((t) => `<option value="${t.key}">${t.name}</option>`).join("")}</select>
        <select aria-label="Car"><option value="">All cars</option>${vehicles.map(({ label }) => `<option>${label}</option>`).join("")}</select>
        <select aria-label="Session"><option value="">All sessions</option><option>Race</option><option>Time trial</option><option>Multiplayer</option></select>
      </div>
      <div class="log-body">
        <div class="run-list" aria-label="Saved results" role="group"></div>
        <div class="run-panel">
          <button class="back-list" data-log="back">${icon("back")} All results</button>
          <div class="run-detail"></div>
        </div>
      </div>
      <div class="log-empty"></div>
    </div>
    <div id="replay" hidden>
      <div class="review-head">
        <div class="review-title"><span>Replay</span><b></b></div>
        <button class="round" data-log="camera" aria-label="Switch replay camera">${icon("camera")}</button>
        <button class="round" data-log="exit" aria-label="Return to race history">${icon("close")}</button>
      </div>
      <div class="transport">
        <div class="readout"><span></span><b></b></div>
        <input type="range" min="0" step="any" value="0" aria-label="Replay time">
        <div class="playback-controls">
          <button data-log="toggle"></button>
          <span class="playback-clock"></span>
          <button data-log="speed" aria-label="Playback speed">1×</button>
        </div>
      </div>
    </div>`;
  root.append(dialog);
  const $ = (selector) => dialog.querySelector(selector);
  const [venue, vehicle, type] = dialog.querySelectorAll("select");
  const scrub = $("#replay input");
  let filtered, selected, review, loading;
  const storage = () =>
    book.number ? "Driver #" + book.number : !book.available() || book.runs.some(book.temporary) ? "Session only" : "This browser";

  function detail(run) {
    loading = null;
    selected = run;
    const track = circuit(run.circuit);
    const previous = filtered.find(
      (other) => !other.legacy && other.date < run.date && sameEvent(run, other) && !other.assisted,
    );
    const change = previous && !run.assisted ? Number((run.time - previous.time).toFixed(3)) : undefined;
    const playable = run.recorded && run.length === track.length;
    const raceable = !run.online && !run.assisted;
    const estimated = !run.online && !run.recorded && run.length === track.length;
    const note = estimated
      ? run.legacy
        ? "Only your finish time was saved. The estimated ghost matches that time."
        : "The estimated ghost matches your sector times. Its driving line may differ from yours."
      : run.assisted && !playable
        ? "Assisted run. Times only."
        : !playable
          ? "Only times are available for this run."
          : book.temporary(run)
            ? "Available in this tab only."
            : handling(run) < physics
              ? `Driven ${handling(run) === 1 ? "before the four tyre model" : "with the quicker steering of earlier versions"}. Its times are not compared with new ones.`
              : "";
    const lap = !run.legacy && Math.min(...lapTimes(run.sectors));
    $(".run-detail").innerHTML = `
      <div class="run-info">
        <div class="eyebrow">${car(run)} <span>/</span> ${session(run)}${run.place && !run.trial ? "&#8239;/&#8239;" + (run.drivers ?? 4) : ""}</div>
        <h3>${track.name}</h3>
        <small>${[when(run), setup(run)].filter(Boolean).join("<br>")}</small>
        ${outline(track)}
      </div>
      <div class="run-total"><strong>${time(run.time)}</strong>
        ${run.assisted && playable ? "<small>Assisted run</small>" : ""}
        ${change === undefined ? "" : `<small class="${change < 0 ? "fast" : ""}">${Math.abs(change).toFixed(3)} s ${change < 0 ? "faster" : change > 0 ? "slower" : "difference"}<br>vs previous</small>`}
      </div>
      ${
        run.legacy
          ? ""
          : `<div class="stats">
        <div>Best lap<b>${time(lap)}</b></div>
        <div>Top speed<b>${run.peak} km/h</b></div>
        <div>Contacts<b>${run.hits}</b></div>
      </div>
      ${lapTable(run.sectors, !run.assisted && previous?.sectors)}`
      }
      <div class="run-note" role="status">${note}</div>
      ${
        playable
          ? `<div class="run-actions">
        ${raceable ? `<button data-log="challenge" class="primary">Race this ghost ${icon("arrow")}</button>` : ""}
        <button data-log="review" class="${raceable ? "" : "primary"}">${icon("watch")} Replay</button>
        <button data-log="telemetry">${icon("traces")} Telemetry</button>
      </div>`
          : estimated
            ? `<div class="run-actions"><button data-log="challenge" class="primary">Race estimated ghost ${icon("arrow")}</button></div>`
            : ""
      }`;
    for (const button of $(".run-list").children) {
      button.setAttribute("aria-pressed", String(filtered[Number(button.dataset.run)] === run));
    }
  }

  function list(preferred) {
    const runs = book.runs;
    filtered = runs.filter(
      (run) =>
        (!venue.value || venue.value === run.circuit) &&
        (!vehicle.value || vehicle.value === car(run)) &&
        (!type.value || type.value === mode(run)),
    );
    const count = filtered.length;
    $("#log-count").textContent = count + (count === 1 ? " result" : " results") + " / " + storage();
    $(".filters").hidden = !runs.length;
    $('[data-log="export"]').hidden = !count;
    $(".log-body").hidden = !count;
    $(".log-empty").hidden = !!count;
    dialog.classList.toggle("detail-open", !!preferred);
    if (!count) {
      $(".log-empty").innerHTML = runs.length
        ? '<h3>No matching results</h3><button data-log="reset">Clear filters</button>'
        : `<div class="empty-mark">${icon("history")}</div><h3>Your first finish goes here</h3>
           <p>Finish a race or time trial to save every lap and sector. You can rewind and still set a personal best, watch the replay and race your ghost.</p>`;
      return;
    }
    const best = new Map();
    const key = (run) => [run.circuit, vehicleId(run), mode(run), handling(run)].join(":");
    for (const run of filtered) {
      if (!run.assisted && !(best.get(key(run))?.time <= run.time)) best.set(key(run), run);
    }
    $(".run-list").innerHTML = filtered
      .map(
        (run, i) => `
      <button data-run="${i}">
        <span><strong>${circuit(run.circuit).name}</strong><b>${time(run.time)}</b></span>
        <span>${car(run)} · ${session(run)}
          ${run.assisted ? "<small>Assisted</small>" : best.get(key(run)) === run ? "<small class='fast'>Best</small>" : ""}
          ${handling(run) < physics ? "<small>Earlier car</small>" : ""}
        </span><time>${when(run)}</time>
      </button>`,
      )
      .join("");
    $(".run-list").scrollTop = 0;
    detail(preferred ?? filtered[0]);
  }

  function open(run) {
    venue.value = vehicle.value = type.value = "";
    list(run);
    dialog.showModal();
  }
  dialog.addEventListener("change", (e) => {
    if (e.target.tagName === "SELECT") list();
  });
  function back() {
    dialog.classList.remove("detail-open");
    $(".run-list [aria-pressed=true]")?.focus();
  }
  function dismiss() {
    loading = null;
    if (review) {
      review = null;
      root.classList.remove("watching");
      $("#replay").hidden = true;
      $(".log").hidden = false;
      dialog.setAttribute("aria-labelledby", "history-title");
      $('[data-log="review"]').focus();
    } else if ($(".back-list").offsetWidth) back();
    else dialog.close();
  }
  dialog.addEventListener("cancel", (e) => {
    e.preventDefault();
    dismiss();
  });

  function pause(value) {
    review.paused = value;
    const button = $('[data-log="toggle"]');
    button.innerHTML = icon(value ? "watch" : "pause");
    button.setAttribute("aria-label", value ? "Play replay" : "Pause replay");
  }
  function toggle() {
    if (review.time >= review.drive.run.time) seek(0);
    pause(!review.paused);
  }
  function seek(value) {
    review.time = Math.max(0, Math.min(value, review.drive.run.time));
    review.cut = true;
  }
  scrub.addEventListener("input", () => seek(scrub.valueAsNumber));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && review) pause(true);
  });
  dialog.addEventListener("keydown", (event) => {
    if (!review || event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.code === "Space" && event.target.tagName !== "BUTTON") {
      event.preventDefault();
      if (!event.repeat) toggle();
    } else if (event.code === "KeyC") camera();
    else if (["ArrowLeft", "ArrowRight"].includes(event.code)) {
      event.preventDefault();
      seek(review.time + (event.code === "ArrowLeft" ? -5 : 5));
    }
  });
  function camera() {
    review.camera = nextCamera(review.camera);
  }
  function watch(drive) {
    const { run } = drive;
    review = { drive, time: 0, speed: 1, camera: "chase", cut: true };
    $(".log").hidden = true;
    $("#replay").hidden = false;
    root.classList.add("watching");
    dialog.setAttribute("aria-labelledby", "replay-name");
    $(".review-title b").id = "replay-name";
    $(".review-title b").textContent = circuit(run.circuit).name + " · " + car(run);
    scrub.max = run.time;
    $('[data-log="speed"]').textContent = "1×";
    pause(false);
    $('[data-log="toggle"]').focus({ preventScroll: true });
  }
  dialog.addEventListener("click", async (e) => {
    const button = e.target.closest("button");
    if (!button) return;
    if (button.dataset.run !== undefined) {
      detail(filtered[Number(button.dataset.run)]);
      dialog.classList.add("detail-open");
      $(".run-panel").scrollTop = 0;
      if ($(".back-list").offsetWidth) $(".back-list").focus();
      return;
    }
    switch (button.dataset.log) {
      case "close":
        dialog.close();
        break;
      case "back":
        back();
        break;
      case "reset":
        venue.value = vehicle.value = type.value = "";
        list();
        break;
      case "export":
        download(filtered);
        break;
      case "challenge":
      case "review": {
        if (loading) return;
        const run = selected;
        loading = button;
        startAudio();
        if (!run.recorded) $(".run-note").textContent = "Building your ghost…";
        try {
          const [drive] = await Promise.all([
            run.recorded ? book.read(run).then((frames) => playback(run, frames)) : estimate(run, book, () => loading === button && dialog.open),
            prepare(vehicleId(run), run.circuit),
          ]);
          if (!drive || loading !== button || run !== selected || !dialog.open) return;
          if (button.dataset.log === "review") watch(drive);
          else {
            dialog.close();
            challenge(drive);
          }
        } catch {
          if (loading === button)
            $(".run-note").textContent = run.recorded ? "Recording unavailable. Your times are still here." : "Couldn’t build this ghost. Try again.";
        } finally {
          if (loading === button) loading = null;
        }
        break;
      }
      case "telemetry": {
        const run = selected;
        try {
          await analyse(run);
        } catch {
          if (selected === run) $(".run-note").textContent = "Recording unavailable. Your times are still here.";
        }
        break;
      }
      case "toggle":
        toggle();
        break;
      case "speed":
        review.speed = review.speed === 2 ? 0.5 : review.speed * 2;
        button.textContent = review.speed + "×";
        break;
      case "camera":
        camera();
        break;
      case "exit":
        dismiss();
        break;
    }
  });

  function frame(dt) {
    if (!review) return;
    const { drive, speed } = review;
    const { run } = drive;
    if (!review.paused && !review.cut) review.time = Math.min(run.time, review.time + dt * speed);
    if (!review.paused && review.time >= run.time) pause(true);
    const { time: elapsed, camera, paused, cut } = review;
    review.cut = false;
    const { cars, place } = drive.at(elapsed);
    const lap = lapAt(run.sectors, elapsed);
    if (review.shown !== elapsed) {
      review.shown = elapsed;
      const c = cars[0];
      scrub.value = elapsed;
      scrub.style.setProperty("--played", (100 * elapsed) / run.time + "%");
      $(".playback-clock").textContent = time(elapsed) + "  /  " + time(run.time);
      $(".readout span").textContent =
        (run.trial ? "Solo" : "P" + place + " / " + cars.length) + "   ·   Lap " + lap + " / " + (run.laps ?? 2);
      $(".readout b").textContent =
        Math.round(3.6 * Math.hypot(c.speed, c.lateral)) + " km/h   ·   " + (c.gear || "R");
    }
    return {
      state: { phase: "racing", time: elapsed, lap, laps: run.laps ?? 2, formula: run.formula, model: vehicleId(run), paused, cars, cut, replay: true },
      options: { line: "off", camera },
      track: circuit(run.circuit),
      dt: dt * speed,
    };
  }

  return {
    open,
    frame,
    get visible() {
      return dialog.open;
    },
    // the circuit that the list is narrowed to.
    get circuit() {
      return dialog.open ? venue.value : "";
    },
  };
}
