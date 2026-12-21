// optional offline analysis of historical qualifying sessions. no data or
// network access is required by the game, its build or the driving tests.
import { join } from "node:path";
import assert from "node:assert/strict";

const groups = {
  calibration: [9908, 9951, 9959, 10010],
  validation: [9835, 9994],
};

async function read(session, car) {
  const name = car ? session + "-" + car : "laps-" + session;
  const local = process.argv[2];
  if (local) return Bun.file(join(local, name + ".json")).json();
  const endpoint = car ? "car_data" : "laps";
  const query = "session_key=" + session + (car ? "&driver_number=" + car : "");
  const response = await fetch("https://api.openf1.org/v1/" + endpoint + "?" + query, {
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw Error("OpenF1 " + name + " returned " + response.status);
  return response.json();
}

function fastLaps(laps, car) {
  const timed = laps.filter(
    (l) => l.driver_number === car && l.date_start && l.lap_duration > 0 && !l.is_pit_out_lap,
  );
  const fastest = Math.min(...timed.map((l) => l.lap_duration));
  return timed
    .filter((l) => l.lap_duration <= 1.03 * fastest)
    .map((l) => {
      const start = Date.parse(l.date_start) / 1000;
      return [start, start + l.lap_duration];
    });
}

function runs(rows, laps, braking) {
  const events = [];
  let samples = [];
  function finish() {
    if (samples.length >= 5 && laps.some(([start, end]) => samples[0].t >= start && samples.at(-1).t < end)) {
      events.push(samples);
    }
    samples = [];
  }
  for (const row of rows) {
    const t = Date.parse(row.date) / 1000;
    const last = samples.at(-1);
    if (last && (t <= last.t || t - last.t > 0.5 || (braking ? row.speed >= last.v : row.speed <= last.v))) {
      finish();
    }
    // the brake channel is a switch. a value of 100 does not tell us pedal force.
    // our car has a fixed rear wing. exclude open or unknown drs states on acceleration.
    const active = braking
      ? row.brake === 100 && row.throttle <= 3
      : row.brake === 0 && row.throttle >= 97 && [0, 1, 8].includes(row.drs);
    if (active && row.speed > 0) {
      samples.push({ t, v: row.speed });
    } else finish();
  }
  finish();
  return events;
}

// interpolate crossings, integrating only the section within the speed band.
function measure(samples, from, to) {
  const clip = (v) => Math.max(Math.min(from, to), Math.min(v, Math.max(from, to)));
  let seconds = 0,
    metres = 0;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1],
      b = samples[i];
    const v0 = clip(a.v),
      v1 = clip(b.v);
    if (v0 === v1) continue;
    const dt = ((v0 - v1) / (a.v - b.v)) * (b.t - a.t);
    seconds += dt;
    metres += (dt * (v0 + v1)) / 7.2;
  }
  return { seconds, metres };
}

function quantile(values, fraction) {
  const sorted = values.toSorted((a, b) => a - b);
  const x = (sorted.length - 1) * fraction;
  const i = Math.floor(x);
  return sorted[i] + (x - i) * (sorted[Math.ceil(x)] - sorted[i]);
}

for (const [label, sessions] of Object.entries(groups)) {
  const stops = [],
    pulls = [];
  for (const session of sessions) {
    const laps = await read(session);
    for (const car of [1, 4, 63]) {
      const rows = await read(session, car);
      assert.ok(rows.length && rows.every((r) => r.session_key === session && r.driver_number === car));
      const intervals = fastLaps(laps, car);
      stops.push(...runs(rows, intervals, true));
      pulls.push(...runs(rows, intervals, false));
    }
  }
  const hardBraking = stops.filter((s) => s[0].v >= 280 && s.at(-1).v <= 120);
  console.log(label, sessions);
  for (const [from, to] of [
    [260, 140],
    [280, 120],
    [150, 250],
    [200, 280],
  ]) {
    const events = from > to ? hardBraking : pulls.filter((s) => s[0].v <= from && s.at(-1).v >= to);
    assert.ok(events.length);
    const results = events.map((s) => measure(s, from, to));
    const times = results.map((r) => r.seconds);
    console.log(
      from,
      "to",
      to,
      "km/h",
      events.length,
      "events",
      "time quartiles (s)",
      [0.25, 0.5, 0.75].map((q) => quantile(times, q).toFixed(3)),
      "median distance (m)",
      quantile(
        results.map((r) => r.metres),
        0.5,
      ).toFixed(2),
    );
  }
}
