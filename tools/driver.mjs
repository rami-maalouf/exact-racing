// run both two-lap races through the browser. use only the visible controls,
// keyboard pedals and the guide samples published by the exact surface.
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";

const url = process.argv[2] ?? "http://127.0.0.1:8794/";
const browser = await chromium.launch({ channel: "chromium", headless: true });

function targetSpeed(guide, player) {
  // interpolate between four-metre samples a fifth of a second ahead.
  const aim = player.s + player.speed * .2;
  const i = guide.findIndex(([s]) => s >= aim);
  if (i === 0) return guide[0][2];
  assert.ok(i > 0, "target outside the published guide");
  const [s, , speed] = guide[i - 1];
  const [next, , limit] = guide[i];
  return speed + (limit - speed) * (aim - s) / (next - s);
}

async function race(car) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const click = (id, section = "garage") => page.locator(`#${section} [data-action="${id}"]`).click();
  const read = () => page.evaluate(() => JSON.parse(document.querySelector("[data-testid=race-state]").textContent));
  const phase = name => page.waitForFunction(name =>
    JSON.parse(document.querySelector("[data-testid=race-state]").textContent).phase === name,
    name, { timeout: 15000 });
  async function shot(name) {
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, car + "-" + name + ".jpg"), quality: 92 });
  }

  try {
    await page.goto(url);
    await page.waitForSelector("#garage", { timeout: 35000 });
    await click(car);
    await click("race");
    assert.equal(await page.textContent("#record"), "");
    await click("launch");
    await phase("grid");
    const grid = await read();
    assert.equal(grid.formula, car === "formula");
    assert.equal(grid.cars.length, 4);
    assert.equal(grid.trial, false);
    assert.equal(grid.steeringAssist, true);
    await shot("grid");
    let held = "w", sectors = 0, peak = 0, braking = 0, throttle = 0;
    await page.keyboard.down(held);
    await phase("racing");
    const start = Date.now();
    let state;
    for (;;) {
      state = await read();
      assert.equal(state.auto, false);
      assert.equal(state.assisted, false);
      assert.equal(state.steeringAssist, true);
      if (state.phase === "finished") break;
      assert.equal(state.phase, "racing");
      assert.ok(!state.paused, "race paused unexpectedly");
      assert.ok(Date.now() - start < 300000, car + " exceeded five minutes");
      const player = state.cars[0];
      peak = Math.max(peak, player.speed);
      if (player.brake > 0) {
        braking++;
        if (braking === 7) await shot("braking");
      }
      if (player.throttle > 0) throttle++;
      const pedal = player.speed < targetSpeed(state.guide, player) ? "w" : car === "gt" ? "s" : "Space";
      if (pedal !== held) {
        await page.keyboard.up(held);
        await page.keyboard.down(pedal);
        held = pedal;
      }
      if (state.sectors.length !== sectors) {
        sectors = state.sectors.length;
        console.log(car, "sector", sectors, "time", state.time, "place", state.place, "hits", player.hits);
        if (sectors === 3) await shot("lap");
      }
      await page.waitForTimeout(44);
    }
    await page.keyboard.up(held);
    await page.waitForSelector("#finish");
    await shot("finish");
    assert.ok(throttle && braking, "both pedals must register");
    assert.equal(state.sectors.length, 6);
    assert.ok(state.sectors.every(t => t > 0));
    assert.ok(Math.abs(state.time - state.sectors.reduce((a, b) => a + b, 0)) < .001);
    assert.equal(await page.locator("#finish tbody tr").count(), 2);
    assert.equal(await page.textContent("#finish p"), "New personal best");
    const time = await page.textContent("#finish .final-time");
    console.log({ car, time, place: state.place, hits: state.cars[0].hits, peakKmh: Math.round(peak * 3.6), braking, throttle });
    await click("restart", "finish");
    await phase("grid");
    const retry = await read();
    assert.equal(retry.time, 0);
    assert.deepEqual(retry.sectors, []);
    assert.equal(retry.formula, grid.formula);
    assert.equal(retry.cars.length, grid.cars.length);
    assert.equal(retry.auto, false);
    // wait for the visible hud to catch up with the simulation after the restart.
    await click("pause", "hud");
    await page.waitForSelector("#pause");
    await click("menu", "pause");
    await phase("menu");
    await page.waitForSelector("#garage");
    assert.ok((await page.textContent("#record")).includes(time));
    await page.reload();
    await page.waitForSelector("#garage");
    await click(car);
    await click("race");
    assert.ok((await page.textContent("#record")).includes(time));
    await shot("record");
    await click(car === "gt" ? "formula" : "gt");
    assert.equal(await page.textContent("#record"), "");
    await click(car);
    await click("trial");
    assert.equal(await page.textContent("#record"), "");
    assert.deepEqual(errors, []);
    console.log(car, "retry, menu, saved race record and trial isolation passed");
  } catch (error) {
    await shot("failure");
    console.error(car, error.message, errors, (await page.locator("body").innerText()).slice(0, 500));
    throw error;
  } finally {
    await page.close();
  }
}

try {
  const results = await Promise.allSettled(["formula", "gt"].map(race));
  for (const result of results) if (result.status === "rejected") throw result.reason;
} finally {
  await browser.close();
}
