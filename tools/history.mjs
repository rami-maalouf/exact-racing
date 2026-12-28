// focused storage and ui checks in an isolated profile. tools/driver.mjs
// supplies the complementary full, unmodified races in both directions.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { seed } from "./seed.mjs";
import { started } from "./started.mjs";

const browser = await chromium.launch({ channel: "chromium", headless: true });
const url = process.argv[2] ?? "http://127.0.0.1:8794/";
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, hasTouch: true });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
// the garage shows a still at once. the first frame of the simulation comes a moment later.
const garage = async () => {
  await page.waitForSelector("#garage", { timeout: 35000 });
  await started(page);
};
const click = (action, parent = "garage") => page.locator(`#${parent} [data-action="${action}"]`).click();
const log = (action) => page.locator(`#history [data-log="${action}"]`).click();
const key = (name) => page.keyboard.press(name);
const state = () =>
  page.evaluate(() => JSON.parse(document.querySelector("[data-testid=race-state]").textContent));
const count = () => page.locator(".run-list button").count();
const shot = async (name) => {
  if (process.env.SHOTS)
    await page.screenshot({ path: join(process.env.SHOTS, "history-" + name + ".jpg"), quality: 95 });
};
async function exitRace() {
  await click("pause", "hud");
  await click("menu", "pause");
  await garage();
}

