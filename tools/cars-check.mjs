// exercise every film car against a stale-engine preview: force the rendered
// body while Vector's physics drive, then check the rig, the garage render
// and the cockpit windscreen. usage:
//   SHOTS=/tmp/cars-shots bun tools/cars-check.mjs http://127.0.0.1:8899/ [id...]
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { roadCars, vehicle } from "../deck/models.js";
import { join } from "node:path";
import assert from "node:assert/strict";

const base = process.argv[2] || "http://127.0.0.1:8899/";
const ids = process.argv.slice(3).length
  ? process.argv.slice(3)
  : roadCars.map((c) => c.id).filter((id) => !["gt3", "touring", "m3", "g63"].includes(id));
const browser = await chromium.launch({ channel: "chromium", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
const errors = [];
page.setDefaultTimeout(60000);
page.on("pageerror", (e) => errors.push(e.stack || e.message));
page.on("console", (m) => {
  if (m.type() === "error" && /THREE|shader|WebGL/i.test(m.text())) errors.push(m.text().slice(0, 600));
});
const settle = (ms = 700) => page.waitForTimeout(ms);
const shot = async (name) => {
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, name + ".jpg"), quality: 90 });
};
const click = (id, area = "#garage") => page.locator(area + ' [data-action="' + id + '"]').click();

// same handle as mcqueen.mjs: expose the fleet rigs and force the rendered
// model; the stale wasm answers every film car with Vector physics.
await page.route("**/deck/drive.js*", async (route) => {
  const response = await route.fetch();
  const source = await response.text();
  const body = source
    .replace("const cars = fleet(id);", "$& window.__cars = cars;")
    .replace(
      "const id = vehicleId(menu ? options : state);",
      "const id = window.__forceId || vehicleId(menu ? options : state);",
    );
  assert.notEqual(body, source);
  await route.fulfill({ response, body });
});

const rig = () =>
  page.evaluate(() => {
    const { body, wheels, radius } = window.__cars[0].rig;
    return {
      radius,
      parts: body.children.map((c) => c.name),
      wheels: wheels.map((w) => w.position.toArray().map((n) => +n.toFixed(3))),
      wheelParts: wheels.map((w) => w.children.length),
      paint: body.getObjectByName("Paint")?.material.color.getHexString(),
    };
  });

try {
  await page.goto(new URL("?track=spa", base).href);
  await page.waitForSelector("#garage");
  // windscreen hook once: children of hidden parts don't count as blocking.
  await page.evaluate(async () => {
    const T = await import("/deck/three.js");
    const before = T.Scene.prototype.onBeforeRender;
    const ray = new T.Raycaster();
    T.Scene.prototype.onBeforeRender = function (renderer, scene, camera, ...rest) {
      const car = this.getObjectByName("Chassis");
      if (car && camera.isPerspectiveCamera && !renderer.getRenderTarget() &&
          document.querySelector("#hud")?.dataset.camera === "cockpit") {
        const blocked = [];
        for (const x of [-0.28, 0, 0.28]) {
          ray.setFromCamera(new T.Vector2(x, 0), camera);
          const hits = ray
            .intersectObject(car, true)
            .filter((h) => {
              for (let o = h.object; o && o !== car; o = o.parent) if (!o.visible) return false;
              return h.distance < 3;
            });
          if (hits.length) blocked.push(hits[0].object.name);
        }
        window.windshield = blocked;
      }
      return before.call(this, renderer, scene, camera, ...rest);
    };
  });

  for (const id of ids) {
    const spec = vehicle(id);
    await click("models");
    await click("pick-" + id, "#road-cars");
    await page.waitForFunction(
      (id) => new URL(location.href).searchParams.get("car") === id,
      id,
    );
    await page.waitForFunction(
      () => document.querySelector("#garage .vehicle-choice")?.getAttribute("aria-busy") !== "true",
    );
    // the garage turntable already renders the picked car; only the race
    // needs the force, because the stale wasm answers Vector for a film id.
    await page.evaluate((id) => (window.__forceId = id), id);
    await settle(1400);
    const at = await rig();
    console.log(id, "rig", JSON.stringify(at));
    assert.ok(at.paint === "ffffff", `${id} paint should stay white for the livery`);
    assert.equal(at.wheels.length, 4, `${id} wheel pivots`);
    for (const [i, w] of at.wheels.entries())
      assert.ok(Math.abs(w[1] - at.radius) < 0.02, `${id} wheel ${i} ride ${JSON.stringify(w)} vs ${at.radius}`);
    for (const [i, n] of at.wheelParts.entries())
      assert.ok(n > 0, `${id} wheel ${i} has no meshes`);
    await shot(id + "-garage");

    await click("watch");
    await page.waitForSelector("#hud:not([hidden])");
    await settle(2600);
    await shot(id + "-grid");
    await settle(7000);
    await shot(id + "-racing");
    // to cockpit, verify the windscreen rays, then back to chase.
    let cam = await page.getAttribute("#hud", "data-camera");
    for (let i = 0; i < 4 && cam !== "cockpit"; i++) {
      await click("camera", "#hud").catch(() => {});
      await settle(900);
      cam = await page.getAttribute("#hud", "data-camera");
    }
    await shot(id + "-cockpit");
    await page.waitForFunction(() => window.windshield !== undefined && window.windshield !== null);
    const blocked = await page.evaluate(() => window.windshield);
    console.log(id, "windshield", JSON.stringify(blocked));
    await page.evaluate(() => (window.windshield = null));
    await click("pause", "#hud");
    await click("menu", "#pause");
    await page.waitForSelector("#garage:not([hidden])");
    await settle(600);
  }
  assert.deepEqual(errors, []);
  console.log("cars-check ok");
} catch (error) {
  await shot("failure").catch(() => {});
  for (const line of errors) console.error(line);
  throw error;
} finally {
  await browser.close();
}
