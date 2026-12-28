// exercise the production garage, network error recovery, camera modes and real grid.
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { roadCars, vehicle } from "../deck/models.js";
import { constructors } from "../deck/lineup.js";
import { join } from "node:path";
import assert from "node:assert/strict";
import { started } from "./started.mjs";

const base = process.argv[2] || "http://127.0.0.1:8794/";
const browser = await chromium.launch({ channel: "chromium", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
const requests = [];
const errors = [];
const click = (id, area = "#garage") => page.locator(area + ' [data-action="' + id + '"]').click();
const picker = page.locator("#road-cars");
page.setDefaultTimeout(20000);
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error" && /THREE|shader|WebGL/i.test(m.text())) errors.push(m.text().slice(0, 280));
});
const shot = async (name) => {
  if (!process.env.SHOTS) return;
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
  await page.screenshot({ path: join(process.env.SHOTS, name + ".jpg"), quality: 94 });
};
async function selected(id) {
  await page.waitForFunction((id) => {
    const choice = document.querySelector("#garage .vehicle-choice");
    return (
      !document.querySelector("#road-cars").open &&
      new URL(location.href).searchParams.get("car") === id &&
      choice.getAttribute("aria-busy") !== "true"
    );
  }, id);
  const active = page.locator('#garage .vehicle-choice [aria-pressed="true"]');
  assert.equal(await active.getAttribute("data-action"), id === "formula" ? "formula" : "gt");
  if (id !== "formula") assert.equal(await active.locator("small").textContent(), vehicle(id).short);
}

