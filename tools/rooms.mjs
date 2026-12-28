// interact through two real browsers and the local matchmaking queue. one
// connection adds a 120ms round trip while the room keeps its real clock.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";

const base = new URL(process.argv[2] || "http://127.0.0.1:8795/");
assert(["localhost", "127.0.0.1"].includes(base.hostname));
const browser = await chromium.launch({ channel: "chromium", headless: true });
const errors = [];
const shot = async (page, name) => {
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, name + ".jpg"), quality: 92 });
};
const read = page => page.evaluate(async () => (await import("/deck/racing.js")).telemetry());
const click = (p, id) => p.click('[data-room="' + id + '"]');
const action = (p, id) => p.click('[data-action="' + id + '"]:visible');
async function open(phone) {
  const p = await browser.newPage(phone ? { viewport: { width: 844, height: 390 }, hasTouch: true } :
    { viewport: { width: 1360, height: 760 }, permissions: ["clipboard-read", "clipboard-write"] });
  p.on("pageerror", e => errors.push(e.message));
  p.setDefaultTimeout(14000);
  // the local copy of the hosting needs its time for all files when the machine is full.
  p.setDefaultNavigationTimeout(60000);
  await p.addInitScript(delay => {
    const RealSocket = window.WebSocket;
    window.WebSocket = class extends RealSocket {
      constructor(...args) {
        super(...args);
        window.raceSocket = this;
      }
      set onmessage(fn) {
        super.onmessage = e => setTimeout(() => fn(e), delay);
      }
      send(data) {
        // a real socket drains its send queue before a client close.
        if (!delay || JSON.parse(data)[0] === "leave") super.send(data);
        else setTimeout(() => { if (this.readyState === 1) super.send(data); }, delay);
      }
    };
  }, phone ? 60 : 0);
  await p.goto(phone ? new URL("?track=spa&car=gt3", base).href : base.href);
  await p.waitForSelector("#garage");
  if (!phone) {
    await action(p, "tracks");
    await action(p, "venue-spielberg");
  }
  await action(p, "online");
  await p.waitForSelector("#multiplayer[open]");
  await shot(p, phone ? "landscape-chooser" : "chooser");
  return p;
}

try {
  const [a, b] = await Promise.all([open(false), open(true)]);
  assert.equal(await a.textContent('[data-room="quick"]'), "Join public race");
  assert.equal(await a.textContent('[data-room="host"]'), "Create private room");
  assert.match(await b.textContent("#multiplayer .eyebrow"), /Spa-Francorchamps .*Porsche 911 GT3/i);
  await a.fill("#race-code", "01");
  await a.press("#race-code", "Enter");
  await a.waitForSelector("#multiplayer .pit-feedback:not(:empty)");
  assert.match(await a.textContent("#multiplayer .pit-feedback"), /seven/);
  await a.fill("#race-code", "AAAAAAA");
  await a.press("#race-code", "Enter");
  await a.waitForFunction(() => document.querySelector("#multiplayer .pit-feedback").textContent.includes("join"));
  await shot(a, "bad-code");
  await click(a, "quick");
  await a.waitForSelector(".lobby");
  assert.equal(await a.textContent("#room-title"), "Public race");
  assert.match(await a.textContent(".lobby p"), /Waiting for another driver/);
  await shot(a, "waiting");
  await click(a, "copy");
  await a.waitForFunction(() => document.querySelector("#multiplayer .pit-feedback").textContent.includes("copied"));
  assert.equal(await a.evaluate(() => navigator.clipboard.readText()), a.url().replace("?track=spielberg", ""));
  await click(a, "ready");
  await a.waitForSelector(".lobby .prepared");
  await click(b, "quick");
  await b.waitForSelector(".lobby");
  assert.equal(await a.textContent(".invite strong"), await b.textContent(".invite strong"));
  assert.equal(await b.textContent("#multiplayer .eyebrow"), await a.textContent("#multiplayer .eyebrow"));
  await b.waitForSelector(".lobby .prepared");
  await shot(b, "landscape-lobby");
  await click(b, "ready");
  await Promise.all([a, b].map(p => p.waitForSelector("#hud")));
  await shot(b, "landscape-grid");
  await b.keyboard.press("c");
  await b.keyboard.press("g");
  await b.keyboard.press("g");
  await a.keyboard.down("w");
  const cdp = await b.context().newCDPSession(b);
  assert.equal(await b.getAttribute("#hud", "data-steering"), "analog");
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 710, y: 285 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 710, y: 195 }] });
  await b.waitForFunction(() => +document.querySelector("#speed").textContent > 42);
  const before = await read(b);
  assert.equal(before.circuit, "spielberg");
  assert.equal(before.model, "formula");
  assert.equal(before.slot, 1);
  assert(before.cars.every(c => c.speed > 8));
  assert(!await b.isVisible("#target"));
  assert(!await b.isVisible("#gap"));
  await shot(b, "landscape-nose");
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await a.keyboard.up("w");
  await a.keyboard.down("s");
  await b.evaluate(() => window.raceSocket.close());
  await b.waitForSelector("#connection");
  await shot(b, "disconnected");
  await b.waitForSelector("#connection", { state: "hidden" });
  const back = await read(b);
  assert.equal(back.slot, before.slot);
  assert(back.time > before.time);
  await b.keyboard.press("Escape");
  await b.waitForSelector("#pause");
  await shot(b, "landscape-menu");
  assert(!await b.isVisible('#pause [data-action="restart"]'));
  await b.waitForTimeout(650);
  assert((await read(a)).time > back.time + 0.4);
  await a.waitForFunction(() => document.querySelector("#gear").textContent === "R");
  assert((await read(a)).cars[0].speed < 0);
  await a.keyboard.up("s");
  await action(b, "menu");
  await b.waitForSelector("#garage");
  await a.waitForFunction(() => document.querySelector("#order").textContent.includes("DNF"));
  await a.keyboard.press("Escape");
  await action(a, "menu");
  await a.waitForSelector("#garage");
  assert.equal(await a.textContent('#garage [data-action="history"] b'), "");
  assert.deepEqual(errors, []);
  console.log("Invalid code, matchmaking, clipboard, touch, lag, reconnect, menu, reverse and retirement passed");
} catch (error) {
  for (const [i, ctx] of browser.contexts().entries()) {
    const p = ctx.pages()[0];
    if (p) await shot(p, "failure-" + i).catch(() => {});
  }
  console.log("Page errors", errors);
  throw error;
} finally {
  await browser.close();
}
