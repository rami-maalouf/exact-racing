import { advice, bestCorners, compare, csv, delta, segments, station, trace } from "./analysis.js";
import { aids, tread, tyreWindow, wheels } from "./chassis.js";
import { lineMap, tipButton } from "./lap-view.js";
import { vehicle, vehicleId } from "./models.js";
import { gripCircle, inks, plots, signed } from "./plots.js";
import { playback } from "./recording.js";
import { reference } from "./reference.js";
import { official, quickest, rival, rivals, stretch } from "./standings.js";
import { gap, time } from "./timing.js";
import { position, surveyed } from "./track.js";

const degree = "°C";
const gears = { ticks: [1, 4, 7], range: [0.4, 8.6], step: true };
const pedal = { unit: "%", range: [-4, 104], ticks: [0, 50, 100] };
const views = {
  driving: {
    label: "Driving",
    rows: () => [
      { key: "speed", label: "Speed", unit: "km/h", size: 2.1 },
      { key: "throttle", label: "Throttle", ...pedal, size: 0.9 },
      { key: "brake", label: "Brake", ...pedal, size: 0.9 },
      { key: "steering", label: "Steering", unit: "° at the front wheels", digits: 1, zero: true, even: true },
      { key: "gear", label: "Gear", unit: "", ...gears, size: 0.8, text: (v) => (v ? String(v) : "R") },
    ],
  },
  car: {
    label: "Car balance",
    rows: () => [
      { key: "long", label: "Acceleration and braking", unit: "g", digits: 2, zero: true },
      { key: "lat", label: "Cornering", unit: "g", digits: 2, even: true, zero: true },
      { key: "frontSlip", label: "Front tyre slip", unit: "% of the slip at peak grip", least: [0, 120], limit: 100, note: "Above 100 the tyre slides" },
      { key: "rearSlip", label: "Rear tyre slip", unit: "% of the slip at peak grip", least: [0, 120], limit: 100 },
      { key: "balance", label: "Balance", unit: "", note: "Up: the nose runs wide. Down: the tail steps out", even: true, zero: true, least: [-30, 30] },
      { key: "aids", label: "Electronics at work", ...pedal, note: "ABS, traction and stability control", size: 0.8 },
    ],
  },
  tyres: {
    label: "Tyres and brakes",
    rows: (model) => [
      { key: "frontTyre", label: "Front tyres", unit: degree, band: tyreWindow(model), least: tyreWindow(model), note: "Green: full grip" },
      { key: "rearTyre", label: "Rear tyres", unit: degree, band: tyreWindow(model), least: tyreWindow(model) },
      { key: "frontDisc", label: "Front brakes", unit: degree },
      { key: "rearDisc", label: "Rear brakes", unit: degree },
      { key: "rpm", label: "Engine", unit: "rpm" },
    ],
  },
  corners: { label: "Corner by corner", rows: () => [] },
};
const date = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function telemetryScreen(root, book, icon) {
  const dialog = document.createElement("dialog");
  dialog.id = "telemetry";
  dialog.setAttribute("aria-labelledby", "telemetry-title");
  dialog.innerHTML = `
    <div class="scope">
      <header>
        <div class="scope-title"><div class="eyebrow"></div><h2 id="telemetry-title">Telemetry</h2></div>
        <label class="pick mine"><span><i></i><b>Your lap</b></span><select data-pick="lap"></select></label>
        <label class="pick theirs"><span><i></i>Compared with</span><select data-pick="other"></select></label>
        <div class="verdict" role="status"><strong></strong><small></small></div>
        <button class="round" data-scope="export" aria-label="Export this comparison as CSV" title="Export CSV">${icon("download")}</button>
        <button class="round" data-scope="close" aria-label="Close telemetry" autofocus>${icon("close")}</button>
      </header>
      <nav>
        <div class="switch" role="group" aria-label="Channels">${Object.entries(views)
          .map(([id, { label }]) => `<button data-view="${id}">${label}</button>`)
          .join("")}</div>
        <div class="turns" role="group" aria-label="Part of the lap"></div>
      </nav>
      <div class="board">
        <div class="where">
          <svg class="line-map" role="img" aria-label="Circuit map. Click it to move along the lap."></svg>
          <div class="keys-row"></div>
        </div>
        <div class="plots">
          <div class="canvases"><canvas></canvas><canvas role="img"></canvas></div>
          <div class="table"></div>
        </div>
        <aside>
          <section data-side="driving"><h3>Where the time goes</h3><div class="notes"></div></section>
          <section data-side="car"><h3>Grip in use</h3><canvas class="grip" role="img" aria-label="Cornering against braking and acceleration"></canvas></section>
          <section data-side="tyres"><h3>At this point</h3><div class="wheels"></div></section>
        </aside>
      </div>
      <footer>
        <button class="round" data-scope="play"></button>
        <input type="range" min="0" step="1" value="0" aria-label="Position on the lap">
        <output></output>
      </footer>
    </div>`;
  root.append(dialog);
  const $ = (selector) => dialog.querySelector(selector);
  const [base, overlay] = dialog.querySelectorAll(".canvases canvas");
  const chart = plots(base, overlay);
  const map = lineMap($(".line-map"), $(".keys-row"));
  let gaps;
  const [mine, theirs] = dialog.querySelectorAll("select");
  const scrub = $("footer input");
  let run, track, model, laps, a, b, view = "driving", parts, rows, from, to, at, focus, span, playing, session = 0;
  let frame = 0, choices;

  const label = (other, lap) => `${vehicle(vehicleId(other)).short} · ${time(official(other, lap))} · ${date.format(other.date)}`;

  function group(label, ...options) {
    const node = document.createElement("optgroup");
    node.label = label;
    node.append(...options);
    return node;
  }
  function fill() {
    const own = laps.map(({ time: total, lap }) => new Option(`Lap ${lap + 1} · ${time(total)}`, lap));
    // every recording on this circuit is one choice away, newest first.
    const more = book.runs
      .filter((other) => other !== run && other.recorded && other.circuit === run.circuit && other.length === track.length)
      .slice(0, 40);
    mine.replaceChildren(group(run.reference ? "Reference driver" : "This run", ...own));
    if (more.length) mine.append(group("Your other runs", ...more.map((other) => new Option(label(other, quickest(other)), "run:" + other.id))));
    if (!run.reference) mine.append(group("Reference driver", new Option("Open the reference lap", "reference")));
    $(".mine b").textContent = run.reference ? "Reference lap" : "Your lap";
    // the comparison speaks to you, so it needs one of your own laps.
    $(".theirs").hidden = !!run.reference;
    choices = rivals(book.runs, run).slice(0, 24);
  }
  function others() {
    const lap = Number(mine.value);
    const list = [
      new Option("Reference driver", "reference"),
      ...laps.filter((other) => other.lap !== lap).map((other) =>
        new Option("Your lap " + (other.lap + 1) + " · " + time(other.time), "self:" + other.lap)),
      ...choices.map((other) => new Option(label(other, quickest(other)), other.id)),
      new Option("Nothing", "none"),
    ];
    const chosen = theirs.value;
    theirs.replaceChildren(...(run.reference ? list.slice(-1) : list));
    if (list.some((option) => option.value === chosen)) theirs.value = chosen;
  }

  async function load() {
    const token = ++session;
    a = laps[Number(mine.value)];
    const id = theirs.value;
    let failed = false;
    $(".verdict strong").textContent = "…";
    delete $(".verdict").dataset.gap;
    if (id === "none") b = null;
    else if (id.startsWith("self:")) b = laps[Number(id.slice(5))];
    else {
      $(".verdict small").textContent = id === "reference" ? "Driving the reference lap" : "Loading the other lap";
      try {
        const drive = id === "reference"
          ? await reference(track.key, model)
          : await book.read(choices.find((other) => other.id === id)).then((frames) => playback(choices.find((other) => other.id === id), frames));
        if (token !== session || !dialog.open) return;
        // the reference has a standing and a flying lap too. match yours.
        b = trace(drive, id === "reference" ? Math.min(1, a.lap) : quickest(drive.run), track);
      } catch {
        if (token !== session || !dialog.open) return;
        b = null;
        failed = true;
      }
    }
    parts = segments(track, b ?? a);
    rows = compare(a, b, parts);
    gaps = b && delta(a, b);
    scrub.max = a.n;
    turns();
    verdict(failed);
    notes();
    if (!span) return show(focus);
    const [first, last] = span.map((s) => s / a.step);
    span = undefined;
    // a whole lap needs no zoom. a sector gets a little road on both sides.
    if (last - first > a.n - 1) return show();
    reveal(Math.max(0, first - 20), Math.min(a.n, last + 20));
    at = Math.round((first + last) / 2);
    draw();
  }

  function verdict(failed) {
    const box = $(".verdict");
    if (!b) {
      delete box.dataset.gap;
      box.firstElementChild.textContent = time(a.time);
      box.lastElementChild.textContent = failed ? "The other lap could not be loaded" : "Lap " + (a.lap + 1);
      return;
    }
    const change = a.time - b.time;
    const { label } = gap(change, 3);
    box.dataset.gap = label;
    box.firstElementChild.textContent = signed(change, 3) + " s";
    box.lastElementChild.textContent = label === "Ahead" ? "You are faster" : label === "Behind" ? "You are slower" : "Level";
  }

  function turns() {
    const button = (id, text, title) => {
      const node = document.createElement("button");
      node.dataset.turn = id;
      node.textContent = text;
      node.title = title;
      return node;
    };
    $(".turns").replaceChildren(
      button("all", "Full lap", "The whole lap"),
      ...rows.map(({ corner, lost, other }, i) => {
        const node = button(i, corner.id, corner.name + (other ? `: ${signed(lost, 2)} s` : ""));
        if (other && Math.abs(lost) > 0.03) node.dataset.change = lost > 0 ? "lost" : "gained";
        return node;
      }),
    );
  }

  function notes() {
    const box = $(".notes");
    box.replaceChildren();
    const say = (text, className = "") => {
      const p = document.createElement("p");
      p.className = className;
      p.textContent = text;
      box.append(p);
    };
    const tips = advice(rows);
    for (const tip of tips) box.append(tipButton(tip, parts.indexOf(tip.corner)));
    if (run.reference)
      say(mine.querySelectorAll("optgroup").length > 1
        ? "This is the reference driver's lap. Choose one of your runs above to compare it with this lap."
        : "This is the reference driver's lap. Finish a run on this circuit to see where you win and lose time against it.");
    else if (!b) say("Choose a second lap to see where time is won and lost.");
    else if (!tips.length) say("No corner costs you more than 0.03 seconds.");
    const standing = rows.find((row) => row.standing && row.lost > 0.5);
    if (standing) say(`The start from rest costs ${standing.lost.toFixed(2)} s. It is not counted above.`, "quiet");
    if (laps.length > 1 && !run.reference) {
      const ideal = bestCorners(laps, parts);
      const best = Math.min(...laps.map((lap) => lap.time));
      if (best - ideal > 0.02)
        say(`Your best corners together make ${time(ideal)}. That is ${(best - ideal).toFixed(2)} s faster than your best lap.`, "quiet");
    }
  }

  function table() {
    const cell = (you, other, digits, better) => {
      if (you === null) return "<td>–</td>";
      const change = other === null || other === undefined ? "" : you - other;
      const good = change === "" || Math.abs(change) < 0.5 * 10 ** -digits ? "" : change * better > 0 ? "Ahead" : "Behind";
      return `<td>${you.toFixed(digits).replace("-", "−")}${change === "" ? "" : `<small ${good && better ? `data-gap="${good}"` : ""}>${signed(change, digits)}</small>`}</td>`;
    };
    const worst = Math.max(0.1, ...rows.filter((row) => !row.standing).map((row) => Math.abs(row.lost)));
    $(".table").innerHTML = `<table><thead><tr><th>Corner</th>${b ? "<th>Time lost</th>" : ""}<th>Time<small>s</small></th>
      <th>Brakes<small>m before</small></th><th>Slowest<small>km/h</small></th><th>Full gas<small>m after</small></th><th>Exit<small>km/h</small></th></tr></thead>
      <tbody>${rows
        .map(({ corner, you, other, lost, standing }, i) => {
          const wide = Math.min(1, Math.abs(lost) / worst) * 28;
          const named = corner.name === "Turn " + corner.id.slice(1) ? "" : `<small>${corner.name}</small>`;
          return `<tr><th><button data-turn="${i}">${corner.id}${named}</button></th>
          ${b ? `<td class="lost">${standing ? "<small>Start from rest</small>" : `<i style="width:${wide}%;${lost > 0 ? "left:32%" : "right:68%"};background:${lost > 0 ? inks.lost : inks.gained}"></i>`}<b>${signed(lost, 2)}</b></td>` : ""}
          ${cell(you.time, undefined, 2)}${cell(you.brake, other?.brake, 0, -1)}${cell(you.slowest, other?.slowest, 0, 1)}${cell(you.gas, other?.gas, 0, -1)}${cell(you.exit, other?.exit, 0, 1)}</tr>`;
        })
        .join("")}</tbody></table>`;
  }

  // choose a part of the lap. the plots, map and side panel all follow.
  function show(index) {
    focus = index;
    const part = parts[index];
    if (part) {
      const margin = 40 / a.step;
      [from, to] = [Math.max(0, part.from - margin), Math.min(a.n, part.to + margin)];
      if (at === undefined || at < from || at > to) at = part.apex;
    } else [from, to] = [0, a.n];
    at = Math.max(0, Math.min(a.n, at ?? Math.round(a.n / 2)));
    for (const node of dialog.querySelectorAll(".turns button"))
      node.setAttribute("aria-pressed", String(node.dataset.turn === String(part ? index : "all")));
    $('.turns [aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
    draw();
  }

  function draw() {
    for (const node of dialog.querySelectorAll("[data-view]")) node.setAttribute("aria-pressed", String(node.dataset.view === view));
    dialog.dataset.view = view;
    $(".board").classList.remove("waiting");
    const side = view === "corners" ? "driving" : view;
    for (const node of dialog.querySelectorAll("[data-side]")) node.hidden = node.dataset.side !== side;
    $(".canvases").hidden = view === "corners";
    $(".table").hidden = view !== "corners";
    map.draw({ track, a, b, gaps, from, to });
    if (view === "corners") table();
    else {
      const wanted = views[view].rows(model).filter((row) => a.columns[row.key]);
      const list = wanted.map((row) => ({ ...row, a: a.columns[row.key], b: b?.columns[row.key] }));
      // a closer view starts from zero, so it shows what this part alone costs.
      const zoomed = to - from < a.n;
      const start = zoomed ? gaps?.[Math.ceil(from)] ?? 0 : 0;
      if (b) list.unshift({ gap: true, key: "gap", label: zoomed ? "Time gap from here" : "Time gap", unit: "s", note: "Up: you lose time", a: gaps.map((v) => v - start), digits: 3, zero: true, least: [-0.05, 0.05] });
      overlay.setAttribute("aria-label", list.map((row) => row.label).join(", ") + " against distance. The corner table has the same laps in numbers.");
      chart.resize();
      chart.draw({ rows: list, from, to, step: a.step, corners: parts });
    }
    move(at);
  }

  function move(value) {
    at = Math.max(0, Math.min(a.n, value));
    const i = Math.round(at);
    if (view !== "corners") chart.cursor(at);
    scrub.value = i;
    scrub.style.setProperty("--played", (100 * i) / a.n + "%");
    const seconds = a.columns.time[i];
    map.place(i);
    // two corners share the sample between them. the open one keeps its name.
    const holds = (part) => part && i >= part.from && i <= part.to;
    const corner = holds(parts[focus]) ? parts[focus] : parts.find(holds);
    $("footer output").textContent = `${Math.round(i * a.step)} m   ·   ${time(Math.max(0, seconds))}` + (corner ? `   ·   ${corner.id}` : "");
    scrub.setAttribute("aria-valuetext", $("footer output").textContent);
    if (view === "car") gripCircle($(".grip"), a, b, Math.floor(from), Math.ceil(to), i);
    if (view === "tyres") tyres(i);
  }

  function tyres(i) {
    const box = $(".wheels");
    if (!a.detailed) {
      box.innerHTML = "<p>This recording has no tyre data. Drive a new run to see it here.</p>";
      return;
    }
    const [car] = a.drive.at(a.began + a.columns.time[i], true).cars;
    const [low, high] = tyreWindow(model);
    box.innerHTML = wheels
      .map((wheel) => {
        const heat = tread(car, wheel);
        const state = heat < low - 4 ? "cold" : heat > high + 4 ? "hot" : "good";
        const slip = 100 * Math.hypot(car["angle" + wheel], car["slide" + wheel]);
        return `<div data-heat="${state}"><b>${Math.round(heat)}°</b><em>${{ cold: "Cold", hot: "Hot", good: "In range" }[state]}</em>
          <dl><dt>Slip</dt><dd>${Math.round(slip)}%</dd><dt>Load</dt><dd title="Share of the car's weight at rest">${Math.round((100 * car["load" + wheel]) / 9.81)}%</dd>
          <dt>Brake</dt><dd>${Math.round(car["disc" + wheel])}°</dd><dt>Wear</dt><dd>${(100 * car["wear" + wheel]).toFixed(1)}%</dd></dl></div>`;
      })
      .join("");
  }

  function play(value) {
    playing = value ? { last: performance.now(), seconds: a.columns.time[Math.round(at)] } : undefined;
    const button = $('[data-scope="play"]');
    button.innerHTML = icon(playing ? "pause" : "watch");
    button.setAttribute("aria-label", playing ? "Pause" : "Play this lap");
    if (playing) requestAnimationFrame(tick);
  }
  function tick(now) {
    if (!playing || !dialog.open) return;
    playing.seconds += Math.min(0.1, (now - playing.last) / 1000);
    playing.last = now;
    const next = station(a, playing.seconds);
    if (next >= Math.min(a.n, Math.floor(to))) {
      move(Math.floor(to));
      return play(false);
    }
    move(next);
    requestAnimationFrame(tick);
  }
  function toggle() {
    if (!playing && at >= Math.floor(to) - 1) move(Math.ceil(from));
    play(!playing);
  }

  function zoom(factor, centre) {
    const wide = Math.max(60 / a.step, Math.min(a.n, (to - from) * factor));
    const share = (centre - from) / (to - from);
    from = Math.max(0, Math.min(a.n - wide, centre - wide * share));
    to = from + wide;
    reveal(from, to);
    schedule();
  }
  // a stretch that is not one corner. no button stands for it.
  function reveal(first, last) {
    [from, to] = [first, last];
    focus = undefined;
    for (const node of dialog.querySelectorAll(".turns button"))
      node.setAttribute("aria-pressed", String(to - from === a.n && node.dataset.turn === "all"));
  }
  // wheel and drag events can arrive faster than the screen refreshes.
  function schedule() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (dialog.open && parts) draw();
    });
  }

  let drag;
  overlay.addEventListener("pointerdown", (event) => {
    if (!parts) return;
    overlay.setPointerCapture(event.pointerId);
    drag = { x: event.clientX, from, to, pan: event.pointerType === "mouse" && to - from < a.n };
    play(false);
    move(chart.index(event.offsetX));
  });
  overlay.addEventListener("pointermove", (event) => {
    if (!parts) return;
    if (drag?.pan && Math.abs(event.clientX - drag.x) > 3) {
      const wide = drag.to - drag.from;
      from = Math.max(0, Math.min(a.n - wide, drag.from - ((event.clientX - drag.x) / chart.plotted) * wide));
      to = from + wide;
      schedule();
    } else if (!playing) move(chart.index(event.offsetX));
  });
  overlay.addEventListener("lostpointercapture", () => { drag = undefined; });
  overlay.addEventListener("dblclick", () => parts && show(undefined));
  overlay.addEventListener("wheel", (event) => {
    event.preventDefault();
    if (!parts) return;
    const sideways = Math.abs(event.deltaX) > Math.abs(event.deltaY);
    if (sideways) {
      const wide = to - from;
      from = Math.max(0, Math.min(a.n - wide, from + (event.deltaX / chart.plotted) * wide));
      to = from + wide;
      schedule();
    } else zoom(Math.exp(Math.max(-60, Math.min(60, event.deltaY)) * 0.006), chart.index(event.offsetX));
  }, { passive: false });
  $(".line-map").addEventListener("click", (event) => {
    if (!parts) return;
    play(false);
    move(map.nearest(event, at));
  });
  scrub.addEventListener("input", () => {
    play(false);
    move(scrub.valueAsNumber);
  });
  mine.addEventListener("change", async () => {
    const id = mine.value;
    if (/^\d+$/.test(id)) {
      others();
      return load();
    }
    const before = String(a?.lap ?? 0);
    try {
      await open(id === "reference" ? { ...run, reference: true } : book.runs.find((other) => "run:" + other.id === id));
    } catch {
      mine.value = before;
      $(".verdict small").textContent = "That recording is not available";
    }
  });
  theirs.addEventListener("change", load);
  dialog.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.scope === "close") return dialog.close();
    const { view: next, turn, scope } = button.dataset;
    if (next) view = next;
    if (!parts) return;
    if (next) draw();
    else if (turn) {
      play(false);
      if (view === "corners" && turn !== "all") view = "driving";
      at = parts[turn]?.apex ?? at;
      show(turn === "all" ? undefined : Number(turn));
    } else if (scope === "play") toggle();
    else if (scope === "export") {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([csv(a, b)], { type: "text/csv" }));
      link.download = `open-grand-prix-${track.key}-lap-${a.lap + 1}.csv`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.altKey || event.metaKey || event.ctrlKey || !parts || event.target.tagName === "SELECT") return;
    if (event.code === "Space" && event.target.tagName !== "BUTTON") {
      event.preventDefault();
      if (!event.repeat) toggle();
    } else if (["ArrowLeft", "ArrowRight"].includes(event.code)) {
      event.preventDefault();
      play(false);
      move(Math.round(at) + (event.code === "ArrowLeft" ? -1 : 1) * (event.shiftKey ? 10 : 1));
    } else if (["BracketLeft", "BracketRight"].includes(event.code)) {
      const next = (focus ?? (event.code === "BracketRight" ? -1 : parts.length)) + (event.code === "BracketRight" ? 1 : -1);
      at = parts[next]?.apex ?? at;
      show(parts[next] ? next : undefined);
    } else if (/^Digit[1-4]$/.test(event.code)) {
      view = Object.keys(views)[event.code.at(-1) - 1];
      draw();
    }
  });
  dialog.addEventListener("close", () => {
    session++;
    playing = undefined;
    laps = a = b = parts = undefined;
  });
  new ResizeObserver(() => { if (dialog.open && parts) schedule(); }).observe($(".board"));

  // the dialog opens at once and fills in when the lap is ready.
  function wait(message) {
    $(".board").classList.add("waiting");
    $(".turns").replaceChildren();
    mine.replaceChildren();
    theirs.replaceChildren();
    delete $(".verdict").dataset.gap;
    $(".verdict strong").textContent = "…";
    $(".verdict small").textContent = message;
    if (!dialog.open) dialog.showModal();
  }

  // a run and its frames, or the reference driver's lap for a circuit and car.
  // rejects when a recording is missing or damaged. it can start at a lap, a
  // section of the circuit or a corner.
  async function open(subject, { lap, section, corner } = {}) {
    const token = ++session;
    const place = await surveyed(subject.circuit);
    if (token !== session) return;
    const title = (setup) => {
      $(".eyebrow").textContent = [place.name, vehicle(vehicleId(subject)).label, setup].filter(Boolean).join(" / ");
    };
    let drive;
    if (subject.reference) {
      parts = undefined;
      title("Reference driver");
      wait("Driving the reference lap");
      try {
        drive = await reference(place.key, vehicleId(subject));
      } catch {
        if (token === session) {
          $(".verdict strong").textContent = "Unavailable";
          $(".verdict small").textContent = "Check your connection and open it again";
        }
        return;
      }
    } else drive = playback(subject, await book.read(subject));
    await document.fonts.load("600 12px Archivo");
    if (token !== session) return;
    run = subject.reference ? drive.run : subject;
    track = place;
    model = vehicleId(run);
    laps = Array.from({ length: run.laps ?? 2 }, (_, lap) => trace(drive, lap, track));
    a = b = at = focus = parts = undefined;
    span = section && stretch(track, section);
    if (!run.reference)
      title(run.aids && !run.online ? `${aids.find(({ id }) => id === run.aids).label} aids / ${run.manual ? "Manual" : "Automatic"}` : "");
    fill();
    mine.value = lap ?? quickest(run);
    others();
    theirs.value = run.reference ? "none" : rival(book.runs, run)?.id ?? "reference";
    // never show the last run's lines under this run's name.
    $(".board").classList.add("waiting");
    $(".turns").replaceChildren();
    if (!dialog.open) dialog.showModal();
    play(false);
    if (corner !== undefined) {
      focus = corner;
      view = "driving";
    }
    await load();
  }

  function close() {
    // a rematch can start while the previous recording is still loading.
    session++;
    dialog.close();
  }

  return { open, close, get visible() { return dialog.open; } };
}
