import { corners } from "./analysis.js";
import { pace } from "./pace.js";
import { physics } from "./grid.js";
import { vehicleId } from "./models.js";
import { handling, mode, sameEvent, startOf } from "./runs.js";
import { lapTime, lapTimes } from "./timing.js";

// who is fastest, over which part of the circuit, without any drawing. each
// run brings its best time, so a good sector counts even on a poor lap.
export const sections = [
  { id: "race", label: "Race", title: "Full race" },
  { id: "lap", label: "Best lap", title: "Best lap" },
  { id: "s1", label: "S1", title: "Sector 1" },
  { id: "s2", label: "S2", title: "Sector 2" },
  { id: "s3", label: "S3", title: "Sector 3" },
];

export const official = (run, lap) => lapTime(run.sectors, 3 * lap);
const least = (times) => times.indexOf(Math.min(...times));
export const quickest = (run) => least(lapTimes(run.sectors));
export const distance = (run) => run.laps ?? 2;

// a run's best time over one section, and the lap that set it.
export function split(run, section) {
  const { sectors } = run;
  if (section === "race") return { time: run.time, lap: sectors ? quickest(run) : undefined };
  if (!sectors) return;
  const times = section === "lap" ? lapTimes(sectors) : sectors.filter((_, i) => i % 3 === Number(section[1]) - 1);
  const lap = least(times);
  return { time: times[lap], lap };
}

// a session, and for a race also its place on the grid: whoever starts further back has a longer way to the finish.
export const eventOf = (run) => (startOf(run) ? "Race:" + startOf(run) : mode(run));
export const eventName = (event) => event.replace(":", " from P");
// the places on the grid that your races here began from.
export const startsOn = (runs, track) =>
  [...new Set(runs.filter((run) => run.circuit === track.key).map(startOf))].filter(Boolean).sort((a, b) => a - b);

// where a section lies on the road, in metres from the timing line.
export function stretch(track, section) {
  const [s1, s2] = track.sectors;
  return { s1: [0, s1], s2: [s1, s2], s3: [s2, track.length] }[section] ?? [0, track.length];
}
export function turnsIn(track, section) {
  const [from, to] = stretch(track, section);
  return corners(track).filter(({ s }) => s >= from && s < to);
}

// the reference driver has a standing lap and a flying one. a longer race repeats the flying lap.
export function target(circuit, model, laps = 2) {
  const saved = pace[circuit][model];
  const sectors = Array.from({ length: 3 * laps }, (_, i) => saved[i < 3 ? i : 3 + (i % 3)]);
  return { circuit, model, formula: model === "formula", reference: true, laps, sectors, time: sectors.reduce((a, b) => a + b) };
}

// recoveries straighten the car for free and an older car had other tyres, so
// neither can hold a place. both are counted, so nothing disappears silently.
// a full race only compares with races over the same distance. every lap and every sector counts from all of them.
export function standings(runs, track, { section, car = "", session = "", laps = 2 }) {
  const left = { assisted: 0, earlier: 0, whole: 0 };
  let entries = [];
  for (const run of runs) {
    const model = vehicleId(run);
    if (run.circuit !== track.key || (car && car !== model) || (session && session !== mode(run) && session !== eventOf(run)) || (section === "race" && distance(run) !== laps)) continue;
    if (run.assisted) left.assisted++;
    else if (handling(run) !== physics || run.length !== track.length) left.earlier++;
    else {
      const best = split(run, section);
      if (best) entries.push({ run, model, ...best });
      // the oldest results are one time for the whole race.
      else left.whole++;
    }
  }
  // the full board has one line per car. a single car shows every attempt.
  if (!car) {
    const best = new Map();
    for (const entry of entries) if (!(best.get(entry.model)?.time <= entry.time)) best.set(entry.model, entry);
    entries = [...best.values()];
  }
  // cars that drive the same lap share one reference line.
  const kinds = car ? [[car]] : Object.values(Object.groupBy(Object.keys(pace[track.key]), (model) => String(pace[track.key][model])));
  for (const models of kinds) {
    const [model] = models;
    entries.push({ model, models, reference: true, ...split(target(track.key, model, section === "race" ? laps : 2), section) });
  }
  entries.sort((a, b) => a.time - b.time);
  const leader = entries[0].time;
  let place = 1;
  const rows = entries.map((entry, i) => {
    if (i && entry.time !== entries[i - 1].time) place = i + 1;
    return { ...entry, place, gap: entry.time - leader };
  });
  return { rows, left };
}

// where a run stands among every attempt with the same car, section by section.
export function places(runs, run, track) {
  if (run.assisted || handling(run) !== physics) return [];
  return sections.map((section) => {
    const { rows } = standings(runs, track, {
      section: section.id, car: vehicleId(run), laps: distance(run), session: section.id === "race" ? eventOf(run) : "",
    });
    const row = rows.find((row) => row.run === run);
    return row && { ...section, place: row.place, of: rows.length, gap: row.gap };
  }).filter(Boolean);
}

// your recorded laps on this circuit, best first. they line up by distance.
export function rivals(runs, run) {
  return runs
    .filter((other) => other !== run && other.recorded && !other.assisted && other.circuit === run.circuit && other.length === run.length)
    .sort((a, b) => official(a, quickest(a)) - official(b, quickest(b)));
}
// the lap to chase: your own faster one in the same car and session.
export const rival = (runs, run) =>
  rivals(runs, run).find((other) => sameEvent(run, other) && official(other, quickest(other)) < official(run, quickest(run)));
