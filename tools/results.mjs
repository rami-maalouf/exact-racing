// the finish screen, its lap analysis and the leaderboard on the running game.
// every run here is driven for real, on a fast clock and with held keys.
import assert from "node:assert/strict";
import { join } from "node:path";
import { fastBrowser } from "./fast.mjs";

const url = process.argv[2] ?? "http://127.0.0.1:8794/";
const car = process.env.CAR ?? "mcqueen";
const track = process.env.TRACK ?? "aurelia";
const { browser, page, errors, click, drive } = await fastBrowser({ hasTouch: true });
const text = (selector) => page.textContent(selector);
const count = (selector) => page.locator(selector).count();
const shot = async (name) => {
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, "results-" + name + ".png") });
};
const analysed = () => page.waitForSelector("#finish .debrief:not(.waiting)");
const lap = () => page.waitForFunction(() => document.querySelector("#telemetry").open && /\d/.test(document.querySelector("#telemetry .verdict strong").textContent));
const press = (key) => page.keyboard.press(key);
async function exit() {
  await click("menu", "#finish");
  await page.waitForSelector("#garage");
}

try {
  await page.goto(`${url}?track=${track}&car=${car}`);
  await page.waitForSelector("#garage", { timeout: 35000 });

  // before the first run, both screens already hold the times to beat.
  await press("t");
  await lap();
  assert.match(await text("#telemetry .eyebrow"), /Reference driver/);
  assert.ok(!(await page.isVisible("#telemetry .theirs")), "the reference lap is not yours to compare");
  assert.match(await text("#telemetry .notes"), /Finish a run/);
  await press("Escape");
  await click("leaderboard");
  assert.ok((await count("#leaderboard li")) >= 20);
  assert.equal(await count("#leaderboard .own"), 0);
  assert.match(await text(".section-info"), /No time yet/);
  await shot("empty-leaderboard");
  await press("Escape");

  // a demo has no recording. the finish still shows a lap, and says whose.
  await click("trial");
  await click("watch");
  await drive({ watch: true });
  await analysed();
  assert.match(await text("#finish .notes"), /demo is not recorded/);
  assert.ok(!(await page.isVisible("#finish .places")));
  await shot("demo");
  await press("t");
  await lap();
  await press("Escape");
  await exit();

  // a recovery ends the record attempt. it must not take the analysis away.
  await click("launch");
  await drive({ car, pace: 0.9, metres: 900 });
  await press("Escape");
  await click("recover", "#pause");
  await drive({ car, pace: 0.9 });
  await analysed();
  assert.match(await text("#finish p"), /No record/);
  assert.match(await text("#finish .debrief h3"), /Where the time goes/);
  assert.ok((await count("#finish .notes button")) > 0, "a slower lap has corners to work on");
  assert.ok(!(await page.isVisible("#finish .places")));
  await shot("recovered");
  await page.locator("#finish .debrief-more").click();
  await lap();
  assert.doesNotMatch(await text("#telemetry .eyebrow"), /Reference driver/);
  await press("Escape");
  await click("history", "#finish");
  assert.deepEqual(
    [await count("[data-log=telemetry]"), await count("[data-log=review]"), await count("[data-log=challenge]")],
    [1, 1, 0],
  );
  await press("Escape");
  await press("l");
  assert.equal(await count("#leaderboard .own"), 0);
  assert.match(await text(".section-note"), /1 run with Recover car/);
  await press("Escape");
  await exit();

  // a clean run takes a place in every section.
  await click("launch");
  await drive({ car, pace: 0.95 });
  await analysed();
  assert.equal(await count("#finish .places button"), 5);
  const total = await text("#finish .final-time");
  await shot("finish");
  await page.locator("#finish .notes button").first().click();
  await lap();
  assert.equal(await count('#telemetry .turns [aria-pressed="true"]:not([data-turn="all"])'), 1, "a tip opens its own corner");
  await press("Escape");
  const sector = await page.evaluate(async () => (await import("/deck/racing.js")).telemetry().sectors);
  await page.locator('#finish .places [data-section="s2"]').click();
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
  await page.click(`#leaderboard [data-circuit]:not([data-circuit="${track}"])`);
  assert.equal(await count("#leaderboard .own"), 0);
  await press("Escape");

  // nothing may leave a small screen, and every control stays large enough.
  const inside = async (name, selectors) => {
    for (const [width, height] of [[1280, 720], [1024, 768], [844, 390], [390, 844], [320, 568]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(150);
      await shot(name + "-" + width);
      for (const selector of selectors) {
        for (const node of await page.locator(selector).all()) {
          await node.scrollIntoViewIfNeeded();
          const box = await node.boundingBox();
          assert.ok(box.x >= 0 && box.x + box.width <= width + 1, `${selector} outside ${width}`);
          assert.ok(box.height >= 32, `${selector} too small at ${width}`);
        }
      }
    }
  };
  await inside("finish", ["#finish .primary", "#finish .places button", "#finish .other button", "#finish .notes button", "#finish .debrief-more"]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await press("l");
  await inside("leaderboard", ["#leaderboard .round", "#leaderboard select", "#leaderboard nav button", "#leaderboard .own button"]);
  await press("Escape");
  await exit();
  await inside("garage", ["#garage .insights button"]);

  assert.deepEqual(errors, []);
  console.log("finish analysis, recovery, demo, leaderboard sections, filters and small layouts passed");
} catch (error) {
  await shot("failure");
  console.error(errors);
  throw error;
} finally {
  await browser.close();
}
