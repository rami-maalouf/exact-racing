// the leaderboard and the telemetry it opens, on the running game.
// every run here is driven for real, on a fast clock and with held keys.
import assert from "node:assert/strict";
import { join } from "node:path";
import { fastBrowser } from "./fast.mjs";
import { connectGamepad } from "./gamepad.mjs";

const url = process.argv[2] ?? "http://127.0.0.1:8794/";
const car = process.env.CAR ?? "mcqueen";
const track = process.env.TRACK ?? "aurelia";
const { browser, page, errors, click, drive } = await fastBrowser({ hasTouch: true });
const text = (selector) => page.textContent(selector);
const count = (selector) => page.locator(selector).count();
const shot = async (name) => {
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, "results-" + name + ".png") });
};
const board = () => page.waitForSelector("#leaderboard[open] li");
const lap = () => page.waitForFunction(() => document.querySelector("#telemetry").open && /\d/.test(document.querySelector("#telemetry .verdict strong").textContent));
const press = (key) => page.keyboard.press(key);
async function exit() {
  await click("menu", "#finish");
  await page.waitForSelector("#garage");
}

try {
  await page.goto(`${url}?track=${track}&car=${car}`);
  await page.waitForSelector("#garage", { timeout: 35000 });
  // a click before the game is ready waits for it.
  await press("l");
  await board();
  await press("Escape");

  await click("trial");
  assert.match(await text('#garage [data-action="configure"] small'), /^2 laps/);

  // before the first run, the board already holds the times to beat.
  await click("leaderboard");
  await board();
  assert.equal(await count("#leaderboard li"), 3, "cars with equal speed share a line");
  assert.match(await text("#leaderboard ol"), /Road cars.*20 cars with equal speed/s);
  assert.equal(await count("#leaderboard .own"), 0);
  assert.match(await text(".section-info"), /No time yet/);
  await shot("empty-leaderboard");
  // a car's own reference lap opens in full.
  await page.locator("#leaderboard li button", { hasText: "Road cars" }).click();
  await lap();
  assert.match(await text("#telemetry .eyebrow"), /Reference driver/);
  assert.ok(!(await page.isVisible("#telemetry .theirs")), "the reference lap is not yours to compare");
  assert.match(await text("#telemetry .notes"), /Finish a run/);
  await press("Escape");
  await press("Escape");

  // a recovery ends the record attempt. it must not take the analysis away.
  await click("launch");
  await drive({ car, pace: 0.9, metres: 900 });
  await press("Escape");
  await click("recover", "#pause");
  await drive({ car, pace: 0.9 });
  assert.ok(!(await page.isVisible("#finish .places")), "a run with a recovery has no place");
  await click("history", "#finish");
  assert.deepEqual(
    [await count("[data-log=telemetry]"), await count("[data-log=review]"), await count("[data-log=challenge]")],
    [1, 1, 0],
  );
  await press("Escape");
  await press("l");
  await board();
  assert.equal(await count("#leaderboard .own"), 0);
  assert.match(await text(".section-note"), /1 run with Recover car/);
  await press("Escape");
  await exit();

  // a clean run takes a place in every section.
  await click("launch");
  await drive({ car, pace: 0.95 });
  const total = await text("#finish .final-time");
  await shot("finish");
  const sector = await page.evaluate(async () => (await import("/deck/racing.js")).telemetry().sectors);
  // the finish says where the run stands, and each part opens its own board.
  assert.equal(await count("#finish .places button"), 5);
  await page.click('#finish .places [data-section="s2"]');
  await board();
  assert.equal(await page.inputValue('#leaderboard [data-pick="car"]'), car);
  assert.equal(await page.getAttribute('[data-section="s2"][aria-pressed]', "aria-pressed"), "true");
  assert.equal(await count("#leaderboard li"), 2, "one car: this run and its reference lap");
  assert.equal(await text("#leaderboard .shown em"), Math.min(sector[1], sector[4]).toFixed(3));
  await shot("sector");
  await page.locator("#leaderboard .shown button").click();
  await lap();
  assert.equal(await count('#telemetry .turns [aria-pressed="true"]'), 0, "a sector is not one corner");
  await shot("sector-telemetry");
  await press("Escape");
  assert.ok(await page.isVisible("#leaderboard"), "closing the lap returns to the leaderboard");
  await page.selectOption('#leaderboard [data-pick="car"]', "");
  await page.click('#leaderboard [data-section="race"]');
  assert.equal(await count("#leaderboard .own"), 1);
  assert.equal(await text("#leaderboard .own em"), total);
  await page.selectOption('#leaderboard [data-pick="session"]', "Race");
  assert.equal(await count("#leaderboard .own"), 0, "a time trial is not a race");
  await page.selectOption('#leaderboard [data-pick="session"]', "");
  await page.selectOption('#leaderboard [data-pick="laps"]', "5");
  assert.equal(await count("#leaderboard .own"), 0, "two laps are not a race over five");
  await page.click('#leaderboard [data-section="lap"]');
  assert.equal(await count("#leaderboard .own"), 1, "a lap counts from every distance");
  await page.selectOption('#leaderboard [data-pick="track"]', track === "monza" ? "spa" : "monza");
  await page.waitForFunction(() => !document.querySelector("#leaderboard .own"));
  await press("Escape");

  // nothing may leave a small screen, and every control stays large enough.
  const inside = async (name, selectors) => {
    for (const [width, height] of [[1280, 720], [1024, 768], [844, 390], [390, 844], [320, 568]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(150);
      await shot(name + "-" + width);
      for (const selector of selectors) {
        for (const node of await page.locator(selector + ":visible").all()) {
          await node.scrollIntoViewIfNeeded();
          const box = await node.boundingBox();
          assert.ok(box.x >= 0 && box.x + box.width <= width + 1, `${selector} outside ${width}`);
          assert.ok(box.height >= 32, `${selector} too small at ${width}`);
        }
      }
    }
  };
  await page.setViewportSize({ width: 844, height: 390 });
  const sheet = await page.locator("#finish .sheet").boundingBox(), strip = await page.locator("#finish .places").boundingBox();
  assert.ok(strip.y >= 0 && strip.y + strip.height <= 390 && sheet.height <= 390, "a low screen shows the whole result");
  await inside("finish", ["#finish .primary", "#finish .places button", "#finish .other button"]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await press("l");
  await board();
  // the full race has the most controls.
  await page.click('#leaderboard [data-section="race"]');
  await page.setViewportSize({ width: 390, height: 844 });
  const [title, close] = await Promise.all(["#leaderboard h2", "#leaderboard .round"].map((id) => page.locator(id).evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const { left, right } = range.getBoundingClientRect();
    return { left, right };
  })));
  assert.ok(title.right < close.left, "the close button stands beside the title");
  await inside("leaderboard", ["#leaderboard .round", "#leaderboard select", "#leaderboard nav button", "#leaderboard .own button"]);
  await press("Escape");
  await exit();
  // the garage hides its footer on a phone, so race history leads there too.
  await page.setViewportSize({ width: 390, height: 844 });
  await click("history");
  await page.selectOption('#history select[aria-label="Circuit"]', "monza");
  await click("leaderboard", "#history");
  await board();
  assert.equal(await page.inputValue('#leaderboard [data-pick="track"]'), "monza");
  await press("Escape");
  assert.ok(await page.isVisible("#history"), "closing the board returns to the history");
  await press("Escape");

  // a gamepad reaches the filters too, and each press takes the next entry.
  await page.setViewportSize({ width: 1440, height: 900 });
  await connectGamepad(page);
  await page.goto(url + "?track=" + track + "&car=" + car);
  await page.waitForSelector("#garage", { timeout: 35000 });
  const push = async (button) => {
    for (const pressed of [true, false]) {
      // the game reads the pad once in each picture, and the first ones after the start are slow.
      await page.evaluate(async ([button, pressed]) => {
        window.controller.buttons[button] = { value: +pressed, pressed };
        for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
      }, [button, pressed]);
    }
  };
  await press("l");
  await board();
  const marked = () => page.evaluate(() => document.querySelector("#leaderboard [data-pad-focus]")?.dataset.pick);
  for (let i = 0; i < 12 && (await marked()) !== "car"; i++) await push((await marked()) ? 14 : 12);
  assert.equal(await marked(), "car");
  await push(0);
  assert.notEqual(await page.inputValue('#leaderboard [data-pick="car"]'), "");
  await push(1);
  assert.ok(!(await page.isVisible("#leaderboard")));

  assert.deepEqual(errors, []);
  console.log("leaderboard sections, filters, recovery, reference laps and small layouts passed");
} catch (error) {
  await shot("failure");
  console.error(errors);
  throw error;
} finally {
  await browser.close();
}
