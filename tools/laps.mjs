// the lap screen on the running game: a real recorded run, both ways in,
// every view, small screens, and the setup choices that feed it.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { started } from "./started.mjs";

const browser = await chromium.launch({ channel: "chromium", headless: true });
const url = process.argv[2] ?? "http://127.0.0.1:8794/";
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, hasTouch: true });
page.setDefaultTimeout(20000);
const errors = [];
page.on("pageerror", (error) => errors.push(error.stack));
const shot = async (name) => {
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, "laps-" + name + ".png") });
};
const text = (selector) => page.textContent("#telemetry " + selector);
const view = (id) => page.click(`#telemetry [data-view="${id}"]`);
const settled = () => page.waitForFunction(() => document.querySelector("#telemetry").open && /\d/.test(document.querySelector("#telemetry .verdict strong").textContent));

try {
  await page.goto(url);
  await page.waitForSelector("#garage", { timeout: 35000 });
  await started(page);

  // choices survive a reload and reach the running simulation.
  await page.click('#garage [data-action="configure"]');
  await page.click('#garage [data-action="assist-sport"]');
  await page.click('#garage [data-action="done"]');
  await page.reload();
  await page.waitForSelector("#garage", { timeout: 35000 });
  await started(page);
  await page.click('#garage [data-action="configure"]');
  assert.equal(await page.textContent('#garage .assists [aria-pressed="true"]'), "Sport");
  await page.click('#garage [data-action="done"]');
  assert.equal(await page.locator('[data-action="gears"]').count(), 0);
  await page.click('#garage [data-action="trial"]');
  await page.click('#garage [data-action="launch"]');
  const read = () => page.evaluate(async () => (await import("./deck/racing.js")).telemetry());
  await page.waitForFunction(() => JSON.parse(document.querySelector("[data-testid=race-state]").textContent).phase === "racing");
  await page.keyboard.press("t");
  assert.ok(await page.isVisible("#live"));
  await page.keyboard.down("w");
  await page.waitForFunction(() => Number(document.querySelector("#gear").textContent) >= 2);
  const first = await read();
  assert.deepEqual([first.aids, first.manual], ["sport", false]);
  await shot("live");
  await page.keyboard.up("w");
  await page.keyboard.press("Escape");
  await page.waitForSelector("#pause");
  await shot("pause");
  await page.click('#pause [data-action="menu"]');
  await page.waitForSelector("#garage");

  // two honest runs by the simulation's own driver. one is saved as a drive
  // from before the tyre channels existed.
  await page.evaluate(async () => {
    const { reference } = await import("./deck/reference.js");
    const { raceBook } = await import("./deck/runs.js");
    const { recorder } = await import("./deck/recording.js");
    const { circuit } = await import("./deck/track.js");
    const book = raceBook();
    await book.ready;
    for (const [i, [key, model, plain]] of [["spa", "gt3"], ["spa", "m3", true], ["aurelia", "formula"]].entries()) {
      const drive = await reference(key, model);
      const capture = recorder();
      const { run } = drive;
      const frame = (time) => {
        const { cars } = drive.at(time);
        if (plain) for (const name of Object.keys(cars[0])) if (/[FR][LR]$/.test(name)) delete cars[0][name];
        return { ...run, aids: "standard", manual: false, time, cars, phase: time === run.time ? "finished" : time ? "racing" : "grid" };
      };
      for (let time = 0; time < run.time; time += 0.05) capture.sample(frame(time));
      capture.sample(frame(run.time));
      const result = capture.finish(frame(run.time), circuit(key));
      result.run.date -= i * 60000;
      if (!(await book.save(result))) throw Error("unable to save");
    }
  });
  await page.reload();
  await page.waitForSelector("#garage", { timeout: 35000 });
  await started(page);
  await page.click('#garage [data-action="history"]');
  await page.click('[data-run="0"]');
  assert.match(await page.textContent(".run-info"), /Standard aids · Automatic/);
  await page.click('[data-log="telemetry"]');
  await settled();
  // the slower lap from rest against the flying lap, and never an empty channel.
  assert.match(await text(".pick.theirs select"), /Reference driver/);
  for (const id of ["driving", "car", "tyres", "corners"]) {
    await view(id);
    await shot(id);
  }
  assert.equal(await page.locator("#telemetry tbody tr").count(), 19);
  await page.click('#telemetry tbody [data-turn="4"]');
  assert.equal(await page.getAttribute('.turns [data-turn="4"]', "aria-pressed"), "true");
  assert.ok(!(await page.isVisible("#telemetry .table")));
  await shot("corner");
  const at = await text("footer output");
  await page.locator(".canvases canvas").nth(1).hover({ position: { x: 300, y: 200 } });
  assert.notEqual(await text("footer output"), at);
  const box = await page.locator(".canvases canvas").nth(1).boundingBox();
  await page.mouse.wheel(0, -200);
  await page.waitForTimeout(100);
  await page.mouse.move(box.x + 500, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 420, box.y + 200, { steps: 4 });
  await page.mouse.up();
  await page.mouse.dblclick(box.x + 500, box.y + 200);
  assert.equal(await page.getAttribute('.turns [data-turn="all"]', "aria-pressed"), "true");
  await page.locator("#telemetry .line-map").click({ position: { x: 150, y: 60 } });
  await page.keyboard.press("ArrowRight");
  const still = await text("footer output");
  await page.keyboard.press("Space");
  await page.waitForTimeout(400);
  await page.keyboard.press("Space");
  assert.notEqual(await text("footer output"), still);

  const saving = page.waitForEvent("download");
  await page.click('[data-scope="export"]');
  const csv = await Bun.file(await (await saving).path()).text();
  assert.ok(csv.startsWith("distance_m,a_time,a_speed"));
  assert.ok(csv.split("\r\n").length > 3400);

  // the other car on this circuit, then nothing at all.
  await view("tyres");
  const other = await page.locator(".theirs option", { hasText: "BMW M3" }).getAttribute("value");
  await page.selectOption(".theirs select", other);
  await settled();
  await shot("other-car");
  await page.selectOption(".theirs select", "none");
  await page.waitForFunction(() => document.querySelector("#telemetry .verdict small").textContent.startsWith("Lap"));
  await view("driving");
  await shot("alone");
  await page.keyboard.press("Escape");
  assert.ok(!(await page.isVisible("#telemetry")));
  assert.ok(await page.isVisible("#history"), "closing the laps returns to the history");

  await page.click('[data-run="1"]');
  await page.click('[data-log="telemetry"]');
  await settled();
  await view("tyres");
  assert.match(await text(".wheels"), /no tyre data/);
  await shot("older-run");
  await view("car");
  await shot("older-run-car");

  await view("driving");
  for (const [width, height] of [[1024, 720], [390, 844], [320, 568], [844, 390]]) {
    await page.setViewportSize({ width, height });
    for (const id of ["driving", "corners"]) {
      await view(id);
      await page.waitForTimeout(120);
      await shot(width + "-" + id);
      const clipped = await page.locator("#telemetry .line-map").evaluate((map) => {
        const bounds = map.getBoundingClientRect();
        return [...map.querySelectorAll("text")].filter((label) => {
          const box = label.getBoundingClientRect();
          return box.left < bounds.left || box.right > bounds.right || box.top < bounds.top || box.bottom > bounds.bottom;
        }).map((label) => label.textContent);
      });
      assert.deepEqual(clipped, [], "turn labels outside the map at " + width);
      for (const node of ["[data-scope=close]", "[data-scope=play]", ".pick.mine select", ".pick.theirs select", ".verdict"]) {
        const box = await page.locator("#telemetry " + node).boundingBox();
        assert.ok(box && box.x >= 0 && box.x + box.width <= width + 1 && box.y >= 0 && box.y + box.height <= height + 1, node + " outside " + width);
      }
    }
  }
  assert.deepEqual(errors, []);
  console.log("lap screen, comparisons, corner table, export, older runs, setup and small layouts passed");
} catch (error) {
  await shot("failure");
  console.error(errors);
  throw error;
} finally {
  await browser.close();
}