try {
  let fail = true;
  await page.route("**/*.glb", async (route) => {
    const name = new URL(route.request().url()).pathname.split("/").pop();
    requests.push(name);
    if (name === "bmw-m3.glb" && fail) {
      fail = false;
      return route.abort();
    }
    return route.continue();
  });
  await page.goto(base);
  await page.waitForSelector("#racing.drawn");
  await started(page);
  assert.deepEqual(
    requests.filter((name) =>
      [
        "bmw-m3.glb", "amg-g63.glb", "porsche-911-gt3.glb", "formula.glb", "vector-gt.glb",
        "lightning-mcqueen.glb", "jackson-storm.glb", "cruz-ramirez.glb", "snot-rod.glb",
        "dj.glb", "shu-todoroki.glb", "bobby-swift.glb", "tow-mater.glb", "doc-hudson.glb",
        "sally.glb", "sarge.glb", "fillmore.glb", "guido.glb", "larry-rv.glb",
        "leak-less-52.glb", "rpm-64.glb",
      ].includes(name),
    ),
    ["formula.glb"],
  );
  // inspect the actual world render before the dashboard pass. the solid
  // exterior must not sit in front of the driver's windscreen.
  await page.evaluate(async () => {
    const T = await import("/deck/three.js");
    const before = T.Scene.prototype.onBeforeRender;
    const ray = new T.Raycaster();
    T.Scene.prototype.onBeforeRender = function (renderer, scene, camera, ...rest) {
      const car = this.getObjectByName("Chassis");
      if (
        car &&
        camera.isPerspectiveCamera &&
        // the mirrors and the preparation look through other lenses.
        Math.abs(camera.aspect - innerWidth / innerHeight) < 0.01 &&
        document.querySelector("#hud")?.dataset.camera === "cockpit"
      ) {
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
  assert.equal(await page.getAttribute("#racing", "data-venue"), "spa");
  // check the material submitted to webgl, including changes when the chassis stays the same.
  await page.evaluate(async () => {
    const T = await import("/deck/three.js");
    const { colours, paintMap } = await import("/deck/team.js");
    const { constructors } = await import("/deck/lineup.js");
    const sheets = new Map(constructors.map(team => [colours(0, team).body.map, team]));
    const before = T.Scene.prototype.onBeforeRender;
    T.Scene.prototype.onBeforeRender = function (...args) {
      const ink = this.getObjectByName("Ink");
      const team = ink && sheets.get(ink.material.map);
      if (team) {
        const car = ink.parent.parent;
        const paint = car.getObjectByName("Paint");
        const { side } = colours(0, team);
        const wheels = ["RearR", "RearL", "FrontR", "FrontL"].every((name, i) => {
          const wheel = car.getObjectByName(name);
          const face = wheel.userData.hub.children.find(mesh => mesh.name.startsWith("Lettering"));
          return face.material.map === side[i % 2].map;
        });
        window.shownTeam = wheels && paint.material.map === paintMap(team) && team.name;
      }
      return before.apply(this, args);
    };
    window.restoreTeamCheck = () => { T.Scene.prototype.onBeforeRender = before; };
  });
  const tiles = picker.locator(".car-list:visible button");
  async function checkGrid(count) {
    assert.equal(await tiles.count(), count);
    const images = await tiles.evaluateAll(buttons => buttons.map(button => {
      const preview = button.querySelector(".photo");
      const box = button.getBoundingClientRect();
      const photo = preview.getBoundingClientRect(), label = button.querySelector("span").getBoundingClientRect();
      if (photo.height < 25 || photo.bottom > label.top + 1 || label.bottom > box.bottom + 1 ||
          button.scrollWidth > button.clientWidth) throw Error("clipped tile " + button.innerText);
      return getComputedStyle(preview).backgroundImage.slice(5, -2);
    }));
    await page.evaluate(urls => Promise.all(urls.map(src => {
      const image = new Image();
      image.src = src;
      return image.decode();
    })), [...new Set(images)]);
  }
  await click("models");
  await checkGrid(constructors.length);
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.locator(":focus").getAttribute("data-action"), "team-1");
  await click("show-road", "#road-cars");
  await checkGrid(roadCars.length);
  await page.keyboard.press("Escape");
  assert.equal(await page.locator('#garage [data-action="formula"]').getAttribute("aria-pressed"), "true");
  for (const team of [...constructors.slice(1), constructors[0]]) {
    await click("models");
    await click("team-" + team.row, "#road-cars");
    await selected("formula");
    assert.equal(await page.textContent('#garage [data-action="formula"] small'), team.name);
    await page.waitForFunction(name => window.shownTeam === name, team.name);
  }
  await page.evaluate(() => window.restoreTeamCheck());
  assert.equal(requests.filter(name => name === "formula.glb").length, 1);
  const summary = page.locator('#garage [data-action="configure"] small');
  assert.equal(await summary.textContent(), "2 laps · 20 cars · P20 · Club");
  assert.equal(await page.isVisible("#garage .levels"), false);
  await click("tracks");
  assert.equal(await page.locator(".venues button:visible").count(), 12);
  assert.equal(await page.locator(":focus").getAttribute("data-action"), "venue-spa");
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.locator(":focus").getAttribute("data-action"), "venue-spielberg");
  await page.keyboard.press("Escape");
  assert.equal(await page.getAttribute("#racing", "data-venue"), "spa");
  await click("configure");
  await click("fewer-cars");
  await click("start-ahead");
  await click("rivals-pro");
  await click("assist-sport");
  await click("ghost");
  await click("done");
  assert.equal(await summary.textContent(), "2 laps · 19 cars · P18 · Pro");
  await click("trial");
  assert.equal(await summary.textContent(), "2 laps · Sport assists · Ghost off");
  await click("configure");
  assert.equal(await page.isVisible("#garage .levels"), false);
  assert.equal(await page.isVisible("#garage .lineup"), false);
  await click("assist-standard");
  await click("ghost");
  await page.keyboard.press("Escape");
  await click("race");
  assert.equal(await summary.textContent(), "2 laps · 19 cars · P18 · Pro");
  await click("configure");
  await click("start-behind");
  await click("more-cars");
  await click("rivals-club");
  assert.equal(await page.textContent("#laps b"), "2 laps");
  await click("more-laps");
  assert.equal(await page.textContent("#laps b"), "3 laps");
  await click("done");
  assert.equal(await summary.textContent(), "3 laps · 20 cars · P20 · Club");
  await click("gt");
  await selected("gt3");
  assert.ok(!(await picker.isVisible()));
  await click("models");
  await picker.waitFor();
  await shot("picker");
  for (const car of roadCars)
    assert.ok((await picker.innerText()).toLowerCase().includes(car.label.toLowerCase()));
  await click("pick-m3", "#road-cars");
  await picker.getByText(/couldn’t load/i).waitFor();
  await shot("retry");
  await click("pick-m3", "#road-cars");
  await selected("m3");
  assert.equal(requests.filter((s) => s === "bmw-m3.glb").length, 2);
  await click("formula");
  await selected("formula");
  await click("gt");
  await selected("m3");
  await click("models");
  await page.keyboard.press("Escape");
  await picker.waitFor({ state: "hidden" });
  for (const model of [
    "m3", "touring", "g63", "gt3", "mcqueen",
    "jackson-storm", "cruz-ramirez", "snot-rod", "dj", "shu-todoroki",
    "bobby-swift", "tow-mater", "doc-hudson", "sally", "sarge", "fillmore",
    "guido", "larry-rv", "leak-less-52", "rpm-64", "formula",
  ]) {
    if (model === "formula") await click(model);
    else if (model !== "m3") {
      await click("models");
      await click("pick-" + model, "#road-cars");
    }
    await selected(model);
    await shot(model + "-menu");
    await click("trial");
    await click("launch");
    await page.waitForSelector("#hud");
    const state = await page.evaluate(() =>
      JSON.parse(document.querySelector("[data-testid=race-state]").textContent),
    );
    assert.equal(state.laps, 3);
    assert.equal(state.model, model);
    assert.equal(state.formula, model === "formula");
    assert.ok(state.trial && !state.auto && !state.assisted);
    assert.equal(state.cars.length, 1);
    await page.evaluate(() => {
      window.windshield = null;
    });
    for (const mode of ["chase", "nose", "cockpit", "chase"]) {
      const active = await page.getAttribute("#hud", "data-camera");
      if (active !== mode) await click("camera", "#hud");
      await page.waitForSelector('#hud[data-camera="' + mode + '"]');
      await shot(model + "-" + mode);
      if (mode === "cockpit") {
        const view = await page.waitForFunction(() => window.windshield);
        assert.deepEqual(await view.jsonValue(), [], model + " blocked windshield");
      }
    }
    await click("pause", "#hud");
    await click("menu", "#pause");
    await page.waitForSelector("#garage");
    console.log(model, "grid and cameras ok");
  }
  assert.equal(requests.filter((name) => name === "porsche-911-gt3.glb").length, 1);
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [320, 580],
  ]) {
    await page.setViewportSize({ width, height });
    await click("models");
    await picker.waitFor();
    await click("show-formula", "#road-cars");
    await checkGrid(constructors.length);
    await click("show-road", "#road-cars");
    await checkGrid(roadCars.length);
    await shot("picker-" + width);
    const box = await picker.boundingBox();
    assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width + 1 && box.y + box.height <= height + 1);
    assert.ok(await picker.evaluate((d) => d.scrollWidth <= d.clientWidth));
    await click("pick-g63", "#road-cars");
    await selected("g63");
    await shot("garage-" + width);
    await click("tracks");
    const tiles = page.locator(".venues button");
    assert.ok(await tiles.evaluateAll(items => items.every(item =>
      item.scrollHeight <= item.clientHeight + 1 && item.scrollWidth <= item.clientWidth + 1
    )), "clipped track at " + width);
    await click("close-tracks");
    await click("configure");
    assert.ok(await page.locator("#race-setup .adjustments").evaluate(el => el.scrollWidth <= el.clientWidth));
    await click("done");
    // choosing from the bottom of the list and reopening should bring that car back into view.
    await click("models");
    await click("pick-rpm-64", "#road-cars");
    await selected("rpm-64");
    await click("models");
    assert.ok(await picker.locator('#road-list [aria-pressed="true"]').evaluate(tile => {
      const item = tile.getBoundingClientRect(), list = tile.parentElement.getBoundingClientRect();
      return item.top >= list.top - 1 && item.bottom <= list.bottom + 1;
    }));
    await click("cancel-car", "#road-cars");
  }
  assert.deepEqual(errors, []);

  // a release arrives while a page is open. what the page has loaded does not fit to the new files, so it cannot build another
  // circuit. it loads itself again, and there the chosen circuit stands.
  const old = await browser.newPage({ viewport: { width: 1120, height: 700 } });
  let loads = 0,
    newer = 'export { later as buildGrandPrix } from "../patches.js";';
  old.setDefaultTimeout(30000);
  old.on("load", () => loads++);
  // its clock says that it has been open for a minute.
  await old.addInitScript(() => {
    const now = performance.now.bind(performance),
      ask = window.requestAnimationFrame;
    performance.now = () => now() + 60000;
    window.requestAnimationFrame = (draw) => ask((time) => draw(time + 60000));
  });
  // the page keeps a file that it could not use, so it asks for it only once.
  await old.route("**/circuits/venue.js", (route) => {
    if (!newer) return route.continue();
    const body = newer;
    newer = "";
    return route.fulfill({ contentType: "text/javascript", body });
  });
  await old.goto(new URL("?track=aurelia&car=gt3", base).href);
  await old.waitForSelector("#racing.drawn");
  await started(old);
  await old.locator('#garage [data-action="tracks"]').click();
  await old.locator('#garage [data-action="venue-monaco"]').click();
  await old.waitForFunction(() => document.querySelector(".details").textContent.startsWith("Couldn’t load Monaco"));
  await old.waitForEvent("load");
  await old.waitForSelector("#racing.drawn");
  await old.locator('#garage [data-action="launch"]').click();
  await old.waitForFunction(() => {
    const { phase, circuit } = JSON.parse(document.querySelector("[data-testid=race-state]").textContent || "{}");
    return phase === "grid" && circuit === "monaco";
  });
  assert.equal(loads, 2);
  console.log("an old page loads itself again");
} catch (e) {
  await shot("failure");
  console.log(errors, requests);
  throw e;
} finally {
  await browser.close();
}
