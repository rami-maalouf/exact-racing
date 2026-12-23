import { advice, compare, delta, segments, trace } from "./analysis.js";
import { lineMap, tipButton } from "./lap-view.js";
import { vehicle, vehicleId } from "./models.js";
import { inks, plots, signed } from "./plots.js";
import { playback } from "./recording.js";
import { nextFrame, reference } from "./reference.js";
import { official, quickest, rival } from "./standings.js";
import { gap, time } from "./timing.js";
import { circuit } from "./track.js";

// the lap analysis inside the finish screen. it answers where the time went
// before the driver chooses to race again. the telemetry screen has the rest.
export function debrief(box, book, icon, open) {
  box.innerHTML = `
    <header>
      <h3></h3>
      <div class="verdict"><strong></strong><small></small></div>
    </header>
    <div class="debrief-lap">
      <div class="debrief-map"><svg class="line-map" role="img" aria-label="Circuit map. Green is time you gain, pink is time you lose."></svg></div>
      <div class="notes"></div>
    </div>
    <div class="keys-row"></div>
    <div class="debrief-plot"><canvas></canvas><canvas role="img"></canvas></div>
    <button class="debrief-more" data-action="telemetry">${icon("traces")}<span>Open full telemetry</span><kbd>T</kbd></button>
    <div class="debrief-wait" role="status"></div>`;
  const $ = (selector) => box.querySelector(selector);
  const [base, overlay] = box.querySelectorAll("canvas");
  const chart = plots(base, overlay);
  const map = lineMap($(".line-map"), $(".keys-row"));
  const wait = $(".debrief-wait");
  let session = 0, scene, subject, frame = 0;

  function clear() {
    session++;
    scene = subject = undefined;
  }

  function draw() {
    if (!scene || !overlay.clientWidth) return;
    const { track, a, b, gaps, parts } = scene;
    map.draw({ track, a, b, gaps });
    // the chart has its own two inks. name them beside the map's colours.
    const key = (ink, name) => `<span><i style="background:${ink}"></i>${name}</span>`;
    if (b) $(".keys-row").insertAdjacentHTML("beforeend", key(inks.a, "Your lap") + key(inks.b, b.run.reference ? "Reference driver" : "Your best lap"));
    chart.resize();
    const row = (key, rest) => ({ key, a: a.columns[key], b: b?.columns[key], ...rest });
    const rows = [row("speed", { label: "Speed", unit: "km/h", size: 1.7 })];
    if (b) rows.unshift({ gap: true, key: "gap", label: "Time gap", unit: "s", note: "Up: you lose time", a: gaps, digits: 3, zero: true, least: [-0.05, 0.05] });
    else rows.push(row("throttle", { label: "Throttle", unit: "%", range: [-4, 104], ticks: [0, 50, 100] }));
    chart.draw({ rows, from: 0, to: a.n, step: a.step, corners: parts });
    move(scene.at);
  }
  function move(at) {
    scene.at = Math.max(0, Math.min(scene.a.n, Math.round(at)));
    chart.cursor(scene.at);
    map.place(scene.at);
  }

  function notes({ a, b, parts }, message) {
    const list = $(".notes");
    list.replaceChildren();
    const say = (text) => {
      const p = document.createElement("p");
      p.textContent = text;
      list.append(p);
    };
    if (message) say(message);
    if (!b) return;
    const tips = advice(compare(a, b, parts));
    for (const tip of tips) list.append(tipButton(tip, parts.indexOf(tip.corner)));
    if (!tips.length) return say("No corner costs you more than 0.03 seconds.");
    // start the cursor where the most time went.
    scene.at = tips[0].corner.apex;
  }

  // a finished run, or nothing when there is no recording of one. the
  // reference driver's lap then stands in, so the screen is never empty.
  async function show({ run, key, model, message }) {
    const token = ++session;
    subject = run ?? { reference: true, circuit: key, model };
    scene = undefined;
    box.classList.add("waiting");
    wait.textContent = "Reading the lap…";
    $("h3").textContent = run ? "Where the time goes" : "Reference lap";
    try {
      // the result appears first. each long step then gets its own frame.
      await nextFrame();
      const track = circuit(key);
      const chase = run && rival(book.runs, run);
      const [drive, other] = await Promise.all([
        run && Promise.resolve(book.read(run)).then((frames) => playback(run, frames)),
        chase
          ? Promise.resolve(book.read(chase)).then((frames) => playback(chase, frames)).catch(() => reference(key, model))
          : reference(key, model),
        document.fonts.load("600 12px Archivo"),
      ]);
      const mine = drive ?? other;
      const lap = quickest(mine.run);
      await nextFrame();
      if (token !== session) return;
      const a = trace(mine, lap, track);
      await nextFrame();
      if (token !== session) return;
      const b = drive && trace(other, other.run.reference ? lap : quickest(other.run), track);
      if (b) await nextFrame();
      if (token !== session) return;
      scene = { track, a, b, parts: segments(track, b ?? a), gaps: b && delta(a, b), at: 0 };
      const verdict = $(".verdict");
      delete verdict.dataset.gap;
      if (b) {
        const change = a.time - b.time;
        const { label } = gap(change, 3);
        verdict.dataset.gap = label;
        verdict.firstElementChild.textContent = signed(change, 3) + " s";
        verdict.lastElementChild.textContent = `Lap ${lap + 1} against ${other.run.reference ? "the reference driver" : "your best lap"}`;
      } else {
        verdict.firstElementChild.textContent = time(official(mine.run, lap));
        verdict.lastElementChild.textContent = vehicle(vehicleId(mine.run)).label;
      }
      overlay.setAttribute("aria-label", b ? "Time gap and speed against distance" : "Speed and throttle against distance");
      notes(scene, message);
      box.classList.remove("waiting");
      wait.textContent = "";
      draw();
    } catch {
      if (token === session) wait.textContent = "The lap analysis could not load. Your result is safe.";
    }
  }

  overlay.addEventListener("pointermove", (event) => scene && move(chart.index(event.offsetX)));
  overlay.addEventListener("pointerdown", (event) => scene && move(chart.index(event.offsetX)));
  $(".line-map").addEventListener("click", (event) => scene && move(map.nearest(event, scene.at)));
  box.addEventListener("click", (event) => {
    const button = event.target.closest("[data-turn]");
    if (!button || !scene) return;
    open(subject, { lap: scene.a.lap, corner: Number(button.dataset.turn) });
  });
  new ResizeObserver(() => {
    if (!scene || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      draw();
    });
  }).observe($(".debrief-plot"));

  return { show, clear, get subject() { return subject; } };
}
