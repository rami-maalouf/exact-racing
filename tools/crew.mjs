// pick each original driver, check the garage and a race, then go back to team colours.
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { crew, lineup } from "../deck/crew.js";
import { join } from "node:path";
import assert from "node:assert/strict";

const base = process.argv[2] || "http://127.0.0.1:8794/";
const browser = await chromium.launch({ channel: "chromium", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
const errors = [];
page.setDefaultTimeout(60000);
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error" && /THREE|shader|WebGL/i.test(m.text())) errors.push(m.text().slice(0, 600));
});
const settle = (ms = 700) => page.waitForTimeout(ms);
const shot = async (name) => {
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, name + ".jpg"), quality: 90 });
};
const click = (id, area = "#garage") => page.locator(area + ' [data-action="' + id + '"]').click();
async function pick(id) {
  await click("drivers");
  await page.locator("#crew").waitFor();
  await click("drive-" + id, "#crew");
  await page.locator("#crew").waitFor({ state: "hidden" });
}
const turn = async (key, times) => {
  for (let i = 0; i < times; i++) await page.keyboard.press(key);
};

// the test browser alone gets a handle on the cars, to see where their gear is.
await page.route("**/deck/drive.js*", async (route) => {
  const response = await route.fetch();
  const source = await response.text();
  const body = source.replace("cars.forEach((car, i) => car.wear(", "window.__cars = cars;\n    $&");
  assert.notEqual(body, source);
  await route.fulfill({ response, body });
});
// visible roof gear stays with its car and stands clear of the glass.
const gear = () =>
  page.evaluate(() => {
    const { body } = window.__cars[0].rig;
    body.updateWorldMatrix(true, true);
    const points = (mesh) => {
      const at = mesh.geometry.attributes.position;
      const p = mesh.position.clone();
      return Array.from({ length: at.count }, (_, i) =>
        body.worldToLocal(mesh.localToWorld(p.fromBufferAttribute(at, i))).toArray(),
      );
    };
    const found = [];
    for (const group of body.children.filter((node) => node.type === "Group" && node.visible))
      group.traverse((mesh) => mesh.userData.crewGear && found.push(...points(mesh)));
    const reach = (axis) => Math.max(0, ...found.map((p) => Math.abs(p[axis])));
    return {
      x: reach(0),
      top: reach(1),
      z: reach(2),
      glass: Math.max(...points(body.getObjectByName("Glass")).map((p) => p[1])),
    };
  });

try {
  const car = process.env.CAR || "gt3";
  await page.goto(new URL("?track=spa&car=" + car, base).href);
  await page.waitForSelector("#garage");
  await click("drivers");
  await settle();
  await shot("picker");
  await click("cancel-driver", "#crew");
  for (const driver of crew) {
    await pick(driver.id);
    assert.equal(new URL(page.url()).searchParams.get("driver"), driver.id);
    assert.equal(await page.locator('#garage [data-action="drivers"] b').innerText(), driver.name);
    for (const rival of lineup(driver.id).slice(1))
      assert.ok((await page.locator("#garage .details").innerText()).includes(rival.name));
    await settle(1200);
    const at = await gear();
    assert.ok(at.x < 1.2 && at.top < 2.8 && at.z < 2.6, driver.name + " gear strays " + JSON.stringify(at));
    assert.ok(at.top > at.glass + 0.05, driver.name + " gear is buried " + JSON.stringify(at));
    await shot(car + "-" + driver.id + "-garage");
    await turn("a", 5);
    await settle();
    await shot(car + "-" + driver.id + "-rear");
    await turn("d", 5);
  }

  await pick("pepper");
  await click("watch");
  await page.waitForSelector("#hud:not([hidden])");
  await settle(1500);
  await shot(car + "-grid");
  const rows = page.locator("#crew-order > div:not([hidden]) strong");
  await rows.first().waitFor();
  assert.deepEqual(
    (await rows.allInnerTexts()).map((s) => s.replace(" · You", "")).sort(),
    crew.map((d) => d.name).sort(),
  );
  await settle(9000);
  await shot(car + "-racing");
  await click("pause", "#hud");
  await click("menu", "#pause");
  await page.waitForSelector("#garage:not([hidden])");

  await click("trial");
  await click("launch");
  await page.waitForSelector("#hud:not([hidden])");
  await settle(1500);
  assert.ok(await page.locator("#crew-order").isHidden(), "a time trial has no running order");
  await click("pause", "#hud");
  await click("menu", "#pause");
  await click("race");

  await pick("team");
  assert.equal(new URL(page.url()).searchParams.get("driver"), null);
  await settle();
  await shot(car + "-team");

  for (const [width, height] of [
    [390, 844],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    await pick("biscuit");
    await settle();
    await shot("garage-" + width);
    await click("drivers");
    await settle(300);
    await shot("picker-" + width);
    const box = await page.locator("#crew").boundingBox();
    assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width + 1 && box.y + box.height <= height + 1);
    await click("cancel-driver", "#crew");
  }
  assert.deepEqual(errors, []);
  console.log(car, "crew ok");
} catch (e) {
  await shot("failure");
  console.log(errors);
  throw e;
} finally {
  await browser.close();
}
