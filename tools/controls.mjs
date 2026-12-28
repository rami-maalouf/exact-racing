// simulate browser devices only. every assertion below reads the real game or its rendered controls.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium, firefox, webkit } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { connectGamepad } from "./gamepad.mjs";

const engine = process.env.BROWSER || "chromium";
const browser = await ({ chromium, webkit, firefox })[engine].launch({
  headless: true, ...(engine === "chromium" && { channel: "chromium" }),
});
const site = process.argv[2] || "http://127.0.0.1:8794/";
const errors = [];
async function load(page) {
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(site);
  await page.waitForSelector("#garage");
  await page.evaluate(async () => {
    const { telemetry } = await import("/deck/racing.js");
    window.driver = () => telemetry().cars[0];
    await document.fonts.ready;
  });
}
async function shot(page, name) {
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, engine + "-" + name + ".jpg"), quality: 94 });
}
const wait = (page, test) => page.waitForFunction(test, null, { timeout: 7500 });
const frame = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

async function gamepad(name, id) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const drive = await connectGamepad(page, { id, connected: false, haptics: true });
  async function button(index, value) {
    await page.evaluate(([index, value]) => controller.buttons[index] = { pressed: value, value: Number(value) }, [index, value]);
    await frame(page);
  }
  async function tap(index) {
    await button(index, true);
    await button(index, false);
  }
  try {
    await load(page);
    await page.keyboard.press("k");
    await page.waitForSelector("#controllers[open]");
    await shot(page, "waiting");
    await button(0, true);
    await drive(0.58, 0.6);
    await page.getByText(name + " connected", { exact: true }).first().waitFor();
    await button(0, false);
    await wait(page, () => document.querySelectorAll("#pad-meters i")[2].style.transform === "scaleX(0.6)");
    await shot(page, name + "-meters");
    await drive(0, 0);
    await tap(1);
    await page.waitForSelector("#garage");
    await wait(page, () => !document.querySelector("dialog[open]"));
    // setup opens on done. up visits each setting at its current choice.
    const at = () => page.locator("[data-pad-focus]").getAttribute("data-action");
    await tap(12);
    assert.equal(await at(), "configure");
    await tap(0);
    await tap(12);
    assert.equal(await at(), "ghost");
    await tap(12);
    assert.equal(await at(), "assist-standard");
    await tap(12);
    assert.equal(await at(), "rivals-club");
    await tap(14);
    await tap(0);
    assert.equal(await page.locator('.levels [aria-pressed="true"]').getAttribute("data-action"), "rivals-rookie");
    await tap(12);
    assert.equal(await at(), "start-ahead");
    await tap(12);
    assert.equal(await at(), "fewer-cars");
    await tap(0);
    assert.equal(await page.locator("#cars b").textContent(), "19 cars");
    await tap(1);
    await tap(12);
    assert.equal(await at(), "configure");
    await tap(12);
    assert.equal(await at(), "race");
    await tap(15);
    assert.equal(await at(), "trial");
    await tap(0);
    assert.equal(await page.locator("[data-action=trial]").getAttribute("aria-pressed"), "true");
    await tap(13);
    assert.equal(await at(), "configure");
    await tap(13);
    await tap(0);
    await page.waitForSelector("#hud");
    await page.waitForSelector("#target");
    await tap(3);
    assert.equal(await page.evaluate(() => driver().gear), 1);
    await drive(0, -0.7);
    await wait(page, () => driver().gear === 0 && driver().speed < -2);
    await drive(0, 1);
    await wait(page, () => driver().gear === 1 && driver().speed > 4);
    await drive(-0.64, 0.6);
    await wait(page, () => driver().steer < -0.3 && driver().throttle > 0.48 && driver().throttle < 0.56);
    await drive(0.7, -0.7);
    await wait(page, () => driver().steer > 0.3 && driver().brake > 0.55 && driver().brake < 0.7);
    await drive(0, 1);
    await wait(page, () => driver().throttle > 0.99);
    await button(4, true);
    await wait(page, () => document.querySelector("#target").hidden);
    await shot(page, name + "-rear");
    await button(4, false);
    await page.waitForSelector("#target");
    await page.keyboard.down("q");
    await wait(page, () => document.querySelector("#target").hidden);
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    await page.waitForSelector("#target");
    // a held key repeats when focus returns, without a new press.
    await page.keyboard.down("q");
    await wait(page, () => document.querySelector("#target").hidden);
    await page.keyboard.up("q");
    await page.waitForSelector("#target");
    await page.evaluate(() => controller.axes[2] = 0.8);
    await page.waitForTimeout(280);
    await shot(page, name + "-look");
    await page.evaluate(() => controller.axes[2] = 0);
    await tap(5);
    await tap(2);
    await tap(9);
    await page.waitForSelector("#pause");
    assert.equal(await page.locator('#pause [data-action="camera"] b').textContent(), "nose");
    assert.equal(await page.locator('#pause [data-action="line"] b').textContent(), "corners");
    await shot(page, name + "-pause");
    await tap(9);
    await page.waitForSelector("#hud");
    await wait(page, () => driver().throttle === 0);
    await drive(0, 0);
    await frame(page);
    await drive(0.8, 1);
    await wait(page, () => driver().throttle === 1 && driver().steer > 0.35);
    await drive(0.8, 1, false);
    await wait(page, () => driver().throttle === 0 && driver().steer === 0);
    await page.keyboard.down("w");
    await wait(page, () => driver().throttle === 1);
    await page.keyboard.up("w");
    await page.keyboard.press("k");
    await page.waitForSelector("#controllers[open]");
    await page.keyboard.press("k");
    await page.waitForSelector("#pause");
    console.log(name, "wake, menu, reverse, analog axes, rear, camera, line, pause, disconnect and keyboard passed");
  } catch (error) {
    await shot(page, name + "-failed");
    console.error(name, await page.evaluate(() => [document.hasFocus(), document.querySelector("#pad-name")?.textContent,
      document.querySelector("[data-pad-focus]")?.outerHTML.slice(0, 95), window.driver?.()?.steer, window.driver?.()?.throttle]));
    throw error;
  } finally { await page.close(); }
}

