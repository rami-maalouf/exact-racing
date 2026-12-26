// use real browser inputs and the exact surface to check the shipped web build.
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";
import { started } from "./started.mjs";
const browser = await chromium.launch({ channel: "chromium", headless: true });
const errors = [];
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(12000);
page.on("pageerror", (error) => {
  errors.push(error.message);
  console.error(error.message);
});
page.on("console", (m) => {
  if (m.type() === "error") console.error(m.text().slice(0, 360));
});
const url = process.argv[2] || "http://127.0.0.1:8794/";
async function shot(name) {
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, name + ".jpg"), quality: 92 });
}
const click = (id, section = "#garage") => page.locator(section + ' [data-action="' + id + '"]').click();
const read = () =>
  page.evaluate(() => JSON.parse(document.querySelector("[data-testid=race-state]").textContent));
const phase = (name, timeout = 12000) =>
  page.waitForFunction(
    (name) => JSON.parse(document.querySelector("[data-testid=race-state]").textContent).phase === name,
    name,
    { timeout },
  );
try {
  await page.goto(url);
  await page.waitForSelector("#garage", { timeout: 35000 });
  await started(page);
  await page.evaluate(() => document.fonts.ready);
  await shot("garage");
  await click("gt");
  await click("trial");
  await page.waitForTimeout(350);
  await shot("gt");
  await click("launch");
  await phase("grid");
  await shot("grid");
  await page.keyboard.down("w");
  await phase("racing");
  await page.waitForTimeout(1300);
  await page.keyboard.up("w");
  const gt = await read();
  assert.equal(gt.cars.length, 1);
  assert(!gt.formula && gt.cars[0].speed > 3, "W should drive the GT");
  await shot("drive");
  await page.keyboard.press("c");
  await shot("nose");
  await page.keyboard.press("Escape");
  await page.waitForSelector("#pause");
  const pause = await read();
  await shot("pause");
  await click("line", "#pause");
  await page.waitForTimeout(220);
  assert.equal(await page.textContent('#pause [data-action="line"] b'), "corners");
  assert.equal((await read()).time, pause.time);
  await click("camera", "#pause");
  await click("restart", "#pause");
  await phase("grid");
  assert.equal((await read()).time, 0);
  await page.keyboard.press("Escape");
  await click("menu", "#pause");
  await phase("menu");
  await click("formula");
  await click("race");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  await shot("portrait");
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(150);
  await shot("landscape");
  await page.setViewportSize({ width: 1440, height: 900 });
  await click("watch");
  await phase("grid");
  await page.waitForTimeout(600);
  await shot("start");
  await phase("racing");
  assert.equal((await read()).cars.length, 20);
  assert.equal((await read()).auto, true);
  await page.keyboard.press("g");
  await page.keyboard.press("g");
  await page.waitForTimeout(2900);
  await shot("race");
  const timing = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const frames = [];
        function frame(t) {
          frames.push(t);
          if (t - frames[0] < 6000) return requestAnimationFrame(frame);
          const gaps = frames
            .slice(1)
            .map((f, i) => f - frames[i])
            .sort((a, b) => a - b);
          resolve({
            fps: (1000 * gaps.length) / (t - frames[0]),
            p95ms: gaps[Math.floor(gaps.length * 0.95)],
            frames: frames.length,
          });
        }
        requestAnimationFrame(frame);
      }),
  );
  console.log("Chromium at 1440 x 900", timing);
  await shot("corner");
  if (process.env.FULL) {
    await phase("finished", 240000);
    const finish = await read();
    await page.waitForSelector("#finish tbody tr");
    assert.equal(finish.sectors.length, 6);
    assert.equal(finish.assisted, true);
    assert.equal(await page.locator("#finish tbody tr").count(), 2);
    console.log({ place: finish.place, time: finish.time, contacts: finish.cars[0].hits });
    await shot("finish");
    await click("menu", "#finish");
    await page.waitForSelector("#garage");
    assert.equal(await page.textContent("#record"), "");
    await click("history");
    assert.ok(await page.isVisible("#history .log-empty"), "the demo must not create a saved race");
    await page.keyboard.press("Escape");
  } else {
    await click("auto", "#hud");
    await page.waitForTimeout(150);
    assert.equal((await read()).auto, false);
  }
  assert.deepEqual(errors, []);
} catch (error) {
  await shot("failure");
  console.error((await page.locator("body").innerText()).slice(0, 600));
  throw error;
} finally {
  await browser.close();
}
