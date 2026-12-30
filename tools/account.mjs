// run against the paired local workers. only wrangler's simulated inbox is read.
import assert from "node:assert/strict";
import { join } from "node:path";
import { signIn } from "./login.mjs";
import { chromium, firefox, webkit } from "../.exact/checkout/node_modules/playwright-core/index.mjs";

const url = process.argv[2] || "http://127.0.0.1:8795/";
const local = (address) => /^http:\/\/(127\.0\.0\.1|localhost):\d+\//.test(address);
assert(local(url));
const engine = { chromium, firefox, webkit }[process.env.RACING_BROWSER || "chromium"];
const browser = await engine.launch({ channel: engine === chromium ? "chromium" : undefined, headless: true });
const handle = "Pilot_" + crypto.randomUUID().slice(0, 8);
const errors = [];
const shot = async (page, name) => {
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, name + ".jpg"), quality: 91 });
};
const profile = (page, name) => page.locator('[data-profile="' + name + '"]').click();
async function open(settings = {}) {
  const page = await (await browser.newContext(settings)).newPage();
  page.on("pageerror", error => errors.push(error.message));
  // the local copy of the hosting needs its time for all files when the machine is full.
  page.setDefaultTimeout(60000);
  await page.goto(url);
  await page.locator("#garage").waitFor();
  return page;
}
const driver = page => page.evaluate(async () => (await fetch("/api/driver")).json());

