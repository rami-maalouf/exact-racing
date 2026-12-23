// photograph every painted car's tail in the garage, brake off and on, so a
// lamp that is not the skin's own shows up at once. usage:
//   SHOTS=/tmp/lamps bun tools/lamp-shots.mjs http://127.0.0.1:8899/ [id...]
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { roadCars } from "../deck/models.js";
import { join } from "node:path";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";

const base = process.argv[2] || "http://127.0.0.1:8899/";
const out = process.env.SHOTS || "/tmp/lamps";
const ids = process.argv.length > 3 ? process.argv.slice(3) : roadCars.map((c) => c.id);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: "chromium", headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.setDefaultTimeout(60000);
page.on("pageerror", (e) => errors.push(e.stack || e.message));
page.on("console", (m) => {
  if (m.type() === "error" && /THREE|shader|WebGL/i.test(m.text())) errors.push(m.text().slice(0, 600));
});

// a fixed tail view from the chase side of the car, closer than the menu's.
await page.route("**/deck/drive.js*", async (route) => {
  const response = await route.fetch();
  const source = await response.text();
  const body = source
    .replace("m.root.rotateY(options.previewAngle ?? 0);", "m.root.rotateY(window.__turn ?? 0); window.__car = m;")
    .replace("throttle: 0, brake: 0 }, dt, 0);", "throttle: 0, brake: window.__brake ?? 0 }, dt, 0);")
    .replace("const distance = mobile ? 8.75 : 9.25;", "const distance = window.__reach ?? 9.25;");
  assert.ok(body.includes("__turn") && body.includes("__brake") && body.includes("__reach"));
  await route.fulfill({ response, body });
});

for (const id of ids) {
  await page.goto(new URL("?track=spa&car=" + id, base).href);
  await page.waitForSelector("#garage");
  await page.waitForFunction(() => window.__car);
  await page.addStyleTag({ content: "body *:not(canvas):not(:has(canvas)) { visibility: hidden !important }" });
  await page.evaluate(() => Object.assign(window, { __turn: Math.PI - 0.55 }));
  // frame by size: guido is a metre tall and larry three and a half.
  await page.evaluate(async () => {
    const T = await import("/deck/three.js");
    const size = new T.Box3().setFromObject(window.__car.rig.body, true).getSize(new T.Vector3());
    window.__reach = size.length() / 2 + 2.3 * Math.max(0.6, size.y);
  });
  for (const brake of [0, 1]) {
    await page.evaluate((v) => (window.__brake = v), brake);
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(out, `${id}-${brake ? "on" : "off"}.jpg`), quality: 93 });
  }
  const lamp = await page.evaluate(() => Boolean(window.__car.rig.lights));
  console.log(id, lamp ? "lamps" : "no lamps on this skin");
}
assert.deepEqual(errors, []);
await browser.close();
