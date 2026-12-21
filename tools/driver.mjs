// a test-only keyboard driver. follow the circuit at a conservative pace
// to check both manual finishes and personal best isolation through the ui.
import { track } from "../deck/track.js";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";

const url = process.argv[2] ?? "http://127.0.0.1:8794/";
const browser = await chromium.launch({ channel: "chromium", headless: true });

function targetSpeed(guide, player) {
  // interpolate between four-metre samples a fifth of a second ahead.
  const aim = player.s + player.speed * 0.2;
  const i = guide.findIndex(([s]) => s >= aim);
  if (i === 0) return guide[0][2];
  assert.ok(i > 0, "target outside the published guide");
  const [s, , speed] = guide[i - 1];
  const [next, , limit] = guide[i];
  return speed + ((limit - speed) * (aim - s)) / (next - s);
}

async function race(car) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const click = (id, section = "garage") => page.locator(`#${section} [data-action="${id}"]`).click();
  const read = () =>
    page.evaluate(() => JSON.parse(document.querySelector("[data-testid=race-state]").textContent));
  const phase = (name) =>
    page.waitForFunction(
      (name) => JSON.parse(document.querySelector("[data-testid=race-state]").textContent).phase === name,
      name,
      { timeout: 15000 },
    );
  async function shot(name) {
    if (process.env.SHOTS)
      await page.screenshot({ path: join(process.env.SHOTS, car + "-" + name + ".jpg"), quality: 92 });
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
    assert.equal(grid.auto, false);
    await shot("grid");
    let held = "w",
      steering = "",
      sectors = 0,
      peak = 0,
      braking = 0,
      throttle = 0;
    await page.keyboard.down(held);
    await phase("racing");
    const start = Date.now();
    let state;
    for (;;) {
      state = await read();
      assert.equal(state.auto, false);
      assert.equal(state.assisted, false);

      if (state.phase === "finished") break;
      assert.equal(state.phase, "racing");
      assert.ok(!state.paused, "race paused unexpectedly");
      assert.ok(Date.now() - start < 300000, car + " exceeded five minutes");
      const player = state.cars[0];
      peak = Math.max(peak, player.speed);
      if (player.hits > 1 || Math.abs(player.offset) > 8.5)
        throw Error("driver left track " + JSON.stringify(player));
      if (player.brake > 0) {
        braking++;
        if (braking === 7) await shot("braking");
      }
      if (player.throttle > 0) throttle++;

      const v = Math.max(8, player.speed);
      const ahead = Math.max(10, v * 0.65);
      const [s, off] = state.guide.find(([s]) => s >= player.s + ahead);
      const { x, z, h } = track.at(player.s);
      const target = track.at(s);
      const dx = target.x + Math.cos(target.h) * off * 0.6 - x - Math.cos(h) * player.offset;
      const dz = target.z + Math.sin(target.h) * off * 0.6 - z - Math.sin(h) * player.offset;
      const angle = Math.atan2(dx, -dz) - player.h - Math.atan2(player.lateral, v);
      const desired = (2 * v * Math.sin(angle)) / Math.hypot(dx, dz);
      const error = desired - player.yaw - player.steer * 0.12;
      const turn = desired > 0.01 && error > 0 ? "d" : desired < -0.01 && error < 0 ? "a" : "";
      if (turn !== steering) {
        if (steering) await page.keyboard.up(steering);
        if (turn) await page.keyboard.down(turn);
        steering = turn;
      }
      const speed = targetSpeed(state.guide, player) * 0.72;
      const pedal = player.speed < speed ? "w" : player.speed < speed + 1.2 ? "" : car === "gt" ? "s" : "Space";
      if (pedal !== held) {
        if (held) await page.keyboard.up(held);
        if (pedal) await page.keyboard.down(pedal);
        held = pedal;
      }
      if (state.sectors.length !== sectors) {
        sectors = state.sectors.length;
        console.log(car, "sector", sectors, "time", state.time, "place", state.place, "hits", player.hits);
        if (sectors === 3) await shot("lap");
      }
      await page.waitForTimeout(17);
    }
    if (held) await page.keyboard.up(held);
    if (steering) await page.keyboard.up(steering);
    await page.waitForSelector("#finish");
    await shot("finish");
    assert.ok(throttle && braking, "both pedals must register");
    assert.equal(state.sectors.length, 6);
    assert.ok(state.sectors.every((t) => t > 0));
    assert.ok(Math.abs(state.time - state.sectors.reduce((a, b) => a + b, 0)) < 0.001);
    assert.equal(await page.locator("#finish tbody tr").count(), 2);
    assert.equal(await page.textContent("#finish p"), "New personal best");
    const time = await page.textContent("#finish .final-time");
    console.log({
      car,
      time,
      place: state.place,
      hits: state.cars[0].hits,
      peakKmh: Math.round(peak * 3.6),
      braking,
      throttle,
    });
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
