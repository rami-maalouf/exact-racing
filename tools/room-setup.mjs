// run against the paired local workers. two guests share a map and a mixed grid.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";

const base = new URL(process.argv[2] || "http://127.0.0.1:8795/");
assert(["localhost", "127.0.0.1"].includes(base.hostname));
const browser = await chromium.launch({ channel: "chromium", headless: true });
const errors = [];
async function open(url, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: true });
  page.setDefaultTimeout(45000);
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(url.href);
  await page.waitForSelector("#garage");
  return page;
}
const click = (p, id) => p.click('[data-room="' + id + '"]');
const shot = async (p, name) => {
  if (!process.env.SHOTS) return;
  await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await p.screenshot({ path: join(process.env.SHOTS, name + ".png") });
};
const state = p => p.evaluate(async () => (await import("/deck/racing.js")).telemetry());
const roster = (p, text) => p.waitForFunction(t =>
  [...document.querySelectorAll(".lobby .roster > div:not([hidden])")].some(row => row.textContent.includes(t)), text);
const course = (p, key) => p.waitForFunction(k =>
  document.querySelector(".track-choice select").value === k && !document.querySelector('[data-room="ready"]').disabled, key);
try {
  const invite = crypto.randomUUID().slice(0, 7).toUpperCase().replace(/[01]/g, "Z");
  const host = await open(new URL("/#join-" + invite, base), 1360, 768);
  await host.waitForSelector('[data-room="renew"]');
  assert.equal(await host.inputValue("#race-code"), invite);
  await shot(host, "expired");
  await host.fill("#race-code", "XX");
  assert(!await host.isVisible('[data-room="renew"]'));
  await host.fill("#race-code", invite.toLowerCase());
  await host.press("#race-code", "Enter");
  await host.waitForSelector('[data-room="renew"]');
  await host.setViewportSize({ width: 390, height: 844 });
  await shot(host, "renew-phone");
  await click(host, "renew");
  await host.setViewportSize({ width: 1360, height: 768 });
  await host.waitForSelector(".private-room .invite strong");
  await host.waitForSelector('[data-room="ready"]:enabled');
  await shot(host, "empty");
  const code = await host.textContent(".invite strong");
  assert.equal(code, invite);
  const other = await open(base, 844, 390);
  await other.click('[data-action="online"]');
  await click(other, "host");
  await other.waitForSelector(".private-room .invite strong");
  assert.notEqual(await other.textContent(".invite strong"), code);
  await click(other, "leave");
  await other.context().close();
  const adjust = (level, action) => host.click('[data-level="' + level + '"] [data-room="' + action + '"]');
  await adjust("club", "fill");
  await roster(host, "AI 19 · Club");
  await click(host, "clear-ai");
  await host.waitForSelector('.roster [data-row="1"].vacant');
  await adjust("rookie", "add");
  await adjust("rookie", "add");
  await roster(host, "AI 2 · Rookie");
  await adjust("rookie", "remove");
  await host.waitForSelector('[data-level="rookie"] span:text-is("1")');
  const guest = await open(new URL("/#join-" + code, base), 390, 844);
  await roster(guest, "AI 1 · Rookie");
  assert(await guest.isDisabled(".track-choice select"));
  assert(!await guest.isVisible(".opponents"));
  await click(guest, "ready");
  await host.waitForSelector(".roster .prepared");
  await host.selectOption(".track-choice select", "spielberg");
  await Promise.all([host, guest].map(p => course(p, "spielberg")));
  assert.equal(await guest.locator(".roster .prepared").count(), 0);
  await click(host, "next");
  await course(guest, "vegas");
  await click(host, "previous");
  await course(guest, "spielberg");
  await adjust("elite", "add");
  await Promise.all([host, guest].map(p => roster(p, "AI 2 · Elite")));
  const row = i => host.locator(".lobby .roster [data-row=\"" + i + "\"]");
  await click(guest, "ready");
  await host.waitForSelector(".roster .prepared");
  await row(3).dragTo(row(0));
  await guest.waitForSelector('.roster [data-row="0"] strong:text-is("AI 2 · Elite")');
  await host.waitForSelector('.roster [data-row="1"].own');
  assert.equal(await guest.locator(".roster .prepared").count(), 0);
  assert(!await guest.isVisible('[data-room="up"]'));
  await row(1).locator('[data-room="down"]').click();
  await guest.waitForSelector('.roster [data-row="1"].own');
  await host.waitForSelector('.roster [data-row="2"].own');
  await adjust("club", "fill");
  await Promise.all([host, guest].map(p => roster(p, "AI 18 · Club")));
  assert.equal(await host.locator('[data-room="add"]:enabled').count(), 0);
  assert.equal(await host.textContent(".invite strong"), code);
  await shot(host, "full");
  await shot(guest, "joined");
  for (const [width, height] of [[390, 844], [844, 390], [320, 640]]) {
    await host.setViewportSize({ width, height });
    await host.evaluate(() => document.querySelector("#multiplayer").scrollTop = 0);
    const layout = await host.evaluate(() => {
      const page = document.querySelector("#multiplayer");
      return { horizontal: page.scrollWidth - page.clientWidth, vertical: page.scrollHeight - page.clientHeight };
    });
    await shot(host, "setup-" + width);
    assert.equal(layout.horizontal, 0);
    if (width >= 390) assert.equal(layout.vertical, 0);
    if (width === 390) {
      const client = await host.context().newCDPSession(host);
      const grip = await row(2).locator("b").boundingBox();
      const x = grip.x + grip.width / 2;
      const y = grip.y + grip.height / 2;
      const touch = (type, offset) => client.send("Input.dispatchTouchEvent", {
        type, touchPoints: type === "touchEnd" ? [] : [{ x, y: y + offset }],
      });
      await touch("touchStart", 0);
      await touch("touchMove", -grip.height);
      await touch("touchEnd");
      await guest.waitForSelector('.roster [data-row="2"].own');
      await host.waitForSelector('.roster [data-row="1"].own');
      await row(1).locator('[data-room="down"]').click();
      await host.waitForSelector('.roster [data-row="2"].own');
      await client.detach();
    }
  }
  await host.setViewportSize({ width: 1360, height: 768 });
  // a drag past the bottom edge scrolls through the field without changing the host.
  const grip = await row(2).locator("b").boundingBox();
  const list = await host.locator(".lobby .roster").boundingBox();
  await host.mouse.move(grip.x + 8, grip.y + grip.height / 2);
  await host.mouse.down();
  await host.mouse.move(grip.x + 8, list.y + list.height + 10, { steps: 6 });
  await host.waitForFunction(() => {
    const list = document.querySelector(".lobby .roster");
    return list.scrollTop + list.clientHeight >= list.scrollHeight - 1;
  });
  await host.mouse.up();
  await host.waitForSelector('.roster [data-row="19"].own');
  await shot(host, "last-row");
  await click(host, "ready");
  await guest.waitForSelector('.roster [data-row="19"].prepared');
  await click(guest, "ready");
  await Promise.all([host, guest].map(async p => {
    await p.waitForSelector("#hud");
    const start = await state(p);
    assert.equal(start.cars.length, 20);
    assert.equal(start.place, p === host ? 20 : 2);
    await p.keyboard.down("w");
  }));
  for (const p of [host, guest]) {
    await p.waitForFunction(async () => {
      const s = (await import("/deck/racing.js")).telemetry();
      return s.cars.length === 20 && s.cars.slice(2).every(car => car.speed > 1);
    });
    const s = await state(p);
    assert.equal(s.circuit, "spielberg");
    assert.equal(s.slot, p === host ? 0 : 1);
    assert.equal(s.online, true);
    assert.equal(await p.locator("#order > div:visible").count(), 5);
    assert(await p.isVisible("#order .own"));
  }
  await shot(host, "racing");
  assert.deepEqual(errors, []);
  console.log("Mixed grid, drag, buttons, scrolling, readiness, circuits and a shared twenty-car start passed");
} catch (error) {
  console.error(errors);
  for (const [i, ctx] of browser.contexts().entries()) await shot(ctx.pages()[0], "failed-" + i).catch(() => {});
  throw error;
} finally {
  await browser.close();
}
