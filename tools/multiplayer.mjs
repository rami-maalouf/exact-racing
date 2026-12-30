// two independent browsers, ordinary pad input, the public game and a real
// room. no clock jumps, packets from a fake server or writes to car state.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { selectedCar } from "../deck/models.js";
import { connectGamepad } from "./gamepad.mjs";
import { signIn } from "./login.mjs";

const base = new URL(process.argv[2] || "http://127.0.0.1:8795/");
const member = process.env.MEMBER === "1";
const voice = process.env.VOICE === "1";
if (voice) assert(["localhost", "127.0.0.1"].includes(base.hostname));
const browser = await chromium.launch({ channel: "chromium", headless: true,
  args: voice ? ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--mute-audio"] : [] });
const errors = [];
const room = (page, action) => page.click('[data-room="' + action + '"]');
const click = (page, panel, action) => page.click("#" + panel + ' [data-action="' + action + '"]');
const shot = async (page, name) => {
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, name + ".jpg"), quality: 91 });
};
const read = page => page.evaluate(async () => (await import("/deck/racing.js")).telemetry());
const log = page => page.evaluate(async () => {
  const { raceBook } = await import("/deck/runs.js");
  const { playback } = await import("/deck/recording.js");
  const player = (await (await fetch("/api/driver")).json()).player;
  const book = raceBook([], player?.number);
  await book.ready;
  const run = book.runs.find(r => r.online);
  if (!run) throw Error("No multiplayer result");
  const frames = await book.read(run);
  return { run, order: playback(run, frames).at(50).cars.map(c => c.slot) };
});

async function open(url, mobile = false) {
  const page = await browser.newPage(mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true }
    : { viewport: { width: 1280, height: 800 } });
  await connectGamepad(page);
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(20000);
  // the local copy of the hosting needs its time for all files when the machine is full.
  page.setDefaultNavigationTimeout(60000);
  await page.goto(url.href);
  await page.waitForSelector("#garage", { timeout: 45000 });
  return page;
}

// test driver for the stock gamepad, similar to the drive in tools/driver.
// the second driver delays the launch to keep the racing lines clear.
async function race(page, index) {
  const summary = await page.evaluate(async i => {
    const { telemetry } = await import("/deck/racing.js");
    const { surveyed } = await import("/deck/track.js");
    const track = await surveyed(telemetry().circuit);
    const clamp = n => Math.max(-1, Math.min(1, n));
    // interpolate the four-metre panels and keep checking the limit under
    // the car. a panel beyond the apex can already be asking for throttle.
    function target(guide, at) {
      const index = guide.findIndex(row => row[0] >= at);
      if (index <= 0) return guide.at(index)[2];
      const [s, , speed] = guide[index - 1];
      const [end, , limit] = guide[index];
      return speed + (limit - speed) * (at - s) / (end - s);
    }
    let fast = 0, out = 0, ticks = 0, brakes = 0;
    // the longest time in which the driver saw nothing new. a full machine can stop both pages for seconds.
    let blind = 0, seen = 0;
    const start = performance.now();
    while (true) {
      const s = telemetry();
      blind = Math.max(blind, s.time - seen);
      seen = s.time;
      if (performance.now() - start > track.length * 106 + 30000) throw Error("Race took too long");
      if (s.phase === "finished") {
        window.samplePad([0, 0]);
        return { time: s.time, place: s.place, slot: s.slot, hits: s.cars[0].hits,
          sectors: s.sectors, retired: !!s.retired, fast, out, ticks, brakes, blind };
      }
      if (!s.online || s.paused) throw Error("Lost live race");
      if (s.time >= i * 3) {
        const c = s.cars[0];
        const v = Math.max(c.speed, 8);
        const look = c.s + Math.max(10, v * 0.33);
        const [at, offset] = s.guide.find(p => p[0] >= look) ?? s.guide.at(-1);
        const t = track.at(at);
        const here = track.at(c.s);
        const aim = offset * 0.84;
        const dx = t.x + Math.cos(t.h) * aim - here.x - Math.cos(here.h) * c.offset;
        const dz = t.z + Math.sin(t.h) * aim - here.z - Math.sin(here.h) * c.offset;
        const angle = Math.atan2(dx, -dz) - c.h - Math.atan2(c.lateral, v);
        const yaw = 2 * v * Math.sin(angle) / Math.hypot(dx, dz);
        const desired = yaw + 0.1 * Math.max(-0.65, Math.min(0.65, yaw));
        const demand = desired + 0.25 * (desired - c.yaw);
        const pace = i ? 0.79 : 0.86;
        const approach = target(s.guide, c.s + v * 0.36) * pace;
        const speed = Math.min(approach, target(s.guide, c.s) * pace + 0.6);
        const stick = demand * (s.formula ? 1.1 : 1.5) + 0.16 * Math.sign(demand);
        window.samplePad([clamp(stick), clamp((speed - c.speed) * 0.32)]);
        ticks++;
        fast = Math.max(fast, c.speed);
        out = Math.max(out, Math.abs(c.offset) - here.half);
        if (c.brake > 0.1) brakes++;
      }
      await new Promise(resolve => setTimeout(resolve, 28));
    }
  }, index);
  await page.waitForSelector("#finish");
  await page.waitForFunction(() => /saved/i.test(document.querySelector(".save-state").textContent));
  console.log("finish", JSON.stringify(summary));
  assert.equal(summary.slot, index);
  assert.equal(summary.retired, false);
  assert.equal(summary.sectors.length, 6);
  assert(summary.fast > 30 && summary.brakes);
  // whoever sees nothing for a third of a second leaves the road, and that says nothing about the game.
  assert(summary.out < 1 || summary.blind > 0.3);
  const saved = await log(page);
  assert.equal(saved.run.place, summary.place);
  assert.equal(saved.run.time, summary.time);
  assert.equal(saved.run.drivers, 2);
  assert.equal(saved.run.hits, summary.hits);
  assert.equal(saved.run.slot, index);
  assert(saved.run.recorded);
  assert.deepEqual(saved.order, [index, 1 - index]);
  return summary;
}

