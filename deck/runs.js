import { physics } from "./grid.js";
import { vehicleId, vehicles } from "./models.js";

// keep the lightweight classification separate from the much larger drives.
// a single transaction commits both, so a result never points at a partial file.
function openDatabase(number) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(number ? "exact-racing-driver-" + number : "exact-racing", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("runs", { keyPath: "id" });
      request.result.createObjectStore("drives");
    };
    request.onerror = request.onblocked = () => reject(new Error("Race history unavailable"));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

function transaction(db, write, perform) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["runs", "drives"], write ? "readwrite" : "readonly");
    tx.onabort = () => reject(tx.error);
    try {
      const request = perform(tx.objectStore("runs"), tx.objectStore("drives"));
      tx.oncomplete = () => resolve(request?.result);
    } catch (error) {
      tx.abort();
      reject(error);
    }
  });
}

// a time only means something beside others set with the same car behaviour.
// runs from before the four tyre model have no number.
export const handling = (run) => run.physics ?? 1;
export const mode = (run) => (run.online ? "Multiplayer" : run.trial ? "Time trial" : "Race");
export const sameEvent = (a, b) =>
  (a.laps ?? 2) === (b.laps ?? 2) && handling(a) === handling(b) && a.circuit === b.circuit && vehicleId(a) === vehicleId(b) && a.trial === b.trial && !!a.online === !!b.online;

// the last on a grid of twenty has a longer way to the finish than the first, so each place on the grid has its own best
// time. before there was a choice, every race began on place 4.
const usualStart = 4;
export const startOf = (run) => (run.trial || run.online ? 0 : run.start ?? usualStart);

export function recordKey(circuit, event) {
  const model = vehicleId(event);
  const id = model === "formula" ? 1 : model === "vector" ? 0 : model;
  const layout = circuit === "aurelia" ? "aurelia2" : circuit;
  const version = handling(event) === 1 ? "" : ":v" + handling(event);
  const start = startOf(event);
  const place = start && start !== usualStart ? ":p" + start : "";
  const distance = event.laps && event.laps !== 2 ? ":laps" + event.laps : "";
  return "exact-racing:" + layout + ":" + id + ":" + Number(event.trial) + version + place + distance;
}

export function savedTime(circuit, options) {
  try {
    const seconds = Number(localStorage.getItem(recordKey(circuit, options)));
    if (Number.isFinite(seconds) && seconds > 0) return seconds;
  } catch {}
  return 0;
}

// preserve old personal bests before the next improvement overwrites the
// single number. the old format had no date, classification or car poses.
function oldRecords(circuits, runs) {
  const records = [];
  for (const track of circuits) {
    for (const { id: model } of vehicles) {
      for (let version = 1; version <= physics; version++) for (const trial of [true, false]) {
        const event = { circuit: track.key, formula: model === "formula", model, trial, length: track.length, ...(version > 1 && { physics: version }) };
        const time = savedTime(track.key, event);
        if (!time || runs.some((run) => sameEvent(run, event) && run.time === time)) continue;
        const id = recordKey(track.key, event) + ":" + time;
        records.push({ ...event, id, time, date: null, legacy: true, assisted: false, recorded: false });
      }
    }
  }
  return records;
}

export function bestRun(runs, event, recordedOnly = true) {
  let best;
  for (const run of runs) {
    if (
      !run.assisted &&
      (!recordedOnly || run.recorded) &&
      sameEvent(run, event) &&
      startOf(run) === startOf(event) &&
      run.length === event.length &&
      (!best || run.time < best.time)
    )
      best = run;
  }
  return best;
}

export function raceBook(circuits = [], number = null) {
  const runs = [];
  const pending = new Map();
  let db;
  const ready = openDatabase(number)
    .then(async (database) => {
      const saved = await transaction(database, false, (results) => results.getAll());
      const records = number ? [] : oldRecords(circuits, saved);
      if (records.length) {
        await transaction(database, true, (results) => {
          for (const record of records) results.put(record);
        }).catch(() => {
          for (const record of records) pending.set(record.id, null);
        });
        runs.push(...records);
      }
      for (const run of saved) if (!pending.has(run.id)) runs.push(run);
      runs.sort((a, b) => b.date - a.date);
      db = database;
    })
    .catch(() => {
      // private browsing or a denied storage permission can leave only this tab.
    });

  async function cache({ run, frames }) {
    if (!db) return false;
    try {
      await transaction(db, true, (results, drives) => {
        results.put(run);
        if (frames) drives.put(frames, run.id);
      });
      pending.delete(run.id);
      return true;
    } catch {
      // retain the result for retries even when disk space runs out.
      return false;
    }
  }

  async function save(result) {
    runs.unshift(result.run);
    pending.set(result.run.id, result.frames);
    await ready;
    return cache(result);
  }

  async function read(run) {
    if (pending.has(run.id)) return pending.get(run.id);
    if (db && run.recorded) return transaction(db, false, (_, drives) => drives.get(run.id));
  }

  // estimates travel in local backups, separately from the original account results and recordings.
  const ghosts = new Map();
  async function readGhost(run) {
    if (ghosts.has(run.id)) return ghosts.get(run.id);
    if (db) return transaction(db, false, (_, drives) => drives.get(["ghost", run.id]));
  }
  async function saveGhost(run, frames) {
    if (db) await transaction(db, true, (_, drives) => drives.put(frames, ["ghost", run.id]));
    else ghosts.set(run.id, frames);
  }

  return { runs, ready, save, read, readGhost, saveGhost, cache, number, temporary: (run) => pending.has(run.id), available: () => !!db };
}
