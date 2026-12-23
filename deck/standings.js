import { corners } from "./analysis.js";
import { pace } from "./pace.js";
import { physics } from "./grid.js";
import { vehicleId } from "./models.js";
import { handling, mode, sameEvent } from "./runs.js";
import { lapTime } from "./timing.js";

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
export const quickest = (run) => (official(run, 0) <= official(run, 1) ? 0 : 1);

// a run's best time over one section, and the lap that set it.
export function split(run, section) {
  const { sectors } = run;
  if (section === "race") return { time: run.time, lap: sectors ? quickest(run) : undefined };
  if (!sectors) return;
  const read = section === "lap" ? (lap) => official(run, lap) : (lap) => sectors[3 * lap + Number(section[1]) - 1];
  const lap = read(0) <= read(1) ? 0 : 1;
  return { time: read(lap), lap };
}

// where a section lies on the road, in metres from the timing line.
export function stretch(track, section) {
  const [s1, s2] = track.sectors;
  return { s1: [0, s1], s2: [s1, s2], s3: [s2, track.length] }[section] ?? [0, track.length];
}
export function turnsIn(track, section) {
  const [from, to] = stretch(track, section);
  return corners(track).filter(({ s }) => s >= from && s < to);
}

export function target(circuit, model) {
  const sectors = pace[circuit][model];
  return { circuit, model, formula: model === "formula", reference: true, sectors, time: sectors.reduce((a, b) => a + b) };
}

// recoveries straighten the car for free and an older car had other tyres, so
// neither can hold a place. both are counted, so nothing disappears silently.
export function standings(runs, track, { section, car = "", session = "" }) {
  const left = { assisted: 0, earlier: 0 };
  let entries = [];
  for (const run of runs) {
    const model = vehicleId(run);
    if (run.circuit !== track.key || (car && car !== model) || (session && session !== mode(run))) continue;
    if (run.assisted) left.assisted++;
    else if (handling(run) !== physics || run.length !== track.length) left.earlier++;
    else {
      const best = split(run, section);
      if (best) entries.push({ run, model, ...best });
    }
  }
  // the full board has one line per car. a single car shows every attempt.
  if (!car) {
    const best = new Map();
    for (const entry of entries) if (!(best.get(entry.model)?.time <= entry.time)) best.set(entry.model, entry);
    entries = [...best.values()];
  }
  for (const model of car ? [car] : Object.keys(pace[track.key])) {
    entries.push({ model, reference: true, ...split(target(track.key, model), section) });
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

// one run against every attempt with the same car, section by section.
export function places(runs, run, track) {
  if (run.assisted || handling(run) !== physics) return [];
  return sections.map(({ id, label, title }) => {
    const { rows } = standings(runs, track, { section: id, car: vehicleId(run) });
    const row = rows.find((row) => row.run === run);
    return { id, label, title, place: row.place, of: rows.length, gap: row.gap };
  });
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
