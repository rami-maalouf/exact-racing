// nothing may stand still in front of the player. this check plays a whole visit in a new browser, with shaders that no
// cache has seen. it fails when the picture stops for more than 40 ms, when a race meets a shader that the garage has not
// prepared, when a picture that stands still is drawn again and again, when a circuit leaves something behind on the
// graphics chip, or when the scene does not come back after the chip has lost it. a busy machine stops the picture too, so a freeze only counts when four visits in a row have it.
// usage: bun tools/smooth.mjs [url]
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { basename, join } from "node:path";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { seed } from "./seed.mjs";

const url = process.argv[2] || "http://127.0.0.1:8794/";
const limit = 40;

function watch(nonce) {
  const seen = (window.seen = { shaders: 0, longest: 0, draws: 0 });
  const gl = WebGL2RenderingContext.prototype;
  const wrap = (name, before) => {
    const real = gl[name];
    gl[name] = function (...args) {
      return real.apply(this, before.call(this, ...args) ?? args);
    };
  };
  for (const draw of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"])
    wrap(draw, () => {
      seen.draws++;
    });
  wrap("linkProgram", () => {
    seen.shaders++;
  });
  // a new number in each shader keeps the caches of the browser and of the system out.
  wrap("shaderSource", (shader, text) => [
    shader,
    text.replace(
      /void\s+main\s*\(\s*(void)?\s*\)\s*\{/,
      (main) => main + (/gl_Position/.test(text) ? `gl_PointSize=${nonce};` : `if(gl_FragCoord.x<-${nonce})return;`),
    ),
  ]);
  // three.js shows its renderer to its own tools.
  window.__THREE_DEVTOOLS__ = new EventTarget();
  window.__THREE_DEVTOOLS__.addEventListener("observe", ({ detail }) => (window.memory ??= detail.info?.memory));
  let last;
  requestAnimationFrame(function step(now) {
    if (last) seen.longest = Math.max(seen.longest, now - last);
    last = now;
    requestAnimationFrame(step);
  });
}

// the browser needs shaders of its own, for a blur of the page or a stroke on a canvas, and the engine has some as well.
// macos keeps all of them for the next browser. then a stop that every new player meets hides from this check for days, so
// each visit begins with an empty cache. text and plain boxes are in the cache of every browser that somebody uses.
const caches = process.platform === "darwin" && execFileSync("getconf", ["DARWIN_USER_CACHE_DIR"], { encoding: "utf8" }).trim();
async function used(browser) {
  const page = await browser.newPage();
  await page.setContent("<h1>Title</h1><p>Text with a <a href='#'>link</a></p><input value='Name'><button>Send</button>");
  await page.screenshot();
  await page.close();
}

async function visit() {
  const cache = caches && mkdtempSync(join(caches, "racing-smooth-"));
  const env = { ...process.env, ...(cache && { DIRHELPER_USER_DIR_SUFFIX: basename(cache) }) };
  const browser = await chromium.launch({ channel: "chromium", headless: true, env });
  const rows = [];
  try {
    await used(browser);
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(20000);
    const report = (text) => rows.some(({ trouble }) => trouble === text) || rows.push({ name: "error", trouble: text });
    page.on("pageerror", (error) => report(error.message));
    // the page lets go of the numbers of a large shape after its first draw. the graphics chip only warns when a later draw
    // wants them again.
    const wrong = (m) => m.type() === "error" || m.text().includes("GL_INVALID_");
    page.on("console", (m) => wrong(m) && report(m.text().slice(0, 300)));
    await page.addInitScript(watch, (1 + Math.random()).toFixed(7));
    const click = (action, parent) => page.locator(`#${parent} [data-action="${action}"]`).click();
    const key = (name) => page.keyboard.press(name);
    const phase = (name) =>
      page.evaluate(async (name) => {
        const { telemetry } = await import("/deck/racing.js");
        while (telemetry().phase !== name) await new Promise(requestAnimationFrame);
      }, name);
    const drawn = () => page.waitForSelector("#racing.drawn");
    const settled = async () => {
      await page.evaluate(async () => (await import("/deck/racing.js")).settled());
      await page.waitForTimeout(300);
    };
    async function step(name, act, wait, known = true) {
      await page.evaluate(() => Object.assign(window.seen, { shaders: 0, longest: 0 }));
      await act();
      await page.waitForTimeout(wait);
      const { shaders, longest } = await page.evaluate(() => window.seen);
      rows.push({ name, shaders, longest: Math.round(longest), known });
    }
    async function rests(name) {
      await page.waitForTimeout(1300);
      const before = await page.evaluate(() => window.seen.draws);
      await page.waitForTimeout(300);
      const more = (await page.evaluate(() => window.seen.draws)) - before;
      rows.push({ name: name + " rests", shaders: 0, longest: 0, ...(more && { trouble: `${more} draws while nothing moves` }) });
    }
    // the simulation works before the picture in each frame. otherwise a key is seen one frame later.
    async function prompt() {
      const late = await page.evaluate(async () => {
        const { telemetry } = await import("/deck/racing.js");
        const text = document.querySelector("[data-testid=race-state]");
        let late = 0;
        for (let i = 0; i < 20; i++) {
          await new Promise((next) => requestAnimationFrame(() => setTimeout(next)));
          if (telemetry().time !== JSON.parse(text.textContent).time) late++;
        }
        return late;
      });
      rows.push({ name: "newest state", shaders: 0, longest: 0, ...(late > 10 && { trouble: `${late} of 20 pictures were one state late` }) });
    }
    async function race(label) {
      await step(label + "start", async () => (await click("watch", "garage"), await phase("racing")), 900);
      await step(label + "nose", () => key("c"), 400);
      await step(label + "cockpit", () => key("c"), 700);
      await step(label + "chase", () => key("c"), 400);
      await step(label + "look back", () => page.keyboard.down("q"), 300);
      await page.keyboard.up("q");
      await step(label + "pause", () => key("Escape"), 300);
      await step(label + "exit", async () => (await click("menu", "pause"), await drawn()), 300);
    }

    await page.goto(url);
    await drawn();
    await step("garage", settled, 0, false);
    await race("");
    await click("watch", "garage");
    await phase("racing");
    await prompt();
    await key("Escape");
    await rests("pause");
    await click("menu", "pause");
    await step("another car", async () => (await click("formula", "garage"), await settled()), 0, false);
    await race("formula ");
    await click("tracks", "garage");
    await step("another circuit", async () => (await click("venue-spa", "garage"), await drawn(), await settled()), 0, false);
    await race("spa ");

    // a saved race, as a replay and in the telemetry.
    await page.evaluate(seed, [["spa", true, false, 100, false, "formula"]]);
    await page.reload();
    await drawn();
    await settled();
    const held = () => page.evaluate(() => `${window.memory.geometries} shapes, ${window.memory.textures} pictures`);
    const first = await held();
    for (const key of ["aurelia", "spa"]) {
      await click("tracks", "garage");
      await click("venue-" + key, "garage");
      await drawn();
      await settled();
    }
    const second = await held();
    rows.push({ name: "circuit comes back", shaders: 0, longest: 0, ...(first !== second && { trouble: `${first} at first, ${second} later` }) });

    const log = (action) => page.locator(`#history [data-log="${action}"]`).click();
    await step("history", () => click("history", "garage"), 400);
    await step("replay", async () => (await log("review"), await page.waitForSelector("#replay"), await drawn()), 900, false);
    await step("replay nose", () => log("camera"), 400);
    await step("replay cockpit", () => log("camera"), 700);
    await step("replay jump", () => page.fill("#replay input", "60"), 400);
    await log("toggle");
    await rests("replay");
    await step("telemetry", async () => (await log("exit"), await log("telemetry"), await page.waitForSelector("#telemetry[open]")), 700);
    await step("telemetry closed", async () => (await key("Escape"), await key("Escape")), 500);

    // a phone takes the graphics chip away from a page in the background.
    const back = await page.evaluate(async () => {
      const { classList } = document.querySelector("#racing");
      const chip = document.querySelector("#asphalt").getContext("webgl2").getExtension("WEBGL_lose_context");
      const until = async (drawn) => {
        for (const end = performance.now() + 8000; classList.contains("drawn") !== drawn; await new Promise(requestAnimationFrame))
          if (performance.now() > end) return false;
        return true;
      };
      chip.loseContext();
      await new Promise((next) => setTimeout(next, 300));
      chip.restoreContext();
      return (await until(false)) && (await until(true));
    });
    rows.push({ name: "lost context", shaders: 0, longest: 0, ...(!back && { trouble: "the scene did not come back" }) });
  } finally {
    await browser.close();
    if (cache) rmSync(cache, { recursive: true, force: true });
  }
  return rows;
}

const slow = (row) => row.longest > limit;
const bad = (row) => row.trouble || (row.known && row.shaders);
let rows = await visit();
for (let more = 3; more && rows.some(slow) && !rows.some(bad); more--) {
  const again = await visit();
  rows = rows.map((row) => {
    const next = again.find(({ name }) => name === row.name);
    return next && (bad(next) || next.longest < row.longest) ? next : row;
  });
  rows.push(...again.filter(({ trouble }) => trouble));
}
for (const row of rows)
  console.log(bad(row) || slow(row) ? "FAIL" : "ok  ", row.name.padEnd(20), row.trouble ?? `${row.longest} ms, ${row.shaders} new shaders`);
if (rows.some((row) => bad(row) || slow(row))) process.exit(1);
