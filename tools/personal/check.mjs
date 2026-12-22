// run against an isolated browser and in-memory driver. no production requests.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "../../.exact/checkout/node_modules/playwright-core/index.mjs";
import { pack, unpack } from "../../deck/archive.js";
import { restore } from "../../deck/sync.js";
import { account, bridge } from "./bridge.mjs";

const temp = mkdtempSync(join(tmpdir(), "racing-sync-"));
const backupPath = join(temp, "first.races");
const port = 18000 + Math.floor(Math.random() * 8000);
const key = crypto.randomUUID();
const base = "http://localhost:" + port;
const run = { id: "local", model: "formula", recorded: false, assisted: false, circuit: "spa", trial: true,
  formula: true, time: 60, length: 7004, date: null, legacy: true };
const online = { ...run, id: "remote", recorded: true, legacy: false, place: 1,
  date: 1234, sectors: Array(6).fill(10), hits: 0, peak: 125 };
const frames = new Float32Array(42);
frames[21] = online.time;
frames[23] = online.length * 2;
const files = new Map([[online.id, Buffer.from(pack(online, frames))]]);
let writes = 0;
let enabled = false;
const driver = {
  check() { if (!enabled) throw Error("Sign in with the expected username and driver number."); },
  runs(id, body) {
    if (!id) return JSON.stringify([...files.values()].map(data => {
      const { model, ...entry } = unpack(Uint8Array.from(data).buffer).run;
      return entry;
    }));
    if (body) {
      assert(!files.has(id));
      files.set(id, body);
      writes++;
    }
    return files.get(id);
  },
};
const server = bridge({ port, key, backupPath, getAccount: () => driver });
server.listen(port, "127.0.0.1");
const browser = await chromium.launch({ channel: "chromium", headless: true });
try {
  const wrong = account({ get: async () => ({
    ok: () => true, json: async () => ({ player: { username: "test", number: 2 } }), dispose() {},
  }) }, "test", 1);
  await assert.rejects(wrong.check(), /driver number/);
  for (const [origin, token] of [[base, "wrong"], ["http://localhost:1234", key]]) {
    const r = await fetch(base + "/_personal/list", {
      method: "POST", headers: { Origin: origin, Authorization: "Bearer " + token },
    });
    assert.equal(r.status, 403);
  }
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const shot = async name => {
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, name + ".png") });
  };
  const wait = text => page.waitForFunction(t => document.querySelector("output").textContent.includes(t), text, { timeout: 5000 });
  page.on("pageerror", error => console.error(error.message));
  await page.goto(base + "/_personal/");
  await wait("private link");
  await shot("pair");
  await page.evaluate(async run => {
    const { raceBook } = await import("/deck/runs.js");
    const book = raceBook();
    if (!await book.save({ run })) throw Error("Fixture could not be stored");
  }, run);
  await page.goto("about:blank");
  await page.goto(base + "/_personal/#" + key);
  await wait("Sign in");
  await shot("wrong");
  assert.equal(writes, 0);
  assert(!page.url().includes(key));
  enabled = true;
  await page.click("button");
  await wait("2 races synced");
  await shot("done");
  const saved = await page.evaluate(async () => {
    const { raceBook } = await import("/deck/runs.js");
    const book = raceBook();
    await book.ready;
    return [book.runs.length, Array.from(await book.read(book.runs.find(r => r.id === "remote")))];
  });
  assert.deepEqual(saved, [2, Array.from(frames)]);
  assert.deepEqual(files.get("local"), Buffer.from(pack(run)));
  assert.equal(await restore({ runs: [], save({ run: actual }) { assert.deepEqual(actual, run); } }, Bun.file(backupPath)), 1);
  await page.setViewportSize({ width: 1200, height: 750 });
  await page.click("button");
  await page.waitForFunction(() => !document.querySelector("button").disabled);
  await shot("wide");
  assert.equal(writes, 1);
  await page.evaluate(async run => {
    const { raceBook } = await import("/deck/runs.js");
    const book = raceBook();
    await book.save({ run: { ...run, id: "road", formula: false, model: "m3" } });
  }, run);
  await page.click("button");
  await wait("Kept 1 local");
  assert.equal(writes, 1);
  files.set("local", Buffer.from(pack({ ...run, time: 50 })));
  await page.click("button");
  await wait("Conflicting result");
  assert.equal(writes, 1);
  console.log("Verified backup, pairing, driver guards, two-way transfer, replay bytes, retries and conflicts.");
} finally {
  await browser.close();
  server.close();
  rmSync(temp, { recursive: true, force: true });
}
