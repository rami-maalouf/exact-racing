import { pack, summary, unpack, maxRunBytes } from "/deck/archive.js";
import { backup } from "/deck/sync.js";
import { vehicleId } from "/deck/models.js";
import { playback } from "/deck/recording.js";

const status = document.querySelector("output");
const button = document.querySelector("button");
const key = location.hash.slice(1);
history.replaceState(null, "", location.pathname);
window.addEventListener("hashchange", () => { if (location.hash) location.reload(); });
let snapshot = false;
let busy = false;

async function request(path, body) {
  const response = await fetch("./" + path, {
    method: "POST", body, headers: { Authorization: "Bearer " + key }, redirect: "error",
  });
  if (!response.ok) throw Error(await response.text() || "Reopen the private pairing link.");
  return response;
}

// older catalogs omit model. only the original two classes have an unambiguous mapping.
const canonical = run => summary({ ...run, model: vehicleId(run) });
function same(a, b) {
  if (JSON.stringify(canonical(a)) !== JSON.stringify(canonical(b)))
    throw Error("Conflicting result. Both copies kept.");
}

// use one connection for the life of the tab. add, never replace a local result.
function openBook() {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("exact-racing", 1);
    open.onupgradeneeded = () => open.transaction.abort();
    open.onerror = () => reject(Error("Visit the local game in this browser first."));
    open.onsuccess = () => {
      const db = open.result;
      db.onversionchange = () => db.close();
      function transaction(mode, work) {
        return new Promise((done, fail) => {
          const tx = db.transaction(["runs", "drives"], mode);
          tx.onabort = () => fail(Error("Local storage unavailable or race already saved. Retry sync."));
          const result = work(tx.objectStore("runs"), tx.objectStore("drives"));
          tx.oncomplete = () => done(result?.result);
        });
      }
      resolve({
        all: () => transaction("readonly", runs => runs.getAll()),
        read: run => run.recorded ? transaction("readonly", (_, drives) => drives.get(run.id)) : null,
        save: ({ run, frames }) => transaction("readwrite", (runs, drives) => {
          runs.add(run);
          if (frames) drives.add(frames, run.id);
        }),
      });
    };
  });
}

// compare each shared replay once. the account stores immutable records by id.
const verified = new Set();
async function download(run) {
  const saved = unpack(await (await request("read/" + run.id)).arrayBuffer());
  same(run, saved.run);
  if (saved.frames) playback(run, saved.frames);
  return saved;
}

let book;
async function cycle() {
  if (busy || !key) return;
  busy = true;
  button.disabled = true;
  try {
    book ??= await openBook();
    book.runs = await book.all();
    if (!snapshot) {
      await request("snapshot", await backup(book));
      snapshot = true;
    }
    const entries = await (await request("list")).json();
    const local = new Map(book.runs.map(run => [run.id, run]));
    const remote = new Map(entries.map(summary).map(run => [run.id, run]));
    for (const run of remote.values()) {
      if (!local.has(run.id)) continue;
      same(run, local.get(run.id));
      if (run.recorded && !verified.has(run.id)) {
        const frames = await book.read(run);
        const saved = await download(run);
        if (!frames || frames.length !== saved.frames.length ||
            !frames.every((value, i) => Object.is(value, saved.frames[i])))
          throw Error("Conflicting replay. Both copies kept.");
        verified.add(run.id);
      }
    }

    let held = 0;
    for (const run of local.values()) {
      if (remote.has(run.id)) continue;
      if (!["vector", "formula"].includes(vehicleId(run))) {
        held++;
        continue;
      }
      const frames = await book.read(run);
      if (run.recorded) playback(run, frames);
      const data = pack(run, frames);
      if (data.byteLength > maxRunBytes) throw Error("Replay exceeds the 8 MiB account limit.");
      await request("add/" + run.id, data);
      verified.add(run.id);
    }
    for (const run of remote.values()) {
      if (local.has(run.id)) continue;
      await book.save(await download(run));
      verified.add(run.id);
    }
    const count = new Set([...local.keys(), ...remote.keys()]).size - held;
    status.textContent = count + (count === 1 ? " race" : " races") + " synced at " + new Date().toLocaleTimeString() +
      (held ? ". Kept " + held + " local for newer car models." : "");
  } catch (error) {
    status.textContent = error.message;
  } finally {
    busy = false;
    button.disabled = false;
  }
}

if (key) {
  button.onclick = cycle;
  window.addEventListener("online", cycle);
  window.addEventListener("focus", cycle);
  setInterval(cycle, 60000);
  cycle();
} else {
  status.textContent = "Open the private link from your development server.";
  button.hidden = true;
}
