// drive with two independent thumbs on the mobile build, including changes of orientation.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";

const browser = await chromium.launch({ channel: "chromium" });
try {
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1.5,
  });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const session = await page.context().newCDPSession(page);
  const touch = (type, ...touchPoints) => session.send("Input.dispatchTouchEvent", { type, touchPoints });
  const shot = async name => {
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, "analog-" + name + ".jpg"), quality: 94 });
  };
  const mode = name => page.waitForSelector('#hud[data-steering="' + name + '"]', { state: "attached", timeout: 5000 });
  const action = name => page.tap('[data-action="' + name + '"]:visible');
  const select = name => page.tap('button[data-steering="' + name + '"]');
  const resize = async (width, height) => {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(180);
  };
  await page.goto(process.argv[2] || "http://127.0.0.1:8794/");
  await page.waitForSelector("#garage");
  await mode("analog");
  await action("controls");
  await page.waitForSelector("#analog-guide");
  await shot("controls");
  await resize(568, 320);
  await shot("controls-short");
  await resize(390, 844);
  await mode("buttons");
  await shot("controls-tall");
  await resize(844, 390);
  await mode("analog");
  await page.tap("#controllers [data-close]");
  await action("launch");
  await page.waitForSelector("#hud");
  await page.evaluate(async () => {
    const { telemetry } = await import("/deck/racing.js");
    window.car = () => telemetry().cars[0];
  });
  await shot("grid");
  assert.equal(await page.locator(".steer-axis b").evaluate(el => getComputedStyle(el).opacity), "1");
  await touch("touchStart", { id: 1, x: 128, y: 276 });
  await hintsHidden();
  await touch("touchEnd");
  await hintsHidden();
  await page.waitForSelector("#target");
  await shot("idle");
  assert.equal(await page.locator("#hud .touch button:visible").count(), 0);
  const expectInput = (steer, pedal) => page.waitForFunction(([steer, pedal]) => {
    const c = car();
    return Math.abs(c.steer - steer) < 0.055 && Math.abs(c.throttle - Math.max(0, pedal)) < 0.04 &&
      Math.abs(c.brake - Math.max(0, -pedal)) < 0.04;
  }, [steer, pedal], { timeout: 3200 });
  async function instruments() {
    const box = selector => page.locator(selector).boundingBox();
    const dash = await box("#dash");
    const map = await box("#minimap");
    const steering = await box(".steer-axis i");
    const pedal = await box(".pedal-axis i");
    const { width, height } = page.viewportSize();
    assert(Math.abs(dash.x + dash.width / 2 - width / 2) < 1);
    assert(dash.y >= height * 0.65);
    assert(map.x + map.width <= (await box("#position")).x && map.y + map.height < height / 2);
    for (const track of [steering, pedal]) {
      assert(track.x >= dash.x && track.x + track.width <= dash.x + dash.width);
      assert(track.y >= dash.y && track.y + track.height <= dash.y + dash.height);
    }
    const speed = await box("#speed"), gear = await box("#gear");
    assert(steering.y >= speed.y + speed.height);
    assert(pedal.x >= gear.x + gear.width);
    const reverse = await box("#direction");
    if (reverse) {
      const clock = await box("#clock");
      assert(reverse.y + reverse.height < height / 2);
      if (clock) assert(reverse.x >= clock.x + clock.width);
    }
    return { steering, pedal };
  }
  function hintsHidden() {
    return page.waitForFunction(() =>
      [".steer-axis b", ".pedal-axis span"].every(s => getComputedStyle(document.querySelector(s)).opacity === "0"),
      null, { timeout: 800 });
  }
  const initial = await instruments();
  const left = (dx = 0, dy = 0) => ({ id: 1, x: 144 + dx, y: 286 + dy });
  const right = (dy = 0, dx = 0) => ({ id: 2, x: 704 + dx, y: 281 + dy });
  await touch("touchStart", left(), right());
  await touch("touchMove", left(3, -45), right(3, 50));
  await expectInput(0, 0);
  await touch("touchMove", left(35), right(-35));
  await expectInput(0.4, 0.5);
  await hintsHidden();
  assert.deepEqual(await instruments(), initial);
  await shot("turn");
  await touch("touchMove", left(-35), right(35));
  await expectInput(-0.4, -0.5);
  assert.deepEqual(await instruments(), initial);
  await shot("brake");
  await touch("touchMove", left(-78), right());
  await expectInput(-1, 0);
  await touch("touchMove", left(320), right(-80, -330));
  await expectInput(1, 1);
  await touch("touchEnd", left(320));
  await expectInput(0, 1);
  await touch("touchStart", right(-80, -330), { id: 3, x: 74, y: 206 });
  await expectInput(0, 1);
  await touch("touchMove", right(85), { id: 3, x: 145, y: 206 });
  await expectInput(1, -1);
  await touch("touchEnd", right(85));
  await expectInput(1, 0);
  await touch("touchCancel");
  await expectInput(0, 0);
  assert.equal(await page.locator(".axis.held").count(), 0);
  assert.equal(await page.evaluate(() => visualViewport.scale), 1);
  await hintsHidden();
  await action("camera");
  await action("camera");
  await page.waitForSelector('#hud[data-camera="cockpit"]');
  await instruments();
  await shot("cockpit");
  await resize(568, 320);
  await instruments();
  await shot("small");
  await action("pause");
  await page.tap('#pause [data-action="gears"]');
  await action("pause");
  await page.waitForSelector(".paddles");
  await hintsHidden();
  await shot("manual");
  for (const button of await page.locator(".paddles button").all()) {
    const { width, height } = await button.boundingBox();
    assert(width >= 44 && height >= 44);
    assert(await button.evaluate(el => {
      const { x, y, width, height } = el.getBoundingClientRect();
      return document.elementFromPoint(x + width / 2, y + height / 2) === el;
    }));
  }
  await resize(480, 320);
  await instruments();
  await shot("narrow");
  await action("pause");
  await page.tap('#pause [data-action="gears"]');
  await action("pause");
  await resize(874, 292);
  await session.send("Emulation.setSafeAreaInsetsOverride", { insets: { left: 62, right: 62, bottom: 21 } });
  await instruments();
  await shot("safe");
  await touch("touchStart", left(), right());
  await touch("touchMove", left(-70), right(-70));
  await expectInput(-1, 1);
  const pause = await page.locator('#hud [data-action="pause"]').boundingBox();
  await touch("touchStart", left(-70), right(-70), { id: 3, x: pause.x + pause.width / 2, y: pause.y + pause.height / 2 });
  await touch("touchEnd");
  await page.waitForSelector("#pause", { timeout: 3000 });
  assert.equal(await page.locator(".axis.held").count(), 0);
  await action("pause");
  await expectInput(0, 0);
  await action("camera");
  await page.waitForSelector('#hud[data-camera="chase"]');
  await touch("touchStart", right(-60));
  await touch("touchMove", right(-130));
  await page.waitForFunction(() => +document.querySelector("#speed").textContent >= 100, null, { timeout: 10000 });
  await instruments();
  await shot("fast");
  await touch("touchEnd");
  await session.send("Emulation.setSafeAreaInsetsOverride", { insets: {} });
  await resize(390, 844);
  await mode("buttons");
  await action("pause");
  await action("controls");
  await select("analog");
  await page.tap("#controllers [data-close]");
  await action("pause");
  await mode("analog");
  await shot("portrait");
  await resize(844, 390);
  await action("pause");
  await action("menu");
  await page.waitForSelector("#garage");
  await page.reload();
  await resize(390, 844);
  await mode("analog");
  await action("controls");
  await select("buttons");
  await page.reload();
  await resize(844, 390);
  await mode("buttons");
  assert.deepEqual(errors, []);
  console.log("analog steering, pedals, release, rotation and saved preferences passed");
} finally {
  await browser.close();
}
