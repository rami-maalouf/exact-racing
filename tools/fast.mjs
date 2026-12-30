// finish real races quickly in a test browser. the page's animation clock
// moves 50 ms per frame, and the external test driver holds real keys. nothing
// in the game is patched: it runs its own webgl path at its own tick rate.
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";

const source = (await Bun.file(new URL("./test-driver.mjs", import.meta.url)).text()).replace("export function", "function");

export async function fastBrowser(options = {}) {
  const browser = await chromium.launch({ channel: "chromium", headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, ...options });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.stack || error.message));
  await page.addInitScript({
    content: `
    Object.defineProperty(navigator, "gpu", { value: undefined });
    (() => {
      ${source}
      const real = window.requestAnimationFrame.bind(window);
      const channel = new MessageChannel();
      const waiting = [];
      let clock = 0, offset = 0;
      channel.port1.onmessage = () => waiting.shift()();
      const held = new Set();
      const key = (code, down) => {
        if (held.has(code) === down) return;
        held[down ? "add" : "delete"](code);
        window.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { code, bubbles: true }));
      };
      let steer, module, track;
      const drive = (pace, car) => {
        const state = module.telemetry();
        if (state?.phase !== "racing" || state.paused) return;
        if (!steer) {
          track = module.track(state.circuit);
          steer = testDriver(track, { car, pace, pad: false, paced: true });
        }
        const [turn, pedal] = steer(state.cars[0], state.guide);
        key("KeyD", turn > 0); key("KeyA", turn < 0);
        key("KeyW", pedal > 0); key("KeyS", pedal < 0);
      };
      window.requestAnimationFrame = (callback) => {
        const fast = window.fast;
        if (!fast) return real((now) => callback((clock = now + offset)));
        waiting.push(() => {
          clock += 50;
          offset = clock - performance.now();
          // one frame can still wait after the stop. it must not press a key again.
          if (window.fast === fast && !fast.watch) drive(fast.pace, fast.car);
          callback(clock);
        });
        channel.port2.postMessage(0);
        return 0;
      };
      window.startDriver = async (pace, car, watch) => {
        const [{ telemetry }, { circuit }] = await Promise.all([import("/deck/racing.js"), import("/deck/track.js")]);
        module = { telemetry, track: circuit };
        steer = undefined;
        window.fast = { pace, car, watch };
      };
      window.reached = (until, metres) => {
        const state = module.telemetry();
        return metres === undefined ? state.phase === until : state.cars[0].s >= metres;
      };
      window.stopDriver = () => {
        window.fast = undefined;
        for (const code of [...held]) key(code, false);
      };
    })();`,
  });
  const click = (id, area = "#garage") => page.locator(`${area} [data-action="${id}"]`).click();
  // hold the wheel until the car reaches a phase, or a distance in metres. with
  // watch, only the clock runs fast and a demo keeps its own driver.
  async function drive({ pace = 0.95, car = "gt3", until = "finished", metres, watch = false } = {}) {
    await page.evaluate((options) => window.startDriver(...options), [pace, car, watch]);
    await page.waitForFunction(([until, metres]) => window.reached(until, metres), [until, metres], {
      timeout: 240000,
      polling: 50,
    });
    await page.evaluate(() => window.stopDriver());
  }
  return { browser, page, errors, click, drive };
}
