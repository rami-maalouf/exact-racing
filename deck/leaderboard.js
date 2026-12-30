import { cornerLabels, frameRoad, road, startLine } from "./lap-view.js";
import { vehicle, vehicles } from "./models.js";
import { maxLaps } from "./setup.js";
import { distance, eventName, eventOf, sections, split, standings, startsOn, stretch, target, turnsIn } from "./standings.js";
import { time } from "./timing.js";
import { circuits, surveyed } from "./track.js";
import { shortName } from "./venues.js";

const date = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const plural = (n, one, many) => n + " " + (n === 1 ? one : many);
// sectors are short, so they read best in plain seconds.
const clock = (seconds, section) => (section[0] === "s" ? seconds.toFixed(3) : time(seconds));

export function leaderboard(root, book, icon, analyse) {
  const dialog = document.createElement("dialog");
  dialog.id = "leaderboard";
  dialog.setAttribute("aria-labelledby", "leaderboard-title");
  dialog.innerHTML = `
    <div class="ranks">
      <header>
        <div class="scope-title"><div class="eyebrow"></div><h2 id="leaderboard-title">Leaderboard</h2></div>
        <label class="pick"><span>Car</span><select data-pick="car"><option value="">All cars</option>${vehicles
          .map(({ id, label }) => `<option value="${id}">${label}</option>`)
          .join("")}</select></label>
        <label class="pick"><span>Session</span><select data-pick="session"></select></label>
        <label class="pick distance"><span>Distance</span><select data-pick="laps">${Array.from({ length: maxLaps }, (_, i) => `<option value="${i + 1}">${plural(i + 1, "lap", "laps")}</option>`).join("")}</select></label>
        <button class="round" data-rank="close" aria-label="Close leaderboard" autofocus>${icon("close")}</button>
      </header>
      <nav>
        <label class="pick"><span>Track</span><select data-pick="track">${circuits
          .map((track) => `<option value="${track.key}">${shortName(track)}</option>`)
          .join("")}</select></label>
        <div class="switch parts" role="group" aria-label="Part of the race">${sections
          .map(({ id, label, title }) => `<button data-section="${id}" title="${title}">${label}</button>`)
          .join("")}</div>
      </nav>
      <div class="ranks-body">
        <aside>
          <svg class="section-map" role="img"></svg>
          <div class="section-info"><h3></h3><p class="section-road"></p><dl></dl><p class="section-note"></p></div>
        </aside>
        <div class="ranking">
          <div class="ranking-head" aria-hidden="true"><span></span><span class="who"></span><span>Time</span><span>Gap</span><span></span></div>
          <ol></ol>
        </div>
      </div>
      <div class="ranks-status" role="status"></div>
    </div>`;
  root.append(dialog);
  const $ = (selector) => dialog.querySelector(selector);
  const [car, session, laps, venue] = dialog.querySelectorAll("select");
  let track = circuits[0], section = "race", chosen, shown, rows, turn = 0;

  // races from different places on the grid can be compared alone, when there is more than one.
  function sessions(value) {
    const starts = startsOn(book.runs, track);
    const events = ["", "Race", ...(starts.length > 1 ? starts.map((start) => "Race:" + start) : []), "Time trial", "Multiplayer"];
    if (session.options.length !== events.length || events.some((event, i) => session.options[i].value !== event))
      session.replaceChildren(...events.map((event) => new Option(event ? eventName(event) : "All sessions", event)));
    session.value = events.includes(value) ? value : value.split(":")[0];
  }

  function map() {
    const svg = $(".section-map");
    const [from, to] = stretch(track, section);
    const part = section[0] === "s";
    const scale = frameRoad(svg, track);
    svg.setAttribute("aria-label", part ? `Circuit map with ${sections.find(({ id }) => id === section).title} marked` : "Circuit map");
    svg.innerHTML =
      road(track, 0, track.length, part ? "#ffffff45" : "var(--accent)", part ? 3 : 4.5, { close: true }) +
      (part ? road(track, from, to, "var(--accent)", 5.5) : "") +
      startLine(track) +
      // names only help to say where a sector is.
      (part ? cornerLabels(track, scale, from, to) : "");
  }

  function info(left) {
    const { title } = sections.find(({ id }) => id === section);
    $(".section-info h3").textContent = title;
    const [from, to] = stretch(track, section);
    const turns = turnsIn(track, section);
    const name = turns.length > 1 ? `${turns[0].id} to ${turns.at(-1).id}` : turns[0]?.id;
    $(".section-road").textContent = [
      section === "race" ? plural(Number(laps.value), "lap", "laps") + " from the grid" : name,
      (((section === "race" ? Number(laps.value) : 1) * (to - from)) / 1000).toFixed(2) + " km",
    ].filter(Boolean).join(" · ");
    const list = $(".section-info dl");
    list.replaceChildren();
    const fact = (term, value, note = "") => {
      const node = document.createElement("div");
      for (const [tag, text] of [["dt", term], ["dd", value], ["small", note]]) {
        if (!text) continue;
        const child = document.createElement(tag);
        child.textContent = text;
        node.append(child);
      }
      list.append(node);
    };
    // the car from the garage first, then your fastest one.
    const own = rows.filter((row) => row.run);
    const i = rows.indexOf(own.find((row) => row.model === chosen) ?? own[0]);
    if (i < 0) {
      fact("Your best", "No time yet", "Finish a run here to take a place.");
      const goal = rows.find((row) => row.models?.includes(chosen));
      if (goal) fact("Time to beat", clock(goal.time, section), `${vehicle(chosen).label}, reference driver`);
    } else {
      fact(car.value ? "Your best" : `Your best with ${vehicle(rows[i].model).label}`, clock(rows[i].time, section), `Place ${rows[i].place} of ${rows.length}`);
      const next = rows.slice(0, i).findLast((row) => row.time < rows[i].time);
      if (next) fact("Next to beat", (rows[i].time - next.time).toFixed(3) + " s", [!car.value && label(next), next.run ? "your time" : "reference driver"].filter(Boolean).join(", ").replace(/^./, (c) => c.toUpperCase()));
      if (section === "lap") {
        const mine = rows.filter((row) => row.run && row.model === rows[i].model).map((row) => row.run);
        const pool = car.value ? mine : standingRuns(rows[i].model);
        const ideal = ["s1", "s2", "s3"].reduce((sum, id) => sum + Math.min(...pool.map((run) => split(run, id)?.time ?? Infinity)), 0);
        if (ideal < rows[i].time - 0.0005) fact("Your best sectors", time(ideal), "Three sectors joined into one lap");
      }
    }
    $(".section-note").textContent = [
      left.assisted && plural(left.assisted, "run with Recover car or a demo start has", "runs with Recover car or a demo start have") + " no place.",
      left.whole && plural(left.whole, "older run has", "older runs have") + " no lap or sector times.",
      left.earlier && plural(left.earlier, "run with the earlier car model has", "runs with the earlier car model have") + " no place.",
    ].filter(Boolean).join(" ");
  }
  const label = ({ model, models }) => (models?.length > 1 ? "Road cars" : vehicle(model).label);
  const standingRuns = (model) =>
    standings(book.runs, track, { section, car: model, session: session.value }).rows.filter((row) => row.run).map((row) => row.run);

  function draw() {
    sessions(session.value);
    const board = standings(book.runs, track, { section, car: car.value, session: session.value, laps: Number(laps.value) });
    rows = board.rows;
    venue.value = track.key;
    $(".distance").hidden = section !== "race";
    for (const node of dialog.querySelectorAll("[data-section]")) node.setAttribute("aria-pressed", String(node.dataset.section === section));
    $(".eyebrow").textContent = track.name + " / " + (car.value ? vehicle(car.value).label : "All cars");
    $(".ranks-status").textContent = "";
    $(".who").textContent = car.value ? "Run" : "Car";
    const list = $(".ranking ol");
    list.replaceChildren(
      ...rows.map((row, i) => {
        const { run, place, time: total, gap, models } = row;
        const item = document.createElement("li");
        const what = run && [eventName(eventOf(run)), run.date && date.format(run.date)].filter(Boolean).join(" · ");
        const who = car.value ? [run ? "You" : "Reference driver", run ? what : "Alone, Standard assists"] : [label(row), run ? "You · " + what : "Reference driver" + (models.length > 1 ? ` · ${models.length} cars with equal speed` : "")];
        const playable = !run || run.recorded;
        item.innerHTML = `<button data-row="${i}"><b>${place}</b><span><strong></strong><small></small></span>
          <em>${clock(total, section)}</em><i>${gap ? "+" + gap.toFixed(3) : "Fastest"}</i>${playable ? icon("traces") : "<span></span>"}</button>`;
        const button = item.firstElementChild;
        button.title = playable ? "Open the telemetry" : "This run has no recording";
        button.disabled = !playable;
        item.querySelector("strong").textContent = who[0];
        item.querySelector("small").textContent = who[1] ?? "";
        if (run) item.className = run === shown ? "own shown" : "own";
        return item;
      }),
    );
    map();
    info(board.left);
    // this run, then your time with this car, then any time that is yours.
    const near = [(row) => row.run && row.run === shown, (row) => row.run && row.model === chosen, (row) => row.run, (row) => row.models?.includes(chosen)];
    const at = near.map((test) => rows.findIndex(test)).find((i) => i >= 0) ?? 0;
    list.children[at].scrollIntoView({ block: "center" });
  }

  dialog.addEventListener("change", () => choose(venue.value));
  dialog.addEventListener("click", async (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    const { rank, section: part, row } = button.dataset;
    if (rank === "close") dialog.close();
    else if (part) {
      section = part;
      draw();
    } else if (row) {
      const { run, model, models, lap } = rows[row];
      try {
        await analyse(run ?? target(track.key, models.includes(chosen) ? chosen : model), { lap, section: section[0] === "s" ? section : undefined });
      } catch {
        $(".ranks-status").textContent = "That recording could not be opened. The time still counts.";
      }
    }
  });
  dialog.addEventListener("close", () => { shown = undefined; });
  new ResizeObserver(() => { if (dialog.open && rows) map(); }).observe($(".section-map"));

  // the map and the corners need the road, which comes with the first look at a circuit.
  async function choose(key) {
    const asked = ++turn;
    try {
      const next = await surveyed(key);
      if (asked !== turn || !dialog.open) return;
      track = next;
      draw();
    } catch {
      if (asked !== turn) return;
      venue.value = track.key;
      $(".ranks-status").textContent = "This circuit could not be loaded. Check your connection and try again.";
    }
  }

  // more results can arrive from the account while the board is open. the place in the list stays.
  function refresh() {
    if (!dialog.open || !rows) return;
    const scrollers = [$(".ranking"), $(".ranks-body")], tops = scrollers.map((node) => node.scrollTop);
    const held = document.activeElement?.closest("[data-row]") && rows[document.activeElement.dataset.row];
    draw();
    scrollers.forEach((node, i) => { node.scrollTop = tops[i]; });
    if (!held) return;
    const at = rows.findIndex((row) => (held.run ? row.run === held.run : row.reference && row.model === held.model));
    dialog.querySelector(`[data-row="${Math.max(0, at)}"]`).focus({ preventScroll: true });
  }

  // car narrows the board to one car. chosen only says which one matters now.
  function open({ circuit: key, section: part = section, car: model = "", chosen: near = model, laps: count = 2, session: event = "", run }) {
    laps.value = run ? distance(run) : count;
    section = part;
    car.value = model;
    chosen = near;
    shown = run;
    dialog.showModal();
    track = circuits.find((track) => track.key === key);
    sessions(event);
    return choose(key);
  }

  return { open, refresh, close: () => dialog.close(), get visible() { return dialog.open; } };
}