try {
  const first = await open();
  const initial = await driver(first);
  assert(!initial.player && /^Guest /.test(initial.guest));
  // exercise a real indexeddb guest recording, an earlier personal best, and
  // a drive larger than a single sqlite row without modifying the simulation.
  // the garage opens before the simulation has put its cars on the road.
  const awake = () =>
    first.evaluate(async () => {
      const { telemetry } = await import("/deck/racing.js");
      while (!telemetry().cars.length) await new Promise(requestAnimationFrame);
    });
  await awake();
  await first.evaluate(async () => {
    const { raceBook } = await import("/deck/runs.js");
    const { recorder } = await import("/deck/recording.js");
    const { surveyed } = await import("/deck/track.js");
    const track = await surveyed("aurelia");
    const capture = recorder();
    const state = (await import("/deck/racing.js")).telemetry();
    Object.assign(state, { circuit: "aurelia", formula: false, model: "m3", place: 3, time: 0, sectors: Array(6).fill(65), trial: false });
    for (let i = 0; i <= 7800; i++) {
      state.time = i / 20;
      state.phase = i === 7800 ? "finished" : i ? "racing" : "grid";
      state.cars.forEach((car, n) => {
        car.s = -15 + (2 * track.length + 15) * i / 7800 + 5 * n;
        car.speed = 12.3;
        car.h = track.at(car.s).h;
      });
      capture.sample(state);
    }
    if (!await raceBook().save(capture.finish(state, track))) throw Error("Guest storage failed");
    localStorage.setItem("exact-racing:aurelia2:1:0", "245");
  });
  await first.reload();
  await awake();
  assert.equal((await driver(first)).guest, initial.guest);
  await first.click('[data-action="account"]');
  await first.locator("#account summary").click();
  const file = first.waitForEvent("download");
  await profile(first, "export");
  const backup = await (await file).path();
  await shot(first, "guest");
  await profile(first, "close");
  await signIn(first, handle, shot);
  assert.equal(await first.locator("#garage [data-action=history] b").textContent(), "");
  await shot(first, "member");
  await first.fill("#handle", handle);
  await first.click("#account button[type=submit]");
  await first.waitForSelector("#account form", { state: "hidden" });
  await profile(first, "merge");
  await first.waitForFunction(() => document.querySelector(".pit-feedback").textContent.includes("Guest races added"));
  await shot(first, "backed-up");
  assert.equal(await first.textContent(".sync-info span"), "All races backed up");
  const { player } = await driver(first);
  assert.equal(player.username, handle);
  const auth = (await first.context().cookies()).filter(c => c.name.includes("six-player.session_token"));
  assert(auth.length && auth.every(c => c.httpOnly));
  const second = await open({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await second.context().addCookies(auth);
  await second.click('[data-action="account"]');
  await profile(second, "signin");
  await second.waitForSelector("#account[open] .member");
  await second.waitForFunction(() => document.querySelector(".sync-info span").textContent === "All races backed up");
  assert.deepEqual((await driver(second)).player, player);
  await shot(second, "mobile-account");
  await profile(second, "close");
  await second.click('[data-action="history"]');
  assert.equal(await second.locator(".run-list button").count(), 2);
  await second.click('[data-run="0"]');
  await second.click('[data-log="review"]');
  await second.waitForSelector("#replay");
  assert.match(await second.textContent("#replay-name"), /BMW M3 Competition/);
  assert.ok(await second.evaluate(() => performance.getEntriesByType("resource")
    .some((entry) => entry.name.endsWith("/deck/bmw-m3.glb"))));
  await second.keyboard.press("ArrowRight");
  await second.waitForTimeout(300);
  await shot(second, "mobile-replay");
  assert.match(await second.textContent(".playback-clock"), /6:30.000/);
  const outsider = await open();
  const requestStatus = (p, expected) => p.evaluate(async n =>
    (await fetch("/api/runs", { headers: { "X-Driver-Number": String(n) } })).status, expected);
  assert.equal(await requestStatus(outsider, player.number), 401);
  assert.equal(await requestStatus(first, player.number + 1), 409);
  await outsider.click('[data-action="account"]');
  for (const expected of ["Imported 2 races.", "All races are already here."]) {
    await outsider.setInputFiles('#account input[type="file"]', { name: "history.races", mimeType: "application/octet-stream",
      buffer: Buffer.from(await Bun.file(backup).arrayBuffer()) });
    await outsider.waitForFunction(value => document.querySelector(".pit-feedback").textContent === value, expected);
  }
  await profile(outsider, "close");
  await signIn(outsider, "Other_" + crypto.randomUUID().slice(0, 8));
  await outsider.fill("#handle", handle.toLowerCase());
  await outsider.click("#account button[type=submit]");
  await outsider.waitForFunction(() => document.querySelector("#account .pit-feedback").textContent.includes("unavailable"));
  const other = (await driver(outsider)).player;
  assert.notEqual(other.number, player.number);
  assert.equal(other.username, null);
  assert.equal(await requestStatus(outsider, player.number), 409);
  assert.equal(await outsider.textContent("#garage [data-action=history] b"), "");
  await shot(outsider, "taken");
  await outsider.context().close();

  // the city owns the same name and number. a rename must keep saved races.
  const city = await first.context().newPage();
  await city.goto(new URL("/account/", initial.signIn).href);
  assert.equal(await city.textContent("#driver"), handle);
  assert.equal(await city.textContent("#founder-number"), "#" + String(player.number).padStart(4, "0"));
  const renamed = "City_" + crypto.randomUUID().slice(0, 8);
  await city.click("#username-edit");
  await city.fill("#username", renamed);
  await city.click("#username-save");
  await city.waitForFunction(name => document.querySelector("#driver").textContent === name, renamed);
  await city.close();
  await first.bringToFront();
  // headless pages can all stay focused when switching tabs.
  await first.evaluate(() => window.dispatchEvent(new Event("focus")));
  await first.waitForFunction(name => document.querySelector("#account .license strong").textContent === "@" + name, renamed);
  assert.equal((await driver(first)).player.number, player.number);
  assert.equal(await first.textContent("#garage [data-action=history] b"), "2");
  await profile(first, "logout");
  await first.waitForFunction(() => !document.querySelector("#account[open]") && !!document.querySelector("#garage:not([hidden])"));
  assert.equal((await driver(first)).guest, initial.guest);
  assert.equal(await requestStatus(first, player.number), 401);
  assert.equal(await requestStatus(second, player.number), 200);
  // signing out in the shared account tab revokes an active racing socket.
  // the guest stays on track and the mobile driver gets their own guest name back.
  const mobileGuest = (await driver(second)).guest;
  await second.goto(url);
  await second.click('[data-action="online"]');
  await second.click('[data-room="host"]');
  await second.waitForSelector(".invite strong");
  assert.match(await second.textContent(".roster .own"), new RegExp(renamed));
  const code = await second.textContent(".invite strong");
  await first.click('[data-action="online"]');
  await first.fill("#race-code", code);
  await first.click("#multiplayer button[type=submit]");
  await first.waitForSelector(".lobby");
  await first.click('[data-room="ready"]');
  await second.click('[data-room="ready"]');
  await Promise.all([first.waitForSelector("#hud"), second.waitForSelector("#hud")]);
  const authTab = await second.context().newPage();
  await authTab.goto(new URL("/account/", initial.signIn).href);
  assert.equal(await authTab.textContent("#driver"), renamed);
  await authTab.click("#signout");
  await authTab.waitForSelector("#address");
  assert.equal(await requestStatus(second, player.number), 401);
  await first.waitForFunction(() => document.querySelector("#order").textContent.includes("DNF"), null, { timeout: 52000 });
  await second.waitForSelector("#account[open] .visitor");
  assert.equal(await second.textContent("#account .license strong"), mobileGuest);
  assert.equal(await second.textContent("#garage [data-action=account] span"), "Sign in");
  assert.equal(await second.textContent("#garage [data-action=history] b"), "");
  assert.match(await second.textContent("#account .pit-feedback"), /session ended/);
  await shot(second, "session-ended");
  assert.deepEqual(errors, []);
  console.log("Guest isolation, file transfer, sign-in, name conflict, city rename, second browser replay and both sign-outs passed");
} finally {
  await browser.close();
}