try {
  const a = await open(base);
  if (member) {
    const handle = "Racer_" + crypto.randomUUID().slice(0, 8);
    await signIn(a, handle);
    await a.fill("#handle", handle);
    await a.click("#account button[type=submit]");
    await a.waitForSelector("#account form", { state: "hidden" });
    await a.click("[data-profile=close]");
    await a.goto(base.href);
    await a.waitForSelector("#garage");
  }
  await shot(a, "garage");
  await click(a, "garage", "online");
  await room(a, "host");
  await a.waitForSelector(".invite strong");
  const code = await a.textContent(".invite strong");
  assert.match(code, /^[A-HJ-NP-Z2-9]{7}$/);
  await shot(a, "host");
  const b = await open(new URL("/#join-" + code, base), true);
  await b.waitForSelector(".lobby");
  const pages = [a, b];
  const names = p => p.locator(".roster .own strong").first().textContent();
  assert.notEqual(await names(a), await names(b));
  if (member) assert.match(await names(a), /^Racer_/);
  assert.match(await names(b), /^Guest /);
  if (voice) {
    for (const p of pages) {
      await p.click("#multiplayer .voice-control");
      await p.click("#voice-chat .primary");
      await p.waitForSelector('#voice-chat[data-voice="open"]');
      await p.click("#voice-chat .round");
    }
    await b.keyboard.press(".");
  }
  await room(a, "ready");
  await b.waitForSelector(".lobby .prepared");
  await shot(b, "joined");
  await room(b, "ready");
  await Promise.all(pages.map(p => p.waitForSelector("#hud")));
  const grid = await Promise.all(pages.map(read));
  assert.deepEqual(grid.map(s => s.slot), [0, 1]);
  assert.equal(grid[0].circuit, grid[1].circuit);
  assert.equal(grid[0].formula, grid[1].formula);
  const model = selectedCar(base.searchParams.get("car"));
  assert.deepEqual(grid.map(s => s.model), [model, model]);
  assert.equal(grid[1].formula, model === "formula");
  assert.equal(grid[0].cars[0].s, grid[1].cars[1].s);
  console.log("on grid", grid[0].circuit, grid[0].model);
  await shot(b, "grid");
  if (voice) {
    await a.waitForSelector("#target");
    await a.keyboard.press("Escape");
    await a.click("#pause .voice-control");
    await a.click("#voice-chat .round");
    // send the key before the first resumed frame, while the race menu is still visible.
    await a.evaluate(() => {
      document.querySelector('#pause [data-action="pause"]').click();
      window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyQ", key: "q" }));
    });
    await a.waitForSelector('#hud .voice-control[data-voice="open"]');
    await a.waitForFunction(() => document.querySelector("#target").hidden, null, { timeout: 2500 });
    await shot(a, "voice-rear");
    await a.keyboard.up("q");
    await a.waitForSelector("#target");
  }
  const finishes = pages.map(race);
  await a.waitForFunction(() => +document.querySelector("#speed").textContent > 100);
  await shot(a, "race");
  await shot(b, "phone");
  const results = await Promise.all(finishes);
  assert.deepEqual(results.map(s => s.place), [1, 2]);
  for (const p of pages) await p.waitForSelector("#finish .primary:enabled");
  if (voice) {
    await a.waitForSelector('#finish .voice-control[data-voice="open"]');
    await b.waitForSelector('#finish .voice-control[data-voice="closed"]');
  }
  const classification = p => p.locator("#classification small").allTextContents();
  assert.deepEqual(await classification(a), await classification(b));
  await shot(a, "results");
  await shot(b, "mobile-results");
  await click(a, "finish", "telemetry");
  await b.tap('#finish [data-action="telemetry"]');
  for (const p of pages) {
    await p.waitForSelector("#telemetry[open] .board:not(.waiting)");
    const times = await p.locator("#finish tbody td:last-child span").allTextContents();
    assert.deepEqual(await p.locator('#telemetry [data-pick="lap"] [label="This run"] option').allTextContents(),
      times.map((time, i) => `Lap ${i + 1} · ${time}`));
    await shot(p, p === a ? "telemetry" : "mobile-telemetry");
    await p.click('[data-scope="close"]');
  }
  if (member) {
    await a.waitForFunction(() => document.querySelector(".save-state").textContent === "Saved to your account");
    const fresh = await open(new URL("/", base));
    await fresh.context().addCookies((await a.context().cookies()).filter(c => c.name.includes("six-player.session_token")));
    await click(fresh, "garage", "account");
    await fresh.click('[data-profile="signin"]');
    await fresh.waitForSelector("#account[open] .member");
    await fresh.waitForFunction(() => document.querySelector(".sync-info span").textContent === "All races backed up");
    await fresh.click("[data-profile=close]");
    await click(fresh, "garage", "history");
    await fresh.click('[data-log="review"]');
    await fresh.waitForSelector("#replay");
    await shot(fresh, "restored-replay");
    assert.equal((await log(fresh)).run.time, results[0].time);
    await fresh.context().close();
  }
  await b.reload();
  await b.waitForSelector("#finish");
  if (voice) await b.waitForSelector('#finish .voice-control[data-voice="off"]');
  await b.waitForFunction(() => /saved/i.test(document.querySelector(".save-state").textContent));
  assert((await log(b)).run.recorded, "a reconnect lost the original replay");
  await click(a, "finish", "restart");
  await b.waitForSelector("#classification .prepared");
  await a.keyboard.press("t");
  await a.waitForSelector("#telemetry[open]");
  await click(b, "finish", "restart");
  await a.waitForSelector("#hud");
  assert.equal(await a.isVisible("#telemetry"), false, "a rematch must close the previous race's telemetry");
  if (voice) await a.waitForSelector('#hud .voice-control[data-voice="open"]');
  await a.keyboard.down("w");
  await a.waitForFunction(() => +document.querySelector("#speed").textContent > 35);
  await a.keyboard.up("w");
  assert((await read(b)).cars[1].speed > 6);
  for (const p of pages) {
    await click(p, "hud", "pause");
    await click(p, "pause", "menu");
    await p.waitForSelector("#garage");
    await p.reload();
    await p.waitForSelector("#garage");
    await click(p, "garage", "history");
    await p.selectOption('#history [aria-label="Session"]', "Multiplayer");
    assert.equal(await p.locator(".run-list button").count(), 1);
    await p.click('[data-run="0"]');
    await shot(p, p === a ? "history" : "mobile-history");
    await p.click('[data-log="review"]');
    await p.waitForSelector("#replay");
    await p.keyboard.press("ArrowRight");
    await p.waitForTimeout(250);
    assert.match(await p.textContent(".readout span"), /\/ 2/);
    await shot(p, p === a ? "replay" : "mobile-replay");
  }
  assert.deepEqual(errors, []);
  console.log("Invite, race, classification, telemetry, rematch, reload, history and both replays passed");
} catch (error) {
  console.log("Page errors", errors);
  for (const [i, context] of browser.contexts().entries()) {
    const p = context.pages()[0];
    if (p) {
      await shot(p, "failure-" + i).catch(() => {});
      const s = await read(p).catch(() => null);
      console.log(i, s?.phase, s?.time, s?.cars[0]);
    }
  }
  throw error;
} finally {
  await browser.close();
}