try {
  await page.goto(new URL("?track=aurelia&car=gt3", url).href);
  await garage();
  await click("history");
  await page.waitForSelector(".log-empty");
  await shot("empty");
  await key("ArrowRight");
  assert.equal(await page.getAttribute("#racing", "data-venue"), "aurelia");
  await key("Escape");

  // seed known timings. neither the simulation nor the rendering code is patched for this check.
  await page.evaluate(seed, [
    ["aurelia", true, false, 120, false],
    ["spa", false, true, 325, false],
    ["spa", false, true, 302, false],
    ["spielberg", true, true, 160, true],
    ["spa", false, true, 312, false, "gt3"],
    ["spa", false, true, 315, false, "gt3"],
  ]);
  // a time from before the race history, for the car as it drives now. a time of an earlier car would not count.
  await page.evaluate(
    (car) => localStorage.setItem("exact-racing:aurelia2:1:0:v" + car, "119"),
    (await state()).physics,
  );
  // every race of that time began on the last of four places.
  await page.evaluate(() => localStorage.setItem("exact-racing:setup", JSON.stringify({ drivers: 4 })));
  await page.reload();
  await garage();
  assert.equal(await page.textContent("#record"), "", "a formula time must never count for a gt3");
  await click("formula");
  await page.waitForFunction(() => document.querySelector("#record").textContent.includes("1:59.000"));
  await click("configure");
  await click("start-ahead");
  await page.waitForFunction(() => document.querySelector("#record").textContent === "");
  await click("start-behind");
  await click("done");
  await page.waitForFunction(() => document.querySelector("#record").textContent.includes("1:59.000"));
  await click("gt");
  await page.waitForFunction(() => document.querySelector("#record").textContent === "");
  await click("history");
  assert.equal(await count(), 7);
  await shot("all");
  await page.locator('[data-run="6"]').click();
  assert.equal(await page.textContent(".run-total strong"), "1:59.000");
  assert.equal(await page.locator(".run-panel table, [data-log=review], [data-log=telemetry]").count(), 0);
  assert.match(await page.textContent(".run-note"), /Only your finish time/);
  assert.equal(await page.textContent("[data-log=challenge]").then(text => text.trim()), "Race estimated ghost");
  await shot("earlier-record");
  await log("challenge");
  await page.waitForSelector("#hud");
  assert.equal(await page.textContent("#gap span"), "Est. ghost");
  assert.equal(await page.textContent("#gap strong"), "1:59.000");
  await exitRace();
  await click("history");
  const filter = (field, value) => page.locator(`#history select[aria-label="${field}"]`).selectOption(value);
  await filter("Circuit", "spielberg");
  assert.equal(await count(), 1);
  assert.match(await page.textContent(".run-total"), /Assisted run/);
  assert.equal(await page.locator("[data-log=challenge]").count(), 0);
  assert.ok(await page.isVisible("[data-log=telemetry]"));
  await log("review");
  await page.waitForSelector("#replay");
  await page.fill("#replay input", "100");
  await page.waitForFunction(() => document.querySelector(".readout").textContent.includes("Lap 2"));
  await key("Escape");
  await filter("Session", "Race");
  await page.waitForSelector(".log-empty");
  await log("reset");
  await filter("Car", "Vector GT");
  await filter("Session", "Time trial");
  assert.equal(await count(), 2);
  const saving = page.waitForEvent("download");
  await log("export");
  const csv = await Bun.file(await (await saving).path()).text();
  const rows = csv.trim().split("\r\n");
  assert.equal(rows.length, 3);
  assert.ok(rows[1].includes("Spa-Francorchamps,Vector GT,Time trial"));
  assert.ok(rows[1].includes(",325.000,162.500,162.500,"));

  await log("review");
  await page.waitForSelector("#replay");
  await log("toggle");
  const time = await page.textContent(".playback-clock");
  await page.waitForTimeout(130);
  assert.equal(await page.textContent(".playback-clock"), time);
  await log("speed");
  assert.equal(await page.textContent("[data-log=speed]"), "2×");
  await page.fill("#replay input", "196");
  await page.waitForFunction(() => document.querySelector(".readout").textContent.includes("Lap 2"));
  await key("ArrowRight");
  await page.waitForFunction(() => document.querySelector(".playback-clock").textContent.startsWith("3:21."));
  await log("camera");
  await shot("spa-replay");
  await log("camera");
  await shot("spa-replay-cockpit");
  await key("Escape");
  assert.equal((await state()).phase, "menu");
  assert.equal(await count(), 2);
  await log("challenge");
  await page.waitForSelector("#hud");
  const grid = await state();
  assert.equal(grid.circuit, "spa");
  assert.equal(grid.model, "vector");
  assert.deepEqual([grid.formula, grid.trial, grid.auto, grid.cars.length], [false, true, false, 1]);
  assert.equal(
    await page.textContent("#gap strong"),
    "5:25.000",
    "the selected run beats automatic selection",
  );
  await key("h");
  assert.ok(!(await page.isVisible("#gap")));
  await key("h");
  assert.ok(await page.isVisible("#gap"));
  await exitRace();
  await click("launch");
  await page.waitForFunction(() => document.querySelector("#gap strong").textContent === "5:12.000");
  assert.equal((await state()).model, "gt3", "a faster legacy gt ghost must stay with the original car");
  await click("pause", "hud");
  await click("ghost", "pause");
  await click("menu", "pause");
  await garage();
  await page.reload();
  await garage();
  assert.equal(await page.getAttribute("#garage [data-action=ghost]", "aria-pressed"), "false");
  await click("configure");
  await click("ghost");
  await click("done");
  await click("formula");
  await click("trial");
  await click("launch");
  await page.waitForSelector("#hud");
  assert.equal(await page.textContent("#gap strong"), "Finish to record");
  await exitRace();

  for (const [width, height, logoVisible = true] of [
    [390, 844],
    [320, 568],
    [844, 390],
    [571, 320],
    [570, 320, false],
    [568, 320, false],
  ]) {
    await page.setViewportSize({ width, height });
    // the compact landscape header trades the wordmark for space around the circuit buttons.
    const logo = await page.locator(".wordmark").boundingBox();
    const venues = await page.locator(".circuit-nav").boundingBox();
    const toolbar = await page.locator(".garage-tools").boundingBox();
    assert.ok(venues && toolbar, "circuit and history controls must be visible");
    if (logoVisible) {
      assert.ok(logo && logo.width > 0 && logo.height > 0, "missing logo at " + width);
      assert.ok(logo.x + logo.width < toolbar.x, "history overlaps the logo");
    } else assert.equal(logo, null);
    assert.ok(
      venues.x + venues.width <= toolbar.x || toolbar.y + toolbar.height <= venues.y,
      "history overlaps the circuit buttons at " + width,
    );
    assert.ok(toolbar.x + toolbar.width <= width && toolbar.y >= 0, "garage controls outside the screen");
    await click("history");
    assert.equal(await count(), 7, "replays, retries and exits must not save new results");
    await page.tap('[data-run="1"]');
    const actions = await page.locator(".run-actions").boundingBox();
    assert.ok(
      actions.x >= 0 && actions.x + actions.width <= width && actions.y + actions.height <= height,
      "run actions out of view at " + width,
    );
    await shot(String(width));
    await log("close");
  }
  assert.deepEqual(errors, []);
  console.log(
    "history, filters, export, replay controls, challenge, ghost isolation and touch layouts passed",
  );
} catch (error) {
  await shot("failure");
  console.error(errors, (await page.locator("body").innerText()).slice(0, 500));
  throw error;
} finally {
  await browser.close();
}
