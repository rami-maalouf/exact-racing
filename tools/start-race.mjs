// start a real race with every road car, as a player does: pick it in the
// garage, press start race, hold the throttle, exit and pick the next one.
// nothing is patched, so an engine build that lacks a car fails here.
// usage: SHOTS=/tmp/starts bun tools/start-race.mjs http://127.0.0.1:8794/ [id...]
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { roadCars, vehicle } from "../deck/models.js";
import { join } from "node:path";
import assert from "node:assert/strict";

const [base = "http://127.0.0.1:8794/", ...only] = process.argv.slice(2);
const ids = only.length ? only : roadCars.map((car) => car.id);
const browser = await chromium.launch({ channel: "chromium", headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.setDefaultTimeout(30000);
page.on("pageerror", (e) => errors.push(e.stack || e.message));
const click = (id, area) => page.locator(area + ' [data-action="' + id + '"]').click();
const read = () =>
  page.evaluate(() => {
    const text = (id) => document.querySelector(id).textContent;
    const [minutes, seconds] = text("#clock").split(":");
    return { clock: minutes * 60 + +seconds, speed: +text("#speed"), hud: document.querySelector("#hud").innerText };
  });

try {
  await page.goto(new URL("?track=spa", base).href);
  await page.waitForSelector("#garage");
  for (const id of ids) {
    await click("models", "#garage");
    await click("pick-" + id, "#road-cars");
    await page.waitForFunction(
      (id) =>
        new URL(location.href).searchParams.get("car") === id &&
        document.querySelector("#garage .vehicle-choice").getAttribute("aria-busy") !== "true",
      id,
    );
    await click("launch", "#garage");
    await page.waitForSelector("#hud:not([hidden])");
    await page.keyboard.down("ArrowUp");
    // the clock starts at zero after the lights and must keep running.
    await page
      .waitForFunction(() => /[1-9]/.test(document.querySelector("#clock").textContent), null, { timeout: 15000 })
      .catch(() => assert.fail(id + " never left the grid: " + (errors[0] ?? "the clock did not start")));
    const from = await read();
    await page.waitForTimeout(3000);
    const to = await read();
    await page.keyboard.up("ArrowUp");
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, id + ".jpg"), quality: 85 });
    console.log(id.padEnd(14), from.clock.toFixed(2), "->", to.clock.toFixed(2), "s", to.speed, "km/h");
    assert.ok(to.clock - from.clock > 1.5, id + " clock stopped");
    assert.ok(to.speed > 15, id + " did not move");
    assert.ok(
      to.hud.toLowerCase().includes(vehicle(id).short.toLowerCase()),
      id + " raced as another car: " + to.hud.replace(/\s+/g, " "),
    );
    assert.deepEqual(errors, []);
    await click("pause", "#hud");
    await click("menu", "#pause");
    await page.waitForSelector("#garage:not([hidden])");
  }
  console.log("started a race with", ids.length, "cars");
} finally {
  await browser.close();
}
