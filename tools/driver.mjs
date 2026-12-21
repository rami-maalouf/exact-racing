// a test-only input driver. check manual finishes and personal best
// isolation, including less frequent, uneven corrections closer to the limit.
import { track } from "../deck/track.js";
import { connectGamepad } from "./gamepad.mjs";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";

const url = process.argv[2] ?? "http://127.0.0.1:8794/";
const browser = await chromium.launch({ channel: "chromium", headless: true });
const trial = process.env.TRIAL === "1";
const pad = process.env.PAD === "1";
const paced = trial || pad || process.env.PACED === "1";
const scenario = trial ? (pad ? "pad-trial" : "keys-trial") : pad ? "pad" : paced ? "paced" : "keys";
const pace = trial ? 0.97 : paced ? 0.9 : 0.72;
const lookAhead = pad ? 0.68 : paced ? 0.56 : 0.65;
const intervals = paced ? [100, 124, 94, 107, 127, 85, 120, 140, 114] : [17];

function targetSpeed(guide, player) {
  // allow time to react to the next braking zone between corrections.
  const aim = player.s + player.speed * (paced ? 0.27 : 0.2);
  const i = guide.findIndex(([s]) => s >= aim);
  if (i === 0) return guide[0][2];
  assert.ok(i > 0, "target outside the published guide");
  const [s, , speed] = guide[i - 1];
  const [next, , limit] = guide[i];
  return speed + ((limit - speed) * (aim - s)) / (next - s);
}

