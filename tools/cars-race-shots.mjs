// shoot a real race with a mixed grid: the deck runs a spec series (every
// slot clones the player's model), so patch fleet() to pull slot i from
// window.__roster. the stale wasm still drives Vector physics; only the
// rendered bodies change. usage:
//   SHOTS=/tmp/cars-race-shots bun tools/cars-race-shots.mjs http://127.0.0.1:8899/
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { join } from "node:path";
import assert from "node:assert/strict";

const base = process.argv[2] || "http://127.0.0.1:8899/";
const out = process.env.SHOTS || "/tmp/cars-race-shots";
const rosters = [
  ["mcqueen", "jackson-storm", "cruz-ramirez", "snot-rod"],
  ["tow-mater", "doc-hudson", "sally", "sarge"],
  ["dj", "shu-todoroki", "bobby-swift", "guido"],
  ["fillmore", "larry-rv", "leak-less-52", "rpm-64"],
];
const browser = await chromium.launch({ channel: "chromium", headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.setDefaultTimeout(60000);
page.on("pageerror", (e) => errors.push(e.stack || e.message));
const settle = (ms) => page.waitForTimeout(ms);
const click = (id, area = "#garage") => page.locator(area + ' [data-action="' + id + '"]').click();

await page.route("**/deck/drive.js*", async (route) => {
  const response = await route.fetch();
  const source = await response.text();
  const body = source
    .replace("const cars = fleet(id);", "$& window.__cars = cars;")
    .replace(
      "if (!teams.has(id)) {",
      "if (window.__roster && !teams.__rostered) { teams.__rostered = true; for (const t of teams.values()) for (const c of t) c.root.removeFromParent(); teams.clear(); } if (!teams.has(id)) {",
    )
    .replace(
      "const cars = Array.from({ length: 4 }, (_, i) => buildCar(id, i));",
      "const cars = Array.from({ length: 4 }, (_, i) => buildCar((window.__roster || [])[i] ?? id, i));",
    )
    .replace("return { draw, models, prepare };", "window.__prepare = prepare; $&");
  assert.notEqual(body, source);
  await route.fulfill({ response, body });
});

for (const [n, roster] of rosters.entries()) {
  // reload per roster: the teams cache is keyed by id and never rebuilt.
  await page.goto(new URL("?track=spa", base).href);
  await page.waitForSelector("#garage");
  await page.waitForFunction(() => window.__prepare);
  await page.evaluate(async (ids) => {
    // prepare before arming the roster, or fleet() builds unprepared rigs.
    await Promise.all(ids.map((id) => window.__prepare(id)));
    window.__roster = ids;
  }, roster);
  await click("watch");
  await page.waitForSelector("#hud:not([hidden])");
  for (let i = 0; i < 4; i++) {
    if ((await page.getAttribute("#hud", "data-camera")) === "chase") break;
    await click("camera", "#hud").catch(() => {});
    await settle(600);
  }
  await settle(2600);
  await page.screenshot({ path: join(out, `grid-${n}.jpg`), quality: 92 });
  await settle(11000);
  await page.screenshot({ path: join(out, `race-${n}.jpg`), quality: 92 });
  console.log(n, roster.join(", "));
}
assert.deepEqual(errors, []);
await browser.close();
console.log("race shots ok");
