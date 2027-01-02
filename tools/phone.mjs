// drive an actual game with another browser. no account, mock relay or writes to the sim.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium, firefox, webkit } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { connectGamepad } from "./gamepad.mjs";

const gameUrl = new URL(process.argv[2] || "http://127.0.0.1:8795/");
const localRelay = ["localhost", "127.0.0.1"].includes(gameUrl.hostname) && gameUrl.port !== "8794";
const engine = process.env.BROWSER || "chromium";
const browser = await chromium.launch({ channel: "chromium", headless: true });
const mobile = engine === "chromium" ? browser : await ({ firefox, webkit })[engine].launch({ headless: true });
const game = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const options = { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: engine !== "firefox" };
const phone = await mobile.newPage(options);
const errors = [];
const requests = [];
for (const page of [game, phone]) {
  page.setDefaultTimeout(12500);
  // the local copy of the hosting needs its time for all files when the machine is full.
  page.setDefaultNavigationTimeout(60000);
  page.on("pageerror", e => errors.push(e.message));
}
phone.on("request", req => requests.push(new URL(req.url()).pathname));
const shot = async (page, name) => {
  if (process.env.SHOTS) await page.screenshot({
    path: join(process.env.SHOTS, engine + "-" + name + ".jpg"), quality: 94,
    mask: [page.locator("#pair-code img, #pair-code b, #pair-code span, #code:not(:placeholder-shown), .invite strong")],
  });
};
const wait = condition => game.waitForFunction(condition);
const command = name => phone.tap('[data-command="' + name + '"]');
const action = name => game.click('[data-action="' + name + '"]:visible');
const controller = game.locator("#controllers");
async function invite() {
  await action("controls");
  await game.click('[data-tab="phone"]');
  const qr = game.locator("#pair-code img");
  await qr.waitFor();
  await qr.evaluate(img => img.decode());
  const png = PNG.sync.read(await qr.screenshot());
  const url = jsQR(new Uint8ClampedArray(png.data), png.width, png.height)?.data;
  assert(url, "rendered QR must be readable");
  const { origin, pathname, hash } = new URL(url);
  assert.equal(pathname, "/controller/");
  assert.equal(origin, gameUrl.port === "8794" ? "https://race.opencitystreets.com" : gameUrl.origin);
  const grant = new URLSearchParams(hash.slice(1));
  assert(grant.get("token")?.length === 36, "missing QR grant");
  const digits = await game.textContent("#pair-code b");
  assert(grant.get("code") === digits.replace(" ", ""));
  await shot(game, "invitation");
  return { url, digits, manual: origin + pathname };
}

async function connected(manual) {
  await phone.waitForSelector("#menu");
  await controller.waitFor({ state: "hidden" });
  assert(phone.url() === manual, "the one-use grant must leave the phone address bar immediately");
  assert(!requests.some(path => /account|driver|runs|\.wasm|asphalt|three\.js/.test(path)), "phone loaded private data or game assets");
  await game.locator('#garage [data-linked]').waitFor();
}

async function hold(key) {
  const box = await phone.locator('[data-key="' + key + '"]').boundingBox();
  await phone.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await phone.mouse.down();
}

