// nothing may stand still in front of the player. this check plays a whole visit in a new browser, with shaders that no
// cache has seen. it fails when the picture stops for more than 50 ms, or when a race meets a shader that the garage has
// not prepared. a busy machine stops the picture too, so a freeze only counts when four visits in a row have it.
// usage: bun tools/smooth.mjs [url]
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";

const url = process.argv[2] || "http://127.0.0.1:8794/";
const limit = 50;

function watch(nonce) {
  const seen = (window.seen = { shaders: 0, longest: 0, busy: 0 });
  const gl = WebGL2RenderingContext.prototype;
  const wrap = (name, before) => {
    const real = gl[name];
    gl[name] = function (...args) {
      return real.apply(this, before.call(this, ...args) ?? args);
    };
  };
  const work = () => {
    seen.busy = performance.now();
  };
  wrap("fenceSync", work);
  wrap("linkProgram", () => {
    seen.shaders++;
    work();
  });
  // a new number in each shader keeps the caches of the browser and of the system out.
  wrap("shaderSource", (shader, text) => [
    shader,
    text.replace(
      /void\s+main\s*\(\s*(void)?\s*\)\s*\{/,
      (main) => main + (/gl_Position/.test(text) ? `gl_PointSize=${nonce};` : `if(gl_FragCoord.x<-${nonce})return;`),
    ),
  ]);
  let last;
  requestAnimationFrame(function step(now) {
    if (last) seen.longest = Math.max(seen.longest, now - last);
    last = now;
    requestAnimationFrame(step);
  });
}

async function visit() {
  const browser = await chromium.launch({ channel: "chromium", headless: true });
  const rows = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(20000);
    page.on("pageerror", (error) => rows.push({ name: "error", trouble: error.message }));
    page.on("console", (m) => m.type() === "error" && rows.push({ name: "error", trouble: m.text().slice(0, 300) }));
    await page.addInitScript(watch, (1 + Math.random()).toFixed(7));
    const click = (action, parent) => page.locator(`#${parent} [data-action="${action}"]`).click();
    const key = (name) => page.keyboard.press(name);
    const phase = (name) =>
      page.evaluate(async (name) => {
        const { telemetry } = await import("/deck/racing.js");
        while (telemetry().phase !== name) await new Promise(requestAnimationFrame);
      }, name);
    const drawn = () => page.waitForSelector("#racing.drawn");
    // the garage has settled when nothing was prepared for a while.
    const settled = async () => {
      await page.waitForTimeout(300);
      await page.waitForFunction(() => performance.now() - window.seen.busy > 600);
    };
    async function step(name, act, wait, known = true) {
      await page.evaluate(() => Object.assign(window.seen, { shaders: 0, longest: 0 }));
      await act();
      await page.waitForTimeout(wait);
      const { shaders, longest } = await page.evaluate(() => window.seen);
      rows.push({ name, shaders, longest: Math.round(longest), known });
    }
    async function race(label) {
      await step(label + "start", async () => (await click("watch", "garage"), await phase("racing")), 900);
      await step(label + "nose", () => key("c"), 400);
      await step(label + "cockpit", () => key("c"), 700);
      await step(label + "chase", () => key("c"), 400);
      await step(label + "look back", () => page.keyboard.down("q"), 300);
      await page.keyboard.up("q");
      await step(label + "exit", async () => (await key("Escape"), await click("menu", "pause"), await drawn()), 300);
    }

    await page.goto(url);
    await drawn();
    await step("garage", settled, 0, false);
    await race("");
    await step("another car", async () => (await click("formula", "garage"), await settled()), 0, false);
    await race("formula ");
    await step("another circuit", async () => (await click("venue-spa", "garage"), await drawn(), await settled()), 0, false);
    await race("spa ");
  } finally {
    await browser.close();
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
