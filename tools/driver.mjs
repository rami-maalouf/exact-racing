// a test-only input driver. check manual finishes and personal best
// isolation, including less frequent, uneven corrections closer to the limit.
import { circuit, circuits, surveyed } from "../deck/track.js";
import { level, nextLevel } from "../deck/levels.js";
import { selectedCar } from "../deck/models.js";
import { connectGamepad } from "./gamepad.mjs";
import { patient } from "./patient.mjs";
import { testDriver } from "./test-driver.mjs";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";

const url = process.argv[2] ?? "http://127.0.0.1:8794/";
const params = new URL(url).searchParams;
const track = await surveyed(params.get("track") ?? "spa");
const cars = params.has("car") ? [selectedCar(params.get("car"))] : ["formula", "gt3"];
const browser = await chromium.launch({ channel: "chromium", headless: true });
const trial = process.env.TRIAL === "1";
const pad = process.env.PAD === "1";
const paced = trial || pad || process.env.PACED === "1";
const scenario = trial ? (pad ? "pad-trial" : "keys-trial") : pad ? "pad" : paced ? "paced" : "keys";
const compare = process.env.HISTORY === "1";
const rivals = level(process.env.RIVALS);
const webglOnly = process.env.WEBGL_ONLY === "1";
const intervals =
  trial ? [24, 31, 43, 32, 36, 26, 29] : paced ? [100, 124, 94, 107, 127, 85, 120, 140, 114] : [17];

// a person gives way to a car that is a little ahead, and brakes early for a slower one in the same lane.
const blocked = ([me, ...others]) =>
  others.some((car) => {
    const ahead = car.s - me.s,
      closing = Math.max(0, me.speed - car.speed);
    return ahead > 0 && Math.abs(car.offset - me.offset) < 3 && ahead - 5 < 2 + closing * 0.6 + (closing * closing) / 12;
  });

