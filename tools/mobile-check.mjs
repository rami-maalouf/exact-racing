// serve every request from the packaged files, even on the first visit. no server, account or cached website.
import { webkit } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { resolve } from "node:path";

const site = "https://offline.invalid";
const root = resolve(import.meta.dir, "../target/racing-mobile");
const browser = await webkit.launch();
try {
  const page = await browser.newPage({ isMobile: true, hasTouch: true, viewport: { width: 402, height: 874 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", async route => {
    const { origin, pathname, protocol } = new URL(route.request().url());
    if (protocol === "blob:" && origin === site) return route.continue();
    if (origin !== site || !pathname.startsWith("/deck/") || !(await Bun.file(root + pathname).exists())) {
      errors.push(route.request().url());
      return route.abort();
    }
    await route.fulfill({ path: root + pathname });
  });
  const action = (id, section = "#garage") => page.locator(section + ' [data-action="' + id + '"]');
  await page.goto(site + "/deck/index.html");
  await page.waitForSelector("#racing.drawn");
  assert.equal(await action("online").isVisible(), false);
  assert.equal(await action("account").isVisible(), false);
  await action("controls").tap();
  await page.locator('#controllers [data-tab="touch"]').tap();
  assert.equal(await page.locator('#controllers [data-tab="phone"]').isVisible(), false);
  await page.locator("#controllers [data-close]").tap();
  await action("models").tap();
  assert.equal(await page.locator('#road-cars [data-action^="pick-"]').count(), 4);
  await action("show-road", "#road-cars").tap();
  await action("pick-gt3", "#road-cars").tap();
  await page.waitForSelector("#road-cars", { state: "hidden" });
  await action("tracks").tap();
  await action("venue-aurelia").tap();
  await action("configure").tap();
  await action("more-laps").tap();
  assert.equal(await page.textContent("#laps b"), "3 laps");
  await action("fewer-laps").tap();
  await action("done").tap();
  await action("trial").tap();
  await action("launch").tap();
  await page.waitForSelector("#hud");
  await page.evaluate(async () => {
    const { telemetry } = await import("./racing.js");
    window.race = telemetry;
  });
  await page.waitForFunction(() => race().phase === "racing");
  const gas = await page.locator('#hud [data-key="gas"]').boundingBox();
  assert.ok(gas, "the gas pedal is visible in portrait");
  for (const key of ["brake", "gas"]) {
    const fits = await page.locator('#hud [data-key="' + key + '"]').evaluate(button => button.scrollWidth <= button.clientWidth);
    assert.ok(fits, key + " label fits inside its pedal");
  }
  await page.mouse.move(gas.x + gas.width / 2, gas.y + gas.height / 2);
  await page.mouse.down();
  await page.waitForFunction(() => race().cars[0].speed > 5);
  await action("camera", "#hud").tap();
  await action("camera", "#hud").tap();
  await page.waitForSelector('#hud[data-camera="cockpit"]');
  await page.mouse.up();
  assert.equal(await page.evaluate(() => visualViewport.scale), 1);
  await action("pause", "#hud").tap();
  await page.setViewportSize({ width: 874, height: 402 });
  await action("menu", "#pause").tap();
  await action("formula").tap();
  await action("race").tap();
  await action("launch").tap();
  await page.waitForFunction(() => race().phase === "racing" && race().cars.length === 20);
  await action("pause", "#hud").tap();
  await action("menu", "#pause").tap();
  await page.waitForSelector("#garage");
  assert.deepEqual(errors, []);
  console.log("offline webkit: garage, gt time trial, driving, camera, pause, rotation and full grid passed");
} finally {
  await browser.close();
}
