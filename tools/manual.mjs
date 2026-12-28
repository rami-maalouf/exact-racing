// drive from the keyboard. observe the shipped telemetry without writing simulation state.
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";
import { patient } from "./patient.mjs";
import { started } from "./started.mjs";

// the contact and the wall are measured on costa aurelia, and the garage opens at spa.
const url = new URL("?track=aurelia", process.argv[2] ?? "http://127.0.0.1:8794/").href;
const browser = await chromium.launch({ channel: "chromium", headless: true });

async function drive(car) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const click = (id, section = "garage") => page.locator(`#${section} [data-action="${id}"]`).click();
  const read = () =>
    page.evaluate(() => JSON.parse(document.querySelector("[data-testid=race-state]").textContent));
  const wait = async (time) => {
    const result = await page.waitForFunction(
      (t) => {
        const s = JSON.parse(document.querySelector("[data-testid=race-state]").textContent);
        return s.time >= t && s;
      },
      time,
      { timeout: 20000 },
    );
    return result.jsonValue();
  };
  async function shot(name) {
    if (process.env.SHOTS)
      await page.screenshot({ path: join(process.env.SHOTS, car + "-" + name + ".jpg"), quality: 94 });
  }
  const restart = async () => {
    await page.keyboard.press("Shift+R");
    await page.waitForFunction(
      () => JSON.parse(document.querySelector("[data-testid=race-state]").textContent).phase === "grid",
    );
    const grid = await read();
    assert.ok(grid.cars.every((c) => c.hits === 0 && c.speed === 0));
    assert.equal(grid.assisted, false);
  };
  try {
    const go = await patient(page);
    // the driver starts last of four. the third rival is the one ahead in the same lane.
    await page.addInitScript(() => {
      if (!localStorage.getItem("exact-racing:setup")) localStorage.setItem("exact-racing:setup", '{"drivers":4}');
    });
    await page.goto(url);
    await page.waitForSelector("#garage", { timeout: 35000 });
    await started(page);
    await click(car);
    await click("race");
    await click("launch");
    await page.waitForSelector("#hud");
    await page.keyboard.down("w");
    // a flat launch now leaves room beside the pack. deliberately turn
    // into the rear quarter of the car alongside, then let go on impact.
    const approach = await page.waitForFunction(
      () => {
        const state = JSON.parse(document.querySelector("[data-testid=race-state]").textContent);
        const [driver, , , rival] = state.cars;
        // a rival holds its line while a faster car passes in a clear lane. so the gt waits until it is beside the other
        // car and turns into its side. who turns in earlier drives past behind it.
        // at 4.3 m the formula car can hit through the rival's centre and barely turn it.
        const alongside = state.formula
          ? rival.s - driver.s < 4.1 && rival.offset < driver.offset - 2.5
          : rival.s - driver.s < 3 && rival.offset < driver.offset - 1.2;
        if (state.phase !== "racing" || !alongside) return false;
        // the race stands until the key is down.
        window.hold();
        return state;
      },
      null,
      { timeout: 15000 },
    );
    const launch = await approach.jsonValue();
    assert.ok(launch.cars[3].s > launch.cars[0].s);
    assert.equal(launch.cars[0].steer, 0);
    assert.equal(launch.cars[0].wheel, 0);
    assert.ok(launch.cars.every((c) => c.hits === 0));
    await page.keyboard.down("a");
    // capture the first collision on the animation frame it reaches the browser.
    const { before, hit, steer } = await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          window.hold(Infinity);
          const start = performance.now();
          let before,
            steer = 0;
          function step() {
            const s = JSON.parse(document.querySelector("[data-testid=race-state]").textContent);
            const c = s.cars[0];
            steer = Math.max(steer, Math.abs(c.steer), Math.abs(c.wheel));
            // it stands again until the key is up.
            if (c.hits) return resolve({ before, hit: s, steer }, window.hold());
            if (performance.now() - start > 18000 || s.time > 7 || s.auto || s.assisted)
              return reject(Error("expected a manual collision from the grid"));
            before = s;
            requestAnimationFrame(step);
          }
          step();
        }),
    );
    // the push shows in the largest turn, not in the last one.
    const turned = page.evaluate(
      ([heading, until]) =>
        new Promise((resolve) => {
          let most = 0;
          (function step() {
            const s = JSON.parse(document.querySelector("[data-testid=race-state]").textContent);
            most = Math.max(most, Math.abs(s.cars[0].h - heading));
            if (s.time < until) requestAnimationFrame(step);
            else resolve(most);
          })();
        }),
      [before.cars[0].h, hit.time + 0.65],
    );
    await page.keyboard.up("a");
    await go();
    await shot("contact");
    const turn = await turned;
    assert.ok(steer > 0.8 && hit.cars[0].steer < 0);
    const rival = hit.cars.findIndex((c, i) => i > 0 && c.hits && c.impact > 0);
    assert.equal(rival, 3);
    const driver = hit.cars[0],
      other = hit.cars[rival];
    assert.ok(Math.abs(driver.s - other.s) < 5.5);
    assert.ok(driver.impact > 0 && Math.abs(driver.impact - other.impact) < 0.01);
    assert.ok(driver.speed < before.cars[0].speed);
    assert.ok(other.speed > before.cars[rival].speed);
    assert.ok(Math.abs(driver.yaw - before.cars[0].yaw) > 0.1);
    // a push along the length of the other car moves it without turning it much.
    const endOn = Math.abs(driver.s - other.s) > 4.4;
    assert.ok(endOn || Math.abs(other.yaw - before.cars[rival].yaw) > 0.1);
    const after = await wait(hit.time + 0.65);
    assert.equal(after.cars[0].steer, 0);
    assert.ok(turn > 0.03);
    assert.ok(Math.abs(after.cars[0].offset - driver.offset) > 0.3);
    await shot("deflected");
    console.log(
      car,
      "contact at",
      hit.time,
      "seconds, speeds in km/h",
      [0, rival].map((i) => [before, hit].map((s) => Number((s.cars[i].speed * 3.6).toFixed(1)))),
      "peak steering before contact",
      steer,
    );
    await page.keyboard.up("w");
    await page.keyboard.press("Escape");
    await click("menu", "pause");
    await page.waitForSelector("#garage");
    await click("trial");
    await click("launch");
    await page.waitForSelector("#hud");
    await page.keyboard.down("w");
    await wait(1.2);
    const start = await read();
    await page.keyboard.down("d");
    await page.waitForTimeout(50);
    await page.keyboard.up("d");
    const release = await read();
    const settled = (await wait(start.time + 1.2)).cars[0];
    const angle = ((settled.h - start.cars[0].h) * 180) / Math.PI;
    assert.ok(release.cars[0].steer > 0);
    assert.equal(settled.steer, 0);
    assert.ok(angle > 0 && angle < 10 && Math.abs(settled.yaw) < 0.04);
    console.log(
      car,
      "tap in ms",
      Math.round((release.time - start.time) * 1000),
      "heading change in degrees",
      angle.toFixed(2),
    );
    await page.keyboard.up("w");
    await page.keyboard.down("s");
    const until = async condition => page.waitForFunction(condition, null, { timeout: 9000 });
    await page.evaluate(async () => {
      const { telemetry } = await import("/deck/racing.js");
      window.driver = () => telemetry().cars[0];
    });
    await until(() => driver().speed > 0 && driver().brake === 1);
    await until(() => driver().speed === 0 && driver().gear === 1);
    const stopped = (await read()).cars[0];
    await until(() => driver().gear === 0 && driver().speed < -3);
    assert.ok((await read()).cars[0].s < stopped.s);
    await shot("reverse");
    await page.keyboard.up("s");
    await page.keyboard.down("w");
    await until(() => driver().gear === 1 && driver().speed > 3);
    await page.keyboard.up("w");
    if (car === "formula") {
      const attempts = [];
      for (const visible of [true, false]) {
        await restart();
        if (!visible) {
          await page.keyboard.press("g");
          await page.keyboard.press("g");
        }
        await page.keyboard.down("w");
        const approach = await wait(5.95);
        assert.equal(await page.isVisible("#target"), visible);
        // after a standing start the first bend asks this car for less than half of its brake.
        assert.ok(approach.guide.some((p) => p[3] > 0.3));
        await shot(visible ? "braking" : "no-guide");
        const impact = await page.waitForFunction(
          () => {
            const s = JSON.parse(document.querySelector("[data-testid=race-state]").textContent);
            return s.cars[0].hits > 0 && s;
          },
          null,
          { timeout: 7000 },
        );
        const s = await impact.jsonValue();
        assert.ok(Math.abs(s.cars[0].offset) > 9 && s.cars[0].impact > 0);
        assert.equal(s.cars[0].steer, 0);
        attempts.push(s.time);
        await shot(visible ? "wall" : "no-guide-wall");
        await page.keyboard.up("w");
      }
      assert.ok(Math.abs(attempts[1] - attempts[0]) < 0.15);
      console.log("wall contact with line shown and hidden", attempts);
    }
    assert.deepEqual(errors, []);
  } catch (error) {
    await shot("failure");
    throw error;
  } finally {
    await page.close();
  }
}
try {
  for (const car of ["formula", "gt"]) await drive(car);
} finally {
  await browser.close();
}
