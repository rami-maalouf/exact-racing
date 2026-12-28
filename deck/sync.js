import { raceBook } from "./runs.js";
import { pack, unpack, summary, maxRunBytes } from "./archive.js";
import { estimatedGhost, playback } from "./recording.js";

export async function profile() {
  if (!document.querySelector('meta[name="race-services"]')) return null;
  try {
    const response = await fetch("/api/driver", { cache: "no-store", signal: AbortSignal.timeout(4500) });
    if (response.ok) return await response.json();
  } catch {}
  return null;
}

// a verified driver has a separate local database. never merge another
// account's local saves, even if the browser changes login between requests.
export function driverBook(circuits, number, changed) {
  const local = raceBook(circuits, number);
  const remote = new Set();
  const runs = local.runs;
  const book = {
    ...local, read, save, sync, merge, message: "Checking backup…",
    backed: (run) => remote.has(run.id),
    temporary: (run) => !remote.has(run.id) && local.temporary(run),
  };
  let work, dirty;

  async function request(path, body) {
    const response = await fetch("/api/runs" + path, {
      method: body ? "PUT" : "GET",
      headers: { "X-Driver-Number": String(number), ...(body && { "Content-Type": "application/octet-stream" }) },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw Object.assign(new Error("Backup unavailable"), { status: response.status });
    return response;
  }

  async function read(run) {
    const frames = await local.read(run);
    if (frames || !run.recorded) return frames;
    const response = await request("/" + run.id);
    const saved = unpack(await response.arrayBuffer());
    if (saved.run.id !== run.id) throw Error("Unexpected recording");
    playback(run, saved.frames);
    await local.cache(saved);
    return saved.frames;
  }

  function status(message) {
    book.message = message;
    changed();
  }

  async function upload() {
    do {
      dirty = false;
      for (const run of runs.slice()) {
        if (remote.has(run.id)) continue;
        const frames = await local.read(run);
        if (run.recorded && !frames) throw Error("Local recording unavailable");
        if (frames?.byteLength > maxRunBytes - 2052) continue;
        await request("/" + run.id, pack(run, frames));
        remote.add(run.id);
        changed();
      }
    } while (dirty);
  }

  async function reconcile(refresh) {
    await local.ready;
    status("Syncing races…");
    try {
      if (refresh) {
        const entries = await (await request("")).json();
        const known = new Set(runs.map((r) => r.id));
        for (const entry of entries) {
          const run = summary(entry);
          remote.add(run.id);
          if (!known.has(run.id)) runs.push(run);
        }
        runs.sort((a, b) => b.date - a.date);
        changed();
      }
      await upload();
      status(runs.every(book.backed) ? "All races backed up" : "Large replays kept on this device");
    } catch (error) {
      status(
        [401, 409].includes(error.status) ? "Account changed. Sign in again." :
        error.status === 507 ? "Backup full. New races stay on this device." :
        "Backup paused. Retry when connected.",
      );
    }
  }

  function sync(refresh = true) {
    dirty = true;
    if (!work) work = reconcile(refresh).finally(() => { work = null; });
    return work;
  }

  async function save(result) {
    const stored = await local.save(result);
    sync(false);
    return stored;
  }

  async function merge(guest) {
    await Promise.all([local.ready, guest.ready, work]);
    const known = new Set(runs.map((r) => r.id));
    for (const run of guest.runs) {
      if (known.has(run.id)) continue;
      const frames = await guest.read(run);
      if (run.recorded && !frames) throw Error("Guest recording unavailable");
      await local.save({ run, frames });
      known.add(run.id);
    }
    runs.sort((a, b) => b.date - a.date);
    await sync();
  }

  return book;
}

// moving between localhost and the public domain requires an explicit transfer.
// files contain only the selected profile's results and replays, never cookies.
export async function backup(book) {
  const parts = ["EXACT-RACES/1\n"];
  for (const run of book.runs) {
    const ghost = !run.recorded && !run.online && await book.readGhost?.(run);
    const data = pack(run, await book.read(run), ghost);
    const size = new DataView(new ArrayBuffer(4));
    size.setUint32(0, data.byteLength, true);
    parts.push(size.buffer, data);
  }
  return new Blob(parts, { type: "application/octet-stream" });
}

export async function restore(book, file) {
  const header = "EXACT-RACES/1\n";
  if (await file.slice(0, header.length).text() !== header) throw Error("Unknown file");
  const known = new Map(book.runs.map((r) => [r.id, r]));
  let added = 0;
  for (let at = header.length; at < file.size;) {
    const bytes = new DataView(await file.slice(at, at + 4).arrayBuffer()).getUint32(0, true);
    at += 4;
    if (!bytes || bytes > 32 * 1024 * 1024 || at + bytes > file.size) throw Error("Invalid recording size");
    const { run, frames, ghost } = unpack(await file.slice(at, at + bytes).arrayBuffer());
    at += bytes;
    const existing = known.get(run.id);
    if (ghost) estimatedGhost(run, ghost);
    if (!existing) {
      if (run.recorded) playback(run, frames);
      await book.save({ run, frames });
      known.set(run.id, run);
      added++;
    }
    if (ghost && (!existing || JSON.stringify(summary(existing)) === JSON.stringify(run)) && !await book.readGhost(run)) {
      await book.saveGhost(run, ghost);
    }
  }
  book.runs.sort((a, b) => b.date - a.date);
  return added;
}
