// pick Lightning McQueen, check the garage, a race and the cameras.
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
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
const turn = async (key, times) => {
  for (let i = 0; i < times; i++) await page.keyboard.press(key);
};

// the test browser alone gets a handle on the cars, to measure the rig.
// a stale engine build answers every unknown car with the Vector; keep the
// rendered body on McQueen while the borrowed physics drive.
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
await page.addInitScript(() => (window.__forceId = "mcqueen"));
const rig = () =>
  page.evaluate(() => {
    const { body, wheels, radius } = window.__cars[0].rig;
    body.updateWorldMatrix(true, true);
    const v = wheels[0].position.clone();
    const min = [1e9, 1e9, 1e9],
      max = [-1e9, -1e9, -1e9];
    // measure in body-local space: the turntable can hold the car mid-turn.
    body.traverse((mesh) => {
      if (!mesh.isMesh || !mesh.visible) return;
      mesh.geometry.computeBoundingBox();
      const b = mesh.geometry.boundingBox;
      for (const cx of [b.min, b.max])
        for (const cy of [b.min, b.max])
          for (const cz of [b.min, b.max]) {
            v.set(cx === b.min ? b.min.x : b.max.x, cy.y, cz.z);
            mesh.localToWorld(v);
            body.worldToLocal(v);
            for (let i = 0; i < 3; i++) {
              min[i] = Math.min(min[i], v.getComponent(i));
              max[i] = Math.max(max[i], v.getComponent(i));
            }
          }
    });
    return {
      dims: max.map((m, i) => +(m - min[i]).toFixed(3)),
      ground: +min[1].toFixed(3),
      wheels: wheels.map((w) => w.position.toArray().map((n) => +n.toFixed(3))),
      radius,
      paint: body.getObjectByName("Paint")?.material.color.getHexString(),
      parts: body.children.map((c) => c.name),
      wheelParts: wheels.map((w) => w.children.length),
    };
  });

try {
  await page.goto(new URL("?track=spa&car=mcqueen", base).href);
  await page.waitForSelector("#garage");
  await settle(1600);
  const at = await rig();
  // 4.0 m x 1.98 m wide, wheels on the ground, wheelbase 2.23 m.
  assert.ok(Math.abs(at.dims[0] - 1.98) < 0.05 && Math.abs(at.dims[2] - 4.0) < 0.08, "size " + JSON.stringify(at));
  assert.ok(at.wheels[2][2] - at.wheels[0][2] > 2.1, "axle " + JSON.stringify(at.wheels));
  for (const w of at.wheels) assert.ok(Math.abs(w[1] - at.radius) < 0.01, "wheel ride " + JSON.stringify(w));
  assert.equal(at.paint, "ffffff");
  console.log("rig", JSON.stringify(at));
  await shot("mcqueen-garage");
  await turn("a", 6);
  await settle();
  await shot("mcqueen-rear");
  await turn("d", 6);

  // like garage.mjs: no solid panel may cross the windscreen rays.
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
              // a hidden parent (Glass, Driver) takes its children with it.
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

  await click("watch");
  await page.waitForSelector("#hud:not([hidden])");
  await settle(2500);
  await shot("mcqueen-grid");
  await settle(9000);
  await shot("mcqueen-racing");
  for (const [view, wait] of [
    ["camera", 900],
    ["camera", 900],
    ["behind", 1200],
  ]) {
    await click(view, "#hud").catch(() => {});
    await settle(wait);
    await shot("mcqueen-view-" + view);
    if ((await page.getAttribute("#hud", "data-camera")) === "cockpit") {
      const view = await page.waitForFunction(() => window.windshield);
      assert.deepEqual(await view.jsonValue(), [], "blocked windshield");
    }
  }
  await click("pause", "#hud");
  await click("menu", "#pause");
  await page.waitForSelector("#garage:not([hidden])");

  for (const [width, height] of [
    [390, 844],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    await settle(800);
    await shot(`mcqueen-garage-${width}`);
  }

  assert.deepEqual(errors, []);
  console.log("mcqueen ok");
} catch (error) {
  await shot("failure").catch(() => {});
  for (const line of errors) console.error(line);
  throw error;
} finally {
  await browser.close();
}
