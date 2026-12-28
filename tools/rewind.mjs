// crash the car as a player would, and take the race back with a key, a controller and a finger. the parts run side by side.
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";
import { connectGamepad } from "./gamepad.mjs";
import { started } from "./started.mjs";

const url = process.argv[2] ?? "http://127.0.0.1:8794/";
const browser = await chromium.launch({ channel: "chromium", headless: true });
const label = '#rescue [data-action="rewind"]';

async function open(name, options, before) {
  const page = await browser.newPage(options);
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await before?.(page);
  await page.goto(url);
  await page.waitForSelector("#garage");
  if (name !== "webgl") await started(page);
  await page.evaluate(async () => {
    const { telemetry } = await import("/deck/racing.js");
    window.game = telemetry;
  });
  const read = () => page.evaluate(() => window.game());
  const when = async (test, arg) => (await page.waitForFunction(test, arg)).jsonValue();
  const shot = async (part) => {
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `rewind-${name}-${part}.jpg`), quality: 92 });
  };
  const click = (id, section = "garage") => page.click(`#${section} [data-action="${id}"]`);
  const trouble = () => when(() => { const s = window.game(); return s.trouble && !document.querySelector("#rescue").hidden && s; });
  // the race is back when it goes forward again.
  async function back(from) {
    const film = await when(() => { const s = window.game(); return s.rewinding && s; });
    assert.equal(film.trouble, "");
    await shot("film");
    const place = await when((t) => { const s = window.game(); return !s.rewinding && s.time < t && s; }, from.time);
    assert.equal(place.phase, "racing");
    assert.equal(place.assisted, false);
    assert.ok(from.time - place.time > 2.4, "back by " + (from.time - place.time));
    assert.ok(place.cars[0].gravel === 0 && place.cars[0].hits <= from.cars[0].hits);
    await page.waitForSelector("#rescue", { state: "hidden" });
    await shot("back");
    return place;
  }
  return { page, read, when, shot, click, trouble, back, errors };
}

// the note covers nothing else that the driver reads or touches.
async function apart(page, width, height) {
  const note = await page.locator("#rescue").boundingBox();
  assert.ok(note, "the note left too early");
  assert.ok(note.x >= 0 && note.x + note.width <= width, "the note leaves the screen of " + width);
  const others = ["#minimap", "#dash", "#target", ".touch", ".buttons", "#position", "#order", "#near", "#gap", "#clock", "#split", "#direction"];
  for (const other of others) {
    const box = await page.locator("#hud " + other).boundingBox();
    const free = !box || !box.width || !box.height || note.x + note.width <= box.x || box.x + box.width <= note.x || note.y + note.height <= box.y || box.y + box.height <= note.y;
    assert.ok(free, `the note covers ${other} at ${width} by ${height}`);
  }
}

async function keyboard(name) {
  const { page, read, when, shot, click, trouble, back, errors } = await open(name, { viewport: { width: 1440, height: 900 } }, (page) =>
    name === "webgl" && page.addInitScript(() => Object.defineProperty(navigator, "gpu", { value: undefined })));
  await click("race");
  await click("launch");
  await page.waitForSelector("#hud");
  assert.equal(await page.isVisible("#rescue"), false);
  await page.keyboard.down("w");
  const crash = await trouble();
  await shot("note");
  await apart(page, 1440, 900);
  assert.match(await page.innerText("#rescue"), /^(Off the track|Spun around|Crash)\s+R\s*Rewind\s+Shift R\s*Restart$/);
  await page.keyboard.press("r");
  const place = await back(crash);
  assert.equal(place.cars.length, crash.cars.length);
  // the same mistake again, and a click this time.
  const again = await trouble();
  await page.click(label);
  await back(again);
  await page.keyboard.press("Shift+R");
  const grid = await when(() => { const s = window.game(); return s.phase === "grid" && s; });
  assert.ok(grid.time === 0 && !grid.assisted && grid.cars.every((c) => c.speed === 0));
  // without the choice everything is as before.
  await page.keyboard.press("Escape");
  await page.waitForSelector("#pause");
  await shot("pause");
  assert.equal(await page.textContent('#pause [data-action="rewinds"] b'), "on");
  await click("rewinds", "pause");
  assert.equal(await page.textContent('#pause [data-action="rewinds"] b'), "off");
  assert.equal(await page.isVisible(".rewind-key"), false);
  await page.keyboard.press("Escape");
  // the menu let go of the gas.
  await page.keyboard.up("w");
  await page.keyboard.down("w");
  await when(() => window.game().trouble);
  assert.equal(await page.isVisible("#rescue"), false);
  await page.keyboard.press("r");
  await when(() => window.game().phase === "grid");
  assert.equal((await read()).assisted, false);
  await page.reload();
  await page.waitForSelector("#garage");
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("exact-racing:setup")).rewind), false);
  return errors;
}

async function controller() {
  let drive;
  const { page, shot, click, trouble, back, errors } = await open("pad", { viewport: { width: 1280, height: 800 } }, async (page) => {
    drive = await connectGamepad(page, { id: "Xbox Wireless Controller" });
  });
  await click("trial");
  await click("launch");
  await page.waitForSelector("#target");
  await drive(0, 0);
  await page.waitForTimeout(100);
  await drive(0, 1);
  const crash = await trouble();
  await shot("note");
  assert.match(await page.innerText("#rescue"), /^\S.*\s+B\s*Rewind$/);
  const press = (value) => page.evaluate((value) => (window.controller.buttons[1] = { pressed: value, value: +value }), value);
  await press(true);
  await back(crash);
  await press(false);
  return errors;
}

async function touch() {
  const { page, shot, click, trouble, back, errors } = await open("touch", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await click("race");
  await click("launch");
  await page.waitForSelector("#target");
  const input = await page.context().newCDPSession(page);
  const finger = async (selector, id) => {
    const { x, y, width, height } = await page.locator(selector).boundingBox();
    return { x: x + width / 2, y: y + height / 2, id };
  };
  const send = (type, touchPoints) => input.send("Input.dispatchTouchEvent", { type, touchPoints });
  const gas = await finger('[data-key="gas"]', 1);
  await send("touchStart", [gas]);
  const crash = await trouble();
  await shot("note");
  // one thumb stays on the gas, and the other one asks for the way back.
  await send("touchStart", [gas, await finger(label, 2)]);
  await send("touchEnd", [gas]);
  await back(crash);
  await send("touchEnd", []);
  await trouble();
  for (const [width, height] of [[844, 390], [568, 320], [320, 568], [820, 1180]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(150);
    await shot(width + "x" + height);
    await apart(page, width, height);
  }
  return errors;
}

const parts = { keys: () => keyboard("keys"), webgl: () => keyboard("webgl"), pad: controller, touch };
const wanted = process.env.PART ? [process.env.PART] : Object.keys(parts);
const results = await Promise.allSettled(wanted.map((name) => parts[name]()));
await browser.close();
let failed = false;
results.forEach(({ value, reason }, i) => {
  const wrong = reason ?? (value.length ? Error(value.join("\n")) : null);
  failed ||= !!wrong;
  console.log(wanted[i], wrong ? wrong.stack : "passed");
});
process.exit(+failed);