async function mobile() {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await page.addInitScript(() => {
    window.motionAllowed = false;
    Object.defineProperty(window, "DeviceOrientationEvent", { value: {
      requestPermission: async () => motionAllowed ? "granted" : "denied",
    }, configurable: true });
    window.turnPhone = (beta, gamma) => {
      dispatchEvent(Object.assign(new Event("deviceorientation"), { beta, gamma }));
    };
  });
  try {
    await load(page);
    const controls = page.locator("#garage [data-action=controls]");
    await controls.tap();
    await page.tap('[data-steering="tilt"]');
    await wait(page, () => document.querySelector("#motion-note").textContent.includes("denied"));
    await shot(page, "denied");
    await page.evaluate(() => window.motionAllowed = true);
    await page.tap('button[data-steering="tilt"]');
    await wait(page, () => document.querySelector("#motion-note").textContent.includes("No motion"));
    assert.equal(await page.getAttribute('button[data-steering="buttons"]', "aria-pressed"), "true");
    await page.tap('button[data-steering="tilt"]');
    await page.evaluate(() => turnPhone(15, 5));
    await page.tap("[data-close]");
    await page.tap("#garage [data-action=launch]");
    await page.waitForSelector("#target");
    await page.evaluate(() => turnPhone(15, 33));
    await wait(page, () => driver().steer > 0.85);
    await shot(page, "tilt");
    await page.tap("#hud [data-wheel]");
    await page.evaluate(() => turnPhone(15, 33));
    await wait(page, () => Math.abs(driver().steer) < 0.01);
    await page.evaluate(() => turnPhone(15, 8));
    await wait(page, () => driver().steer < -0.5);
    const handle = await page.locator("#hud [data-wheel]").boundingBox();
    const row = handle.y + handle.height / 2;
    await page.mouse.move(handle.x + 55, row);
    await page.mouse.down();
    await page.mouse.move(handle.x + 90, row);
    await wait(page, () => driver().steer > 0.15 && driver().steer < 0.8);
    await page.mouse.up();
    await wait(page, () => driver().steer === 0);
    await shot(page, "wheel");
    if (engine === "chromium") {
      const cdp = await page.context().newCDPSession(page);
      const finger = (id, x, y) => ({ id, x, y });
      const touch = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
      const pedal = await page.locator('[data-key="gas"]').boundingBox();
      const right = finger(2, pedal.x + pedal.width / 2, pedal.y + 20);
      await touch("touchStart", finger(1, 82, 374));
      await touch("touchStart", finger(1, 82, 374), right);
      await touch("touchMove", finger(1, 30, 374), right);
      await wait(page, () => driver().throttle === 1 && driver().steer < -0.4);
      await touch("touchCancel");
      await wait(page, () => driver().throttle === 0 && driver().steer === 0);
    }
    await page.setViewportSize({ width: 844, height: 390 });
    await shot(page, "landscape");
    console.log(engine, "mobile permission denial, tilt, recenter, drag takeover and release passed");
  } catch (error) {
    await shot(page, "mobile-failed");
    console.error(await page.evaluate(() => [document.querySelector("#motion-note")?.textContent, document.querySelector("#hud")?.dataset.steering, window.driver?.()?.steer]));
    throw error;
  } finally { await page.close(); }
}

try {
  await gamepad("PlayStation", "DualSense Wireless Controller (Standard Gamepad Vendor: 054c Product: 0ce6)");
  await gamepad("Xbox", "Xbox Wireless Controller");
  await mobile();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
