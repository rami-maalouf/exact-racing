// check narrow layouts and two simultaneous pointers on the browser build.
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";
import { started } from "./started.mjs";
const browser = await chromium.launch({ channel: "chromium", headless: true });
try {
  const page = await browser.newPage({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1.5,
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() =>
    addEventListener("DOMContentLoaded", () => (window.fit = document.querySelector("meta[name=viewport]").content)),
  );
  const shot = async (name) => {
    if (process.env.SHOTS)
      await page.screenshot({ path: join(process.env.SHOTS, "touch-" + name + ".jpg"), quality: 94 });
  };
  const button = (id, group = "#garage") => page.locator(group + ' [data-action="' + id + '"]');
  const read = () =>
    page.evaluate(() => JSON.parse(document.querySelector("[data-testid=race-state]").textContent));
  const session = await page.context().newCDPSession(page);
  const point = async (locator, id) => {
    const { x, y, width, height } = await locator.boundingBox();
    return { x: x + width / 2, y: y + height / 2, id };
  };
  const finger = (key, id) => point(page.locator('[data-key="' + key + '"]'), id);
  const touch = (type, touchPoints = []) => session.send("Input.dispatchTouchEvent", { type, touchPoints });
  const doubleTap = async (locator) => {
    const at = await point(locator, 1);
    for (let i = 0; i < 2; i++) {
      await touch("touchStart", [at]);
      await touch("touchEnd");
    }
    assert.equal(await page.evaluate(() => visualViewport.scale), 1);
  };
  await page.goto(process.argv[2] || "http://127.0.0.1:8794/");
  await page.waitForSelector("#garage");
  await started(page);
  // before the first picture the car still stands as its file has it.
  await page.waitForSelector("#racing.drawn");
  // safari finds a finger beside the place that it touches when the page reaches under the camera only later.
  const [first, now] = await page.evaluate(() => [window.fit, document.querySelector("meta[name=viewport]").content]);
  assert(first.includes("viewport-fit=cover") && first === now, "the page reaches under the camera too late: " + first);
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [844, 390],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(150);
    const box = await button("watch").boundingBox();
    assert(box.y + box.height <= height + 1);
    await shot(String(width));
  }
  await page.setViewportSize({ width: 390, height: 844 });
  // keep the button layout for the rotation and pedal checks, even in landscape.
  await button("controls").tap();
  await page.tap('button[data-steering="buttons"]');
  await page.tap("#controllers [data-close]");
  // read the drawn chassis rather than an input flag or the slowly drifting menu camera: where its nose points, and
  // which rows of the page it reaches.
  const chassis = () =>
    page.evaluate(async () => {
      const { Box3, Scene, Vector3 } = await import("/deck/three.js");
      const previous = Scene.prototype.onAfterRender;
      let seen;
      Scene.prototype.onAfterRender = function (renderer, scene, camera, ...rest) {
        this.traverseVisible((mesh) => {
          // a car that is only drawn to prepare its shaders still stands at the origin of the world.
          if (mesh.name !== "Chassis" || Math.hypot(...mesh.getWorldPosition(new Vector3()).toArray()) < 5) return;
          const { min, max } = new Box3().setFromObject(mesh);
          const row = (y) =>
            ((1 - new Vector3((min.x + max.x) / 2, y, (min.z + max.z) / 2).project(camera).y) / 2) * innerHeight;
          seen = { nose: mesh.getWorldDirection(new Vector3()).toArray(), high: row(max.y), low: row(min.y) };
        });
        previous.call(this, renderer, scene, camera, ...rest);
      };
      try {
        for (let i = 0; i < 120 && !seen; i++) await new Promise(requestAnimationFrame);
        return seen;
      } finally {
        Scene.prototype.onAfterRender = previous;
      }
    });
  // a half turn should reverse its forward axis.
  const { nose: forward } = await chassis();
  await touch("touchStart", [{ x: 276, y: 342, id: 1 }]);
  await touch("touchMove", [{ x: 120, y: 342, id: 1 }]);
  await touch("touchEnd");
  const { nose: rear } = await chassis();
  assert(forward.reduce((dot, value, i) => dot + value * rear[i], 0) < -0.99);
  assert.equal((await read()).phase, "menu");
  await shot("rotated");
  // the text and its selected background must change on the same frame.
  const selection = (id) =>
    button(id).evaluate((el) => {
      const style = getComputedStyle(el);
      return [el.getAttribute("aria-pressed"), style.color, style.backgroundColor];
    });
  const selected = await selection("formula");
  assert.equal(await button("gt").textContent(), "911 GT3");
  assert.equal(selected[0], "true");
  for (const id of ["formula", "trial", "gt", "race", "formula"]) {
    await button(id).tap();
    await page.waitForSelector(".vehicle-choice:not([aria-busy=true])");
    assert.deepEqual(await selection(id), selected);
    if (id === "trial") await shot("trial");
  }
  await doubleTap(button("more-laps"));
  assert.equal(await page.textContent("#laps b"), "4 laps");
  await doubleTap(button("fewer-laps"));
  assert.equal(await page.textContent("#laps b"), "2 laps");
  await button("launch").tap();
  await page.waitForSelector("#hud");
  await shot("grid");
  // the gear selector and the target speed first appear together at lights out.
  await page.setViewportSize({ width: 320, height: 568 });
  await page.waitForSelector("#target");
  const gear = button("reverse", "#hud");
  await gear.waitFor({ state: "visible" });
  const rect = await gear.boundingBox();
  assert(rect.height >= 44);
  for (const id of ["#minimap", "#dash", "#target", ".touch"]) {
    const other = await page.locator(id).boundingBox();
    assert(
      rect.x + rect.width <= other.x ||
        other.x + other.width <= rect.x ||
        rect.y + rect.height <= other.y ||
        other.y + other.height <= rect.y,
      "gear selector covers " + id,
    );
  }
  await shot("stopped");
  const camera = button("camera", "#hud");
  await doubleTap(camera);
  await page.waitForSelector('#hud[data-camera="cockpit"]');
  for (const width of [844, 568, 480]) {
    await page.setViewportSize({ width, height: width === 844 ? 390 : 320 });
    await page.waitForTimeout(130);
    const steering = await page.locator('[data-key="right"]').boundingBox();
    const map = await page.locator("#minimap").boundingBox();
    const dash = await page.locator("#dash").boundingBox();
    const brakeBox = await page.locator('[data-key="brake"]').boundingBox();
    const reverse = await gear.boundingBox();
    assert(steering.x + steering.width <= map.x);
    assert(map.x + map.width <= reverse.x && reverse.x + reverse.width <= dash.x);
    assert(dash.x + dash.width <= brakeBox.x, "keep the brake button clear");
    await shot("cockpit-" + width);
  }
  await camera.tap();
  assert.equal(await page.getAttribute("#hud", "data-camera"), "chase");
  await page.setViewportSize({ width: 320, height: 568 });
  await gear.tap();
  await page.waitForFunction(() => document.querySelector("#gear").textContent === "R");
  await gear.tap();
  await page.waitForFunction(() => document.querySelector("#gear").textContent === "1");
  await page.setViewportSize({ width: 390, height: 844 });
  const gas = await finger("gas", 1),
    right = await finger("right", 2);
  await touch("touchStart", [gas]);
  await page.waitForFunction(
    () => JSON.parse(document.querySelector("[data-testid=race-state]").textContent).cars[0].speed > 6,
    null,
    { timeout: 9500 },
  );
  await touch("touchStart", [gas, right]);
  await page.waitForTimeout(220);
  const c = (await read()).cars[0];
  assert(c.throttle > 0.9 && c.steer > 0.25, JSON.stringify(c));
  await shot("driving");
  const brake = await finger("brake", 1),
    left = await finger("left", 2);
  await touch("touchMove", [brake, left]);
  const expectInput = (gas, brake, direction) =>
    page.waitForFunction(
      ([gas, brake, direction]) => {
        const c = JSON.parse(document.querySelector("[data-testid=race-state]").textContent).cars[0];
        return c.throttle === gas && c.brake === brake && Math.abs(c.steer - direction) < 0.05;
      },
      [gas, brake, direction],
      { timeout: 2500 },
    );
  await expectInput(0, 1, -1);
  await touch("touchMove", [gas, right]);
  await expectInput(1, 0, 1);
  await touch("touchStart", [gas, right, await finger("brake", 3)]);
  await expectInput(0, 1, 1);
  await shot("brake");
  await touch("touchEnd");
  await expectInput(0, 0, 0);
  // steering and looking around together must leave the page at its original scale.
  const pinch = async (start, end) => {
    const pair = (d) => [
      { x: 195 - d, y: 410, id: 1 },
      { x: 195 + d, y: 410, id: 2 },
    ];
    await touch("touchStart", pair(start));
    for (let i = 1; i <= 10; i++) await touch("touchMove", pair(start + ((end - start) * i) / 10));
    await touch("touchEnd");
  };
  await pinch(54, 145);
  assert.equal(await page.evaluate(() => visualViewport.scale), 1);
  // if the browser already magnified the page, a pinch must get the driver back.
  await session.send("Emulation.setPageScaleFactor", { pageScaleFactor: 2 });
  await page.waitForFunction(
    () => visualViewport.scale === 2 && getComputedStyle(document.querySelector("#asphalt")).touchAction !== "none",
  );
  await pinch(145, 32);
  await page.waitForFunction(() => visualViewport.scale === 1);
  // a secondary touch has no click. pause must still open with the other thumb on the gas.
  await touch("touchStart", [gas]);
  await touch("touchStart", [gas, await point(button("pause", "#hud"), 2)]);
  await touch("touchEnd");
  await page.waitForSelector("#pause");
  await shot("pause");
  await page.setViewportSize({ width: 844, height: 390 });
  await button("pause", "#pause").tap();
  await page.waitForTimeout(200);
  await shot("wide");
  await touch("touchStart", [await finger("brake", 3)]);
  await page.waitForTimeout(150);
  assert((await read()).cars[0].brake > 0.9);
  await touch("touchEnd");
  // a phone on its side gives the ends of its screen to a camera, round corners and the bar of the system. the scene lies
  // under them, and nothing that a player presses does.
  const screen = { width: 874, height: 338 },
    ends = { left: 62, right: 62, bottom: 21 };
  await page.setViewportSize(screen);
  await session.send("Emulation.setSafeAreaInsetsOverride", { insets: ends });
  const clear = async (group) => {
    await page.waitForTimeout(250);
    const covered = await page.locator(group + " button:visible").evaluateAll(
      (buttons, { left, right, bottom }) =>
        buttons
          .filter((button) => {
            if (button.closest(".venues")) return false;
            const box = button.getBoundingClientRect();
            return box.left < left || box.right > innerWidth - right || box.bottom > innerHeight - bottom || box.top < 0;
          })
          .map((button) => button.getAttribute("aria-label") || button.textContent),
      ends,
    );
    assert.deepEqual(covered, [], "the end of the screen covers a button of " + group);
  };
  assert.equal(await page.evaluate(() => document.querySelector("#asphalt").getBoundingClientRect().width), screen.width);
  await clear("#hud");
  await button("pause", "#hud").tap();
  await clear("#pause");
  await shot("pause-side");
  await button("menu", "#pause").tap();
  await page.waitForSelector("#racing.drawn");
  await button("race").tap();
  await clear("#garage");
  await shot("garage-side");
  await session.send("Emulation.setSafeAreaInsetsOverride", { insets: {} });
  // upright, the car stands between the name of the circuit and the choices, for a race and for the shorter list of a trial.
  for (const [width, height] of [
    [402, 714],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    for (const id of ["race", "trial"]) {
      await button(id).tap();
      await page.waitForTimeout(900);
      const { high, low } = await chassis();
      const name = await page.locator("#garage h1").boundingBox();
      const choices = await page.locator("#garage .settings").boundingBox();
      const where = `${id} at ${width} by ${height}: ${[name.y + name.height, high, low, choices.y].map(Math.round)}`;
      assert(high > name.y + name.height - 4 && low < choices.y + 4, "the page covers the car, " + where);
      await shot(`car-${id}-${height}`);
    }
  }
  assert.deepEqual(errors, []);
  console.log(
    "touch launch, double taps, zoom recovery, reverse, steering, pedals, two-thumb pause, rotation and safe areas passed",
  );
} finally {
  await browser.close();
}