async function race(car) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const gamepad = pad && (await connectGamepad(page));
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
      await page.screenshot({
        path: join(process.env.SHOTS, [car, scenario, name].join("-") + ".jpg"),
        quality: 92,
      });
  }

  try {
    await page.goto(url);
    await page.waitForSelector("#garage", { timeout: 35000 });
    await click(car);
    await click(trial ? "trial" : "race");
    assert.equal(await page.textContent("#record"), "");
    await click("launch");
    await phase("grid");
    const grid = await read();
    assert.equal(grid.formula, car === "formula");
    assert.equal(grid.cars.length, trial ? 1 : 4);
    assert.equal(grid.trial, trial);
    assert.equal(grid.auto, false);
    await shot("grid");
    let held = pad ? "" : "w",
      steering = "",
      sectors = 0,
      peak = 0,
      maxOffset = 0,
      braking = 0,
      throttle = 0,
      trailBraking = 0,
      powerExits = 0,
      samples = 0,
      peakImpact = 0,
      maxSlip = 0;
    if (pad) {
      await page.keyboard.press("g");
      await page.keyboard.press("g");
      await gamepad(0, 1);
    } else await page.keyboard.down(held);
    await phase("racing");
    const start = Date.now();
    let state;
    for (;;) {
      state = await read();
      assert.equal(state.auto, false);
      assert.equal(state.assisted, false);
      const player = state.cars[0];
      peakImpact = Math.max(peakImpact, player.impact);
      maxOffset = Math.max(maxOffset, Math.abs(player.offset));
      if (player.hits > (trial ? 0 : 1) || maxOffset > (trial ? 7.5 : 8.5))
        throw Error("driver left track " + JSON.stringify(player));

      if (state.phase === "finished") break;
      assert.equal(state.phase, "racing");
      assert.ok(!state.paused, "race paused unexpectedly");
      assert.ok(Date.now() - start < 300000, car + " exceeded five minutes");
      peak = Math.max(peak, player.speed);
      if (player.speed > 8) {
        maxSlip = Math.max(maxSlip, (Math.abs(Math.atan2(player.lateral, player.speed)) * 180) / Math.PI);
      }
      if (player.brake > 0) {
        braking++;
        if (braking === 7) await shot("braking");
      }
      if (player.throttle > 0) throttle++;
      if (Math.abs(player.steer) > 0.2) {
        if (player.brake > 0.1 && player.brake < 0.9) trailBraking++;
        if (player.throttle > 0.1 && player.throttle < 0.9) powerExits++;
      }

      const v = Math.max(8, player.speed);
      const ahead = Math.max(10, v * lookAhead);
      const [s, off] = state.guide.find(([s]) => s >= player.s + ahead);
      const { x, z, h } = track.at(player.s);
      const target = track.at(s);
      const dx = target.x + Math.cos(target.h) * off * 0.6 - x - Math.cos(h) * player.offset;
      const dz = target.z + Math.sin(target.h) * off * 0.6 - z - Math.sin(h) * player.offset;
      const angle = Math.atan2(dx, -dz) - player.h - Math.atan2(player.lateral, v);
      const desired = (2 * v * Math.sin(angle)) / Math.hypot(dx, dz);
      const speed = targetSpeed(state.guide, player) * pace;
      if (pad) {
        // use partial steering and trigger travel, leaving the real dead zone in place.
        const clamp = (x) => Math.max(-1, Math.min(1, x));
        const demand = desired + 0.25 * (desired - player.yaw);
        const stick = demand * (car === "formula" ? 1.1 : 1.5) + 0.16 * Math.sign(demand);
        await gamepad(clamp(stick), clamp((speed - player.speed) * 0.32));
      } else {
        // near the limit keep turning until the car actually reaches the requested yaw rate.
        const unwind = paced ? 0 : player.steer * 0.12;
        const error = desired - player.yaw - unwind;
        const turn = desired > 0.01 && error > 0 ? "d" : desired < -0.01 && error < 0 ? "a" : "";
        if (turn !== steering) {
          if (steering) await page.keyboard.up(steering);
          if (turn) await page.keyboard.down(turn);
          steering = turn;
        }
        const pedal =
          player.speed < speed ? "w" : player.speed < speed + 1.2 ? "" : car === "gt" ? "s" : "Space";
        if (pedal !== held) {
          if (held) await page.keyboard.up(held);
          if (pedal) await page.keyboard.down(pedal);
          held = pedal;
        }
      }
      if (state.sectors.length !== sectors) {
        sectors = state.sectors.length;
        console.log(car, "sector", sectors, "time", state.time, "place", state.place, "hits", player.hits);
        if (sectors === 3) {
          if (pad) assert.ok(!(await page.isVisible("#target")));
          await shot("lap");
        }
      }
      await page.waitForTimeout(intervals[samples++ % intervals.length]);
    }
    if (pad) {
      await gamepad(0, 0, false);
      assert.ok(trailBraking > 10 && powerExits > 10, "missing analogue input under steering");
    }
    if (held) await page.keyboard.up(held);
    if (steering) await page.keyboard.up(steering);
    await page.waitForSelector("#finish");
    await shot("finish");
    assert.ok(throttle && braking, "both pedals must register");
    if (trial) assert.equal(peakImpact, 0, "time trial made contact");
    assert.ok(maxSlip < 15, "excessive sideslip during race " + maxSlip);
    assert.equal(state.sectors.length, 6);
    assert.ok(state.sectors.every((t) => t > 0));
    assert.ok(Math.abs(state.time - state.sectors.reduce((a, b) => a + b, 0)) < 0.001);
    assert.equal(await page.locator("#finish tbody tr").count(), 2);
    assert.equal(await page.textContent("#finish p"), "New personal best");
    const time = await page.textContent("#finish .final-time");
    console.log({
      car,
      input: pad ? "gamepad" : "keyboard",
      pace,
      time,
      place: state.place,
      hits: state.cars[0].hits,
      peakImpactMps: peakImpact,
      peakSideslipDeg: Number(maxSlip.toFixed(2)),
      meanSampleMs: Math.round((1000 * state.time) / samples),
      peakKmh: Math.round(peak * 3.6),
      maxOffset,
      braking,
      throttle,
      trailBraking,
      powerExits,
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
    await click(trial ? "trial" : "race");
    assert.ok((await page.textContent("#record")).includes(time));
    await shot("record");
    await click(car === "gt" ? "formula" : "gt");
    assert.equal(await page.textContent("#record"), "");
    await click(car);
    await click(trial ? "race" : "trial");
    assert.equal(await page.textContent("#record"), "");
    assert.deepEqual(errors, []);
    console.log(car, scenario, "retry, menu, saved record and session isolation passed");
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