async function twoThumbs() {
  const cdp = await phone.context().newCDPSession(phone);
  const point = async (selector, id) => {
    const rect = await phone.locator(selector).boundingBox();
    return { id, x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  };
  const touch = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  const gas = await point('[data-key="gas"]', 1);
  const wheel = await point("[data-wheel]", 2);
  const brake = await point('[data-key="brake"]', 1);
  await touch("touchStart", gas);
  await touch("touchStart", gas, wheel);
  wheel.x -= 50;
  await touch("touchMove", gas, wheel);
  await wait(() => car().steer < -0.25 && car().throttle === 1);
  await touch("touchMove", brake, wheel);
  await wait(() => car().steer < -0.25 && car().throttle === 0 && car().brake === 1);
  await touch("touchCancel");
  await wait(() => car().steer === 0 && car().throttle === 0 && car().brake === 0);
  await cdp.detach();
}

async function layout(name) {
  for (const [width, height] of [[320,568],[390,844],[568,320],[667,375],[844,390]]) {
    await phone.setViewportSize({ width, height });
    await phone.waitForTimeout(90);
    if (name === "road") {
      const [wheel, brake, gas] = await Promise.all(["[data-wheel]", '[data-key="brake"]', '[data-key="gas"]']
        .map(s => phone.locator(s).boundingBox()));
      assert(wheel.x >= 0 && wheel.x + wheel.width <= brake.x, "steering in pedal area at width " + width);
      assert(gas.x + gas.width <= width && gas.width > 55 && brake.width > 55, "pedal clipped at width " + width);
      assert(Math.abs(brake.width - gas.width) < 2, "unequal pedals at width " + width);
    }
    await shot(phone, name + "-" + width);
  }
}

async function duel() {
  await game.keyboard.press("Escape");
  await game.waitForSelector("#pause");
  await action("menu");
  await game.waitForSelector("#garage");
  const invitation = await invite();
  await phone.goto(invitation.url);
  await connected(invitation.manual);
  const choose = async (direction, label) => {
    await command(direction);
    await phone.waitForFunction(text => document.querySelector("#selection").textContent === text, label);
  };
  await command("up");
  await phone.waitForFunction(() => document.querySelector("#selection").textContent.startsWith("Time trial setup"));
  await choose("up", "Time trial");
  await choose("right", "Multiplayer");
  await choose("select", "Join public race");
  await choose("down", "Create private room");
  await choose("select", "Ready to race");
  const room = await game.textContent("#multiplayer .invite strong");
  const rival = await browser.newPage({ viewport: { width: 1120, height: 768 } });
  const pad = await connectGamepad(rival, { id: "Xbox Wireless Controller" });
  await rival.goto(new URL("/#join-" + room, gameUrl).href);
  await rival.waitForSelector(".lobby");
  await command("select");
  await rival.waitForSelector(".prepared");
  // the roster is visible while the joining driver is still loading the circuit.
  await rival.waitForSelector('[data-room="ready"]:enabled');
  await rival.evaluate(() => navigator.getGamepads()[0].buttons[0] = { value: 1, pressed: true });
  await rival.waitForSelector("#hud");
  await phone.waitForSelector("#drive");
  await phone.tap("#map-mode");
  await phone.waitForSelector("#map svg");
  await hold("gas");
  await pad(0, 0.77);
  await wait(() => race().online && race().cars.length === 2 && race().cars.every(c => c.speed > 8));
  // a wait with a promise in it ends at once, so the page gets its helper first.
  await rival.evaluate(async () => (window.race = (await import("/deck/racing.js")).telemetry) && null);
  await rival.waitForFunction(() => {
    const s = race();
    return s.cars[0].throttle > 0.64 && s.cars[0].throttle < 0.8 && s.cars[1].throttle === 1;
  });
  assert.equal(await phone.locator("#map circle:visible").count(), 2);
  await shot(phone, "duel");
  await phone.mouse.up();
  await command("pause");
  await wait(() => race().paused && car().brake > 0.95);
  await phone.waitForSelector("#menu");
  await command("back");
  await wait(() => !race().paused && car().brake === 0);
  await phone.tap("#disconnect");
  for (const p of [game, rival]) {
    await p.click('#hud [data-action="pause"]');
    await p.click('#pause [data-action="menu"]');
    await p.waitForSelector("#garage");
  }
  await rival.close();
  console.log("phone and Xbox guests selected a private race, started, saw both cars move and left safely");
}

await phone.addInitScript(() => {
  Object.defineProperty(window, "DeviceOrientationEvent", { value: { requestPermission: async () => "granted" } });
  window.turn = value => {
    const angle = screen.orientation?.angle ?? window.orientation ?? 0;
    const beta = value * Math.sin(angle * Math.PI / 180);
    const gamma = value * Math.cos(angle * Math.PI / 180);
    window.dispatchEvent(Object.assign(new Event("deviceorientation"), { beta, gamma }));
  };
  const Socket = window.WebSocket;
  window.WebSocket = class extends Socket {
    constructor(...args) {
      super(...args);
      window.wheelSocket = this;
    }
    send(data) {
      if (!window.stalled) super.send(data);
    }
  };
});

try {
  const localPad = await connectGamepad(game, { id: "DualSense Wireless Controller", connected: false });
  await game.goto(gameUrl.href);
  await game.waitForSelector("#garage");
  await game.evaluate(async () => {
    const { telemetry } = await import("/deck/racing.js");
    window.race = telemetry;
    window.car = () => telemetry().cars[0];
  });
  const first = await invite();
  await phone.goto(first.manual);
  await layout("pair");
  await phone.tap("#code");
  await phone.fill("#code", first.digits.slice(0, 3));
  assert(await phone.locator("#code:focus").count(), "the input must keep focus while the code is incomplete");
  await phone.fill("#code", first.digits);
  assert(!await phone.locator("#code:focus").count(), "dismiss the mobile keyboard when all six digits are entered");
  assert(await phone.isVisible("#connect"), "entering digits alone must not attempt a connection");
  await phone.tap("#connect button");
  await game.waitForSelector("#accept-phone");
  await phone.waitForFunction(() => document.querySelector("#title").textContent.startsWith("Match"));
  assert((await game.textContent("#pair-title")) === (await phone.textContent("#title")));
  assert(!await phone.isVisible("#deck"));
  await game.click("#accept-phone");
  await connected(first.manual);
  await layout("menu");
  await phone.tap("#disconnect");
  await wait(() => !document.querySelector("[data-linked]"));
  await phone.waitForSelector("#code");
  console.log("manual approval, menu, and disconnect passed");
  if (localRelay) {
    const request = await invite();
    await phone.fill("#code", request.digits);
    await phone.tap("#connect button");
    await game.waitForSelector("#accept-phone");
    assert.equal(await game.textContent("#pair-button"), "Decline");
    await game.click("#pair-button");
    await phone.waitForSelector("#connect:not([hidden])");
    assert(!await phone.isVisible("#deck"));
    assert(!await game.locator("#garage [data-linked]").count());
    await game.click("#controllers [data-close]");
    console.log("declining a request cancelled pairing on both screens");
  }
  const second = await invite();
  await phone.goto(second.url, { waitUntil: "commit" });
  await connected(second.manual);
  if (localRelay) {
    const other = await mobile.newPage(options);
    await other.goto(second.url, { waitUntil: "commit" });
    await other.waitForSelector("#connect:not([hidden])");
    assert(!await other.isVisible("#deck"));
    await other.close();
    console.log("the local relay rejected a second device using the redeemed invitation");
  }
  await action("account");
  await phone.waitForSelector("#waiting");
  await game.keyboard.press("Escape");
  await phone.waitForSelector("#menu");
  await localPad(0, 0);
  await wait(() => document.querySelector("#pad-name").textContent === "PlayStation connected");
  // up goes to setup, then the current session. "Race setup" starts with "Race" too, so only the whole name counts:
  // otherwise the button comes up again before the game has seen it.
  for (const [button, label] of [[12, "Race setup"], [12, "Race"], [15, "Time trial"]]) {
    await game.evaluate(i => navigator.getGamepads()[0].buttons[i].pressed = true, button);
    await phone.waitForFunction(text => document.querySelector("#selection").textContent.split(",")[0] === text, label);
    await game.evaluate(i => navigator.getGamepads()[0].buttons[i].pressed = false, button);
    await game.waitForTimeout(100);
  }
  await command("select");
  await wait(() => document.querySelector('[data-action="trial"]').getAttribute("aria-pressed") === "true");
  await command("down");
  await phone.waitForFunction(() => document.querySelector("#selection").textContent.startsWith("Time trial setup"));
  await command("down");
  await phone.waitForFunction(() => document.querySelector("#selection").textContent === "Start time trial 2 laps");
  await command("select");
  await phone.waitForSelector("#drive");
  await layout("road");
  await game.waitForSelector("#target");
  assert.equal(await phone.locator('[data-command="reverse"]').count(), 0);
  await hold("brake");
  await wait(() => car().gear === 0 && car().speed < -1);
  await phone.waitForFunction(() => document.querySelector("#gear").textContent === "R");
  await phone.mouse.up();
  await hold("gas");
  await wait(() => car().gear === 1);
  await wait(() => car().speed > 8);
  await phone.waitForFunction(() => Number(document.querySelector("#speed").textContent) > 20);
  await shot(phone, "accelerating");
  await phone.mouse.up();
  await phone.tap("#map-mode");
  await phone.waitForSelector("#map svg");
  const marker = await phone.getAttribute("#map circle:last-child", "cy");
  await phone.waitForFunction(y => document.querySelector("#map circle:last-child").getAttribute("cy") !== y, marker);
  await shot(phone, "live-map");
  await phone.tap("#map-mode");
  await hold("gas");
  await wait(() => car().throttle === 1);
  await phone.evaluate(() => window.stalled = true);
  await wait(() => car().throttle === 0);
  await phone.mouse.up();
  await phone.evaluate(() => window.stalled = false);
  await hold("brake");
  await wait(() => car().brake === 1);
  await phone.mouse.up();
  await wait(() => car().brake === 0);
  await localPad(-0.6, 1);
  await wait(() => car().throttle === 1 && car().steer < -0.3);
  await hold("brake");
  await wait(() => car().throttle === 0 && car().brake === 1 && car().steer < -0.3);
  await localPad(0, 0, false);
  await phone.mouse.up();
  await wait(() => car().brake === 0 && car().steer === 0);
  const wheel = await phone.locator("[data-wheel]").boundingBox();
  await phone.mouse.move(wheel.x + wheel.width / 2, wheel.y + 40);
  await phone.mouse.down();
  await phone.mouse.move(wheel.x + wheel.width * 0.82, wheel.y + 40);
  await wait(() => car().steer > 0.4);
  await phone.mouse.up();
  await wait(() => car().steer === 0);
  await phone.tap("#tilt-mode");
  await phone.evaluate(() => turn(0));
  await phone.evaluate(() => turn(-30));
  await wait(() => car().steer < -0.8);
  await phone.tap("#wheel-mode");
  await wait(() => car().steer === 0);
  if (engine === "chromium") await twoThumbs();
  await command("camera");
  await command("pause");
  await game.waitForSelector("#pause");
  assert.equal(await game.textContent('#pause [data-action="camera"] b'), "nose");
  await phone.waitForSelector("#menu");
  await command("back");
  await phone.waitForSelector("#drive");
  await hold("gas");
  await wait(() => car().throttle === 1);
  await phone.evaluate(() => wheelSocket.close());
  await wait(() => car().throttle === 0);
  await phone.waitForSelector("#pair");
  await phone.mouse.up();
  if (process.env.DUEL === "1") await duel();
  assert.deepEqual(errors, []);
  console.log(engine, "QR pairing, private menus, time trial, live dash, stale input, braking, wheel, tilt, pause and socket release passed");
} catch (error) {
  for (const [page, name] of [[phone, "phone"], [game, "game"]]) await shot(page, name + "-failed").catch(() => {});
  console.error("game", await game.evaluate(() => [document.hasFocus(), document.querySelector("#pair-title")?.textContent.split(" ")[0],
    window.race?.()?.phase, window.car?.()?.steer, window.car?.()?.throttle]));
  console.error("phone", await phone.evaluate(() => [document.querySelector("#title")?.textContent.split(" ")[0],
    document.querySelector("#selection")?.textContent, document.querySelector("#drive")?.hidden]));
  console.error(errors);
  throw error;
} finally {
  if (browser !== mobile) await mobile.close();
  await browser.close();
}
