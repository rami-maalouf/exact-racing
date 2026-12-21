// run against the paired local workers. only wrangler's simulated inbox is read.
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";

const url = process.argv[2] || "http://127.0.0.1:8795/";
const local = (address) => /^http:\/\/(127\.0\.0\.1|localhost):\d+\//.test(address);
assert(local(url));
const mail = resolve(process.env.RACE_MAIL || "../toronto-drive/hosting/race/.build/local/hosting/.wrangler/tmp");
const inbox = () => new Set(new Bun.Glob("email/**/email-text/*.txt").scanSync({ cwd: mail, absolute: true }));
const browser = await chromium.launch({ channel: "chromium", headless: true });
const handle = "Pilot_" + crypto.randomUUID().slice(0, 8);
const errors = [];
const shot = async (page, name) => {
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, name + ".jpg"), quality: 91 });
};
const profile = (page, name) => page.locator('[data-profile="' + name + '"]').click();
async function open(settings = {}) {
  const page = await browser.newPage(settings);
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(url);
  await page.locator("#garage").waitFor();
  return page;
}
const driver = page => page.evaluate(async () => (await fetch("/api/driver")).json());
async function signIn(page) {
  await page.click('[data-action="account"]');
  const signIn = (await driver(page)).signIn;
  assert(local(signIn));
  await profile(page, "signin");
  await page.waitForURL(signIn);
  assert(local(page.url()));
  await page.waitForSelector("#address");
  await shot(page, "sign-in");
  const before = inbox();
  await page.fill("#address", handle + "@example.invalid");
  await page.click("#signin button");
  await page.waitForSelector("#otp");
  let code;
  for (let i = 0; i < 40 && !code; i++) {
    for (const file of inbox()) {
      if (!before.has(file)) code = (await Bun.file(file).text()).match(/Your code is (\d{6})/)?.[1];
    }
    if (!code) await page.waitForTimeout(100);
  }
  assert(code, "No local test message");
  await page.fill("#otp", code);
  await page.click("#verify button");
  await page.waitForSelector("#account[open]");
}

try {
  const first = await open();
  const initial = await driver(first);
  assert(!initial.player && /^Guest /.test(initial.guest));
  // exercise a real indexeddb guest recording, an earlier personal best, and
  // a drive larger than a single sqlite row without modifying the simulation.
  await first.evaluate(async () => {
    const { raceBook } = await import("/deck/runs.js");
    const { recorder } = await import("/deck/recording.js");
    const { circuit } = await import("/deck/track.js");
    const track = circuit("aurelia");
    const capture = recorder();
    const state = JSON.parse(document.querySelector('[data-testid="race-state"]').textContent);
    Object.assign(state, { formula: true, place: 3, time: 0, sectors: Array(6).fill(65), trial: false });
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
  await first.waitForSelector("#garage");
  assert.equal((await driver(first)).guest, initial.guest);
  await first.click('[data-action="account"]');
  await first.locator("#account summary").click();
  const file = first.waitForEvent("download");
  await profile(first, "export");
  const backup = await (await file).path();
  await shot(first, "guest");
  await profile(first, "close");
  await signIn(first);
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
  await profile(first, "logout");
  await first.waitForFunction(() => !document.querySelector("#account[open]") && !!document.querySelector("#garage:not([hidden])"));
  assert.equal((await driver(first)).guest, initial.guest);
  assert.equal(await requestStatus(first, player.number), 401);
  assert.equal(await requestStatus(second, player.number), 200);
  await second.goto(new URL("/account/", initial.signIn).href);
  assert.equal(await second.textContent("#driver"), handle);
  await second.click("#signout");
  await second.waitForSelector("#address");
  await second.goto(url);
  assert.equal(await requestStatus(second, player.number), 401);
  assert.deepEqual(errors, []);
  console.log("Guest isolation, file transfer, sign-in, name, import, second browser replay and both sign-outs passed");
} finally {
  await browser.close();
}
