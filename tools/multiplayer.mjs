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
const browser = await chromium.launch({ channel: "chromium", headless: true });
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
  await page.goto(url.href);
  await page.waitForSelector("#garage", { timeout: 45000 });
  return page;
}

// test driver for the stock gamepad, similar to the drive in tools/driver.
// the second driver delays the launch to keep the racing lines clear.
async function race(page, index) {
  const summary = await page.evaluate(async i => {
    const { telemetry } = await import("/deck/racing.js");
    const { circuit } = await import("/deck/track.js");
    const track = circuit(telemetry().circuit);
    const gp = !!track.corners.length;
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
    const start = performance.now();
    while (true) {
      const s = telemetry();
      if (performance.now() - start > track.length * 106 + 30000) throw Error("Race took too long");
      if (s.phase === "finished") {
        window.samplePad([0, 0]);
        return { time: s.time, place: s.place, slot: s.slot, hits: s.cars[0].hits,
          sectors: s.sectors, retired: !!s.retired, fast, out, ticks, brakes };
      }
      if (!s.online || s.paused) throw Error("Lost live race");
      if (s.time >= i * 3) {
        const c = s.cars[0];
        const v = Math.max(c.speed, 8);
        const look = c.s + Math.max(10, v * (gp ? 0.33 : 0.68));
        const [at, offset] = s.guide.find(p => p[0] >= look) ?? s.guide.at(-1);
        const t = track.at(at);
        const here = track.at(c.s);
        const aim = offset * (gp ? 0.84 : 0.6);
        const dx = t.x + Math.cos(t.h) * aim - here.x - Math.cos(here.h) * c.offset;
        const dz = t.z + Math.sin(t.h) * aim - here.z - Math.sin(here.h) * c.offset;
        const angle = Math.atan2(dx, -dz) - c.h - Math.atan2(c.lateral, v);
        const yaw = 2 * v * Math.sin(angle) / Math.hypot(dx, dz);
        const desired = gp ? yaw + 0.1 * Math.max(-0.65, Math.min(0.65, yaw)) : yaw;
        const demand = desired + 0.25 * (desired - c.yaw);
        const pace = i ? 0.79 : 0.86;
        const approach = target(s.guide, c.s + v * (gp ? 0.36 : 0.29)) * pace;
        const speed = Math.min(approach, target(s.guide, c.s) * pace + 0.6);
        const stick = demand * (s.formula ? 1.1 : 1.5) + 0.16 * Math.sign(demand);
        window.samplePad([clamp(stick), clamp((speed - c.speed) * 0.32)]);
        ticks++;
        fast = Math.max(fast, c.speed);
        out = Math.max(out, Math.abs(c.offset) - here.half);
        if (c.brake > 0.1) brakes++;
      }
      await new Promise(resolve => setTimeout(resolve, gp ? 28 : 51));
    }
  }, index);
  await page.waitForSelector("#finish");
  await page.waitForFunction(() => /saved/i.test(document.querySelector(".save-state").textContent));
  console.log("finish", JSON.stringify(summary));
  assert.equal(summary.slot, index);
  assert.equal(summary.retired, false);
  assert.equal(summary.sectors.length, 6);
  assert(summary.fast > 30 && summary.brakes && summary.out < 1);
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
  const finishes = pages.map(race);
  await a.waitForFunction(() => +document.querySelector("#speed").textContent > 100);
  await shot(a, "race");
  await shot(b, "phone");
  const results = await Promise.all(finishes);
  assert.deepEqual(results.map(s => s.place), [1, 2]);
  for (const p of pages) await p.waitForSelector("#finish .primary:enabled");
  await a.waitForSelector("#finish .primary[data-pad-focus]");
  const classification = p => p.locator("#classification small").allTextContents();
  assert.deepEqual(await classification(a), await classification(b));
  await shot(a, "results");
  await shot(b, "mobile-results");
  // both drivers get their own analysis and places while the room stays open.
  for (const p of pages) {
    await p.waitForSelector("#finish .debrief:not(.waiting)");
    assert.equal(await p.locator("#finish .places button").count(), 5);
    await p.keyboard.press("t");
    await p.waitForFunction(() => document.querySelector("#telemetry").open && /\d/.test(document.querySelector("#telemetry .verdict strong").textContent));
    await shot(p, p === a ? "telemetry" : "mobile-telemetry");
    await p.keyboard.press("Escape");
    await p.click('#finish .places [data-section="s3"]');
    await p.selectOption('#leaderboard [data-pick="session"]', "Multiplayer");
    assert.equal(await p.locator("#leaderboard .own").count(), 1);
    await shot(p, p === a ? "leaderboard" : "mobile-leaderboard");
    await p.keyboard.press("Escape");
    assert.ok(await p.isVisible("#finish"));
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
  await b.waitForFunction(() => /saved/i.test(document.querySelector(".save-state").textContent));
  assert((await log(b)).run.recorded, "a reconnect lost the original replay");
  await click(a, "finish", "restart");
  await b.waitForSelector("#classification .prepared");
  await click(b, "finish", "restart");
  await a.waitForSelector("#hud");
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
  console.log("Invite, race, classification, rematch, reload, history and both replays passed");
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