async function race(context, car, reference) {
  const page = await context.newPage();
  // vary pace in both directions to cover the live gap and the slower retry. between walls the driver keeps to 0.8 at most,
  // so the slower run stays well below that.
  const quicker = car === "formula";
  const choice = car === "formula" ? "formula" : "gt";
  const pace = compare ? (quicker === !!reference ? 0.97 : 0.72) : trial ? 0.97 : paced ? 0.9 : 0.72;
  const decide = testDriver(track, { car, pace, pad, paced });
  const gamepad = pad && (await connectGamepad(page));
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const click = async (id, section = "garage") => {
    const button = page.locator(`#${section} [data-action="${id}"]`);
    await button.click();
    if (id === "formula" || id === "gt") {
      await page.waitForSelector(`.vehicle-choice:not([aria-busy="true"]) [data-action="${id}"][aria-pressed="true"]`);
    }
  };
  const garage = async () => {
    await page.waitForSelector("#garage", { timeout: 35000 });
    await page.evaluate(async () => { window.readRace = (await import("/deck/racing.js")).telemetry; });
  };
  const finish = await patient(page, 100);
  const read = () => page.evaluate(() => window.readRace());
  // the race waits for the next look of its driver.
  const look = () =>
    page.evaluate((ms) => {
      window.hold(ms);
      return window.readRace();
    }, 60 + Math.max(...intervals));
  const phase = (name) =>
    page.waitForFunction(
      (name) => window.readRace()?.phase === name,
      name,
      { timeout: 15000 },
    );
  async function shot(name) {
    if (process.env.SHOTS)
      await page.screenshot({
        path: join(
          process.env.SHOTS,
          [track.key, car, scenario, (reference ? "ghost-" : "") + name].join("-") + ".jpg",
        ),
        quality: 92,
      });
  }
  // keep sampling the pedals while the browser encodes and saves a frame.
  const snapshots = [];
  function drivingShot(name) {
    snapshots.push(shot(name).catch(error => errors.push(error.message)));
  }

  try {
    if (webglOnly) await page.addInitScript(() => Object.defineProperty(navigator, "gpu", { value: undefined }));
    // this driver only brakes for the car in front, so it cannot find a way through a full grid.
    await page.addInitScript(() => {
      if (!localStorage.getItem("exact-racing:setup")) localStorage.setItem("exact-racing:setup", '{"drivers":4}');
    });
    await page.goto(url);
    await garage();
    // the page adds this sign a moment after the garage opens.
    if (webglOnly) await page.waitForSelector("[data-gpu-refusal]", { state: "attached" });
    await click(choice);
    await click(trial ? "trial" : "race");
    await click("configure");
    assert.equal(await page.isVisible("#garage .levels"), !trial);
    if (!trial) await click("rivals-" + rivals.id);
    await click("done");
    assert.equal(await page.textContent("#record"), reference ? "Personal best   " + reference.time : "");
    await click("launch");
    await phase("grid");
    const grid = await read();
    assert.equal(grid.circuit, track.key);
    assert.equal(grid.formula, car === "formula");
    assert.equal(grid.model, car);
    assert.equal(grid.cars.length, trial ? 1 : 4);
    assert.equal(grid.trial, trial);
    if (!trial) assert.equal(grid.rivals, rivals.id);
    assert.equal(grid.auto, false);
    if (reference) {
      await page.waitForFunction(
        (t) => document.querySelector("#gap strong").textContent === t,
        reference.time,
      );
      assert.ok(await page.isVisible("#gap"));
    }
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
    const sampleTimes = [];
    let state;
    for (;;) {
      const sampledAt = performance.now();
      const lastTime = state?.time;
      state = await look();
      if (lastTime !== undefined) {
        const ms = (state.time - lastTime) * 1000;
        sampleTimes.push(ms);
        if (ms > 400) console.log(car, "input sample delayed", Math.round(ms), "ms at", state.time);
      }
      assert.equal(state.auto, false);
      assert.equal(state.assisted, false);
      const player = state.cars[0];
      peakImpact = Math.max(peakImpact, player.impact);
      maxOffset = Math.max(maxOffset, Math.abs(player.offset));
      if (
        player.hits > (trial ? 0 : 1) ||
        Math.abs(player.offset) > track.at(player.s).half + (trial ? 0 : 1)
      )
        throw Error("driver left track " + JSON.stringify(player));

      if (state.phase === "finished") break;
      assert.equal(state.phase, "racing");
      assert.ok(!state.paused, "race paused unexpectedly");
      assert.ok(Date.now() - start < Math.max(300000, track.length * 84), car + " exceeded the race timeout");
      peak = Math.max(peak, player.speed);
      if (player.speed > 8) {
        maxSlip = Math.max(maxSlip, (Math.abs(Math.atan2(player.lateral, player.speed)) * 180) / Math.PI);
      }
      if (player.brake > 0) {
        braking++;
        if (braking === 7) drivingShot("braking");
      }
      if (player.throttle > 0) throttle++;
      if (Math.abs(player.steer) > 0.2) {
        if (player.brake > 0.1 && player.brake < 0.9) trailBraking++;
        if (player.throttle > 0.1 && player.throttle < 0.9) powerExits++;
      }

      const [x, wish] = decide(player, state.guide);
      const y = blocked(state.cars) ? -1 : wish;
      if (pad) {
        await gamepad(x, y);
      } else {
        const turn = x < 0 ? "a" : x > 0 ? "d" : "";
        if (turn !== steering) {
          if (steering) await page.keyboard.up(steering);
          if (turn) await page.keyboard.down(turn);
          steering = turn;
        }
        const pedal = y > 0 ? "w" : y === 0 ? "" : car === "formula" ? "Space" : "s";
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
          if (reference) {
            assert.equal(await page.textContent("#gap small"), quicker ? "Ahead" : "Behind");
            assert.equal(state.cars.length, grid.cars.length);
          }
          drivingShot("lap");
        }
      }
      // include the telemetry round trip and key changes in each timed
      // correction. otherwise a busy frame extends an already long key hold.
      const interval = intervals[samples++ % intervals.length];
      const delay = trial ? interval - (performance.now() - sampledAt) : interval;
      if (delay > 0) await page.waitForTimeout(delay);
    }
    await finish();
    if (pad) {
      await gamepad(0, 0, false);
      assert.ok(trailBraking > 10 && powerExits > 10, "missing analogue input under steering");
    }
    if (held) await page.keyboard.up(held);
    if (steering) await page.keyboard.up(steering);
    await page.waitForSelector("#finish");
    await Promise.all(snapshots);
    await shot("finish");
    assert.ok(throttle && braking, "both pedals must register");
    if (trial) assert.equal(peakImpact, 0, "time trial made contact");
    assert.ok(maxSlip < 15, "excessive sideslip during race " + maxSlip);
    assert.equal(state.sectors.length, 6);
    assert.ok(state.sectors.every((t) => t > 0));
    assert.ok(Math.abs(state.time - state.sectors.reduce((a, b) => a + b, 0)) < 0.001);
    assert.equal(await page.locator("#finish tbody tr").count(), 2);
    assert.equal(
      await page.textContent("#finish p"),
      (trial || state.place === 4 ? "" : 4 - state.place + (state.place === 3 ? " place" : " places") + " gained   /   ") +
      (reference && !quicker ? "Personal best   " + reference.time : "New personal best"),
    );
    const time = await page.textContent("#finish .final-time");
    const best = reference && !quicker ? reference.time : time;
    if (reference) {
      const diff = state.time - reference.seconds;
      assert.equal(diff < 0, quicker);
      const margin = await page.textContent("#finish .margin");
      assert.ok(margin.includes(Math.abs(diff).toFixed(3)));
      assert.ok(margin.includes(quicker ? "Ahead" : "Behind"));
    }
    await page.waitForFunction(
      () => document.querySelector(".save-state").textContent === "Result and replay saved",
    );
    await click("history", "finish");
    assert.equal(await page.locator(".run-list button").count(), reference ? 2 : 1);
    assert.equal(await page.textContent(".run-total strong"), time);
    assert.deepEqual(
      await page.locator("#history tbody td span").allTextContents(),
      await page.locator("#finish tbody td span").allTextContents(),
    );
    if (reference) {
      const changes = await page.locator("#history tbody td small").allTextContents();
      assert.equal(changes.length, 8);
      const sectorGaps = changes.filter((_, i) => i !== 3 && i !== 7);
      for (const [i, value] of sectorGaps.entries()) {
        const delta = Number(value.replace("−", "-"));
        assert.ok(Math.abs(state.sectors[i] - reference.sectors[i] - delta) < 0.00051);
      }
    }
    await shot("history");
    await page.locator('[data-log="close"]').click();
    sampleTimes.sort((a, b) => a - b);
    console.log({
      circuit: track.name,
      car,
      input: pad ? "gamepad" : "keyboard",
      pace,
      time,
      place: state.place,
      hits: state.cars[0].hits,
      peakImpactMps: peakImpact,
      peakSideslipDeg: Number(maxSlip.toFixed(2)),
      meanSampleMs: Math.round((1000 * state.time) / samples),
      p99SampleMs: Math.round(sampleTimes[Math.floor(sampleTimes.length * 0.99)]),
      maxSampleMs: Math.round(sampleTimes.at(-1)),
      peakKmh: Math.round(peak * 3.6),
      maxOffset,
      braking,
      throttle,
      trailBraking,
      powerExits,
    });
    // who wins or comes last can go on against other rivals.
    const next = trial ? undefined : nextLevel(state);
    assert.equal(await page.isVisible("#finish .next-rivals"), !!next);
    await click(next ? "next-rivals" : "restart", "finish");
    await phase("grid");
    const retry = await read();
    if (!trial) assert.equal(retry.rivals, (next ?? rivals).id);
    assert.equal(retry.time, 0);
    assert.deepEqual(retry.sectors, []);
    assert.equal(retry.formula, grid.formula);
    assert.equal(retry.model, grid.model);
    assert.equal(retry.circuit, track.key);
    assert.equal(retry.cars.length, grid.cars.length);
    assert.equal(retry.auto, false);
    await page.waitForFunction((t) => document.querySelector("#gap strong").textContent === t, best);
    // wait for the visible hud to catch up with the simulation after the restart.
    await click("pause", "hud");
    await page.waitForSelector("#pause");
    await click("menu", "pause");
    await phase("menu");
    await page.waitForSelector("#garage");
    assert.ok((await page.textContent("#record")).includes(best));
    await page.reload();
    await garage();
    await click(choice);
    await click(trial ? "trial" : "race");
    assert.ok((await page.textContent("#record")).includes(best));
    await shot("record");
    await click("history");
    await page.locator('[data-log="review"]').click();
    await page.waitForSelector("#replay");
    await page.locator('[data-log="toggle"]').click();
    await page.locator("#replay input").fill((state.time * 0.7).toFixed(2));
    await page.waitForFunction(() => document.querySelector(".readout").textContent.includes("Lap 2"));
    await shot("replay");
    assert.equal((await read()).phase, "menu");
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".run-list button").count(), reference ? 2 : 1);
    await page.keyboard.press("Escape");
    for (const other of circuits) {
      if (other === track) continue;
      await click("tracks");
      await click("venue-" + other.key);
      assert.equal(await page.textContent("#record"), "");
    }
    await click("tracks");
    await click("venue-" + track.key);
    assert.ok((await page.textContent("#record")).includes(best));
    await click(choice === "gt" ? "formula" : "gt");
    assert.equal(await page.textContent("#record"), "");
    await click(choice);
    await click(trial ? "race" : "trial");
    assert.equal(await page.textContent("#record"), "");
    assert.deepEqual(errors, []);
    console.log(car, scenario, "retry, menu, saved record and session isolation passed");
    return { time, seconds: state.time, sectors: state.sectors };
  } catch (error) {
    await shot("failure");
    console.error(car, error.message, errors, (await page.locator("body").innerText()).slice(0, 500));
    throw error;
  } finally {
    await page.close();
  }
}

try {
  const results = await Promise.allSettled(
    cars.map(async (car) => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      try {
        const reference = await race(context, car);
        if (compare) await race(context, car, reference);
      } finally {
        await context.close();
      }
    }),
  );
  for (const result of results) if (result.status === "rejected") throw result.reason;
} finally {
  await browser.close();
}
