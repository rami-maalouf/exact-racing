// exercise the packaged game through its visible controls and published frames.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { circuits, position, surveyed } from "../deck/track.js";
import { advisories, panels } from "../deck/circuits/marshalling.js";
import { sites } from "../deck/circuits/sites.js";
import { needs } from "../deck/needs.js";
import { started } from "./started.mjs";

await Promise.all(circuits.map(({ key }) => surveyed(key)));

const base = process.argv[2] || "http://127.0.0.1:8794/";
const browser = await chromium.launch({ channel: "chromium", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
// a car that nobody steers has to find a straight way to the first corner, and the first rows stand on one everywhere.
await page.addInitScript(() => localStorage.setItem("exact-racing:setup", JSON.stringify({ drivers: 4 })));
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text().slice(0, 350));
});
page.setDefaultTimeout(20000);
const asked = new Set();
page.on("request", (request) => asked.add(new URL(request.url()).pathname.split("/deck/")[1]));
const click = (name, section = "#garage") => page.locator(section + ' [data-action="' + name + '"]').click();
const read = () =>
  page.evaluate(() => JSON.parse(document.querySelector("[data-testid=race-state]").textContent));
const wait = (phase) =>
  page.waitForFunction(
    (name) => JSON.parse(document.querySelector("[data-testid=race-state]").textContent).phase === name,
    phase,
  );
// how far the formula car and the road car go straight on from the grid, before they brake. the road car needs 205 m to
// reach 162 km/h. the first turn of las vegas comes early, the road of interlagos bends at 320 m, and the one of austin
// at 450 m. in monaco and in montreal the road bends after some metres, and in miami the first turn comes 250 m after the grid.
const runs = {
  spa: [290, 324],
  spielberg: [365, 365],
  vegas: [280, 300],
  monaco: [26, 26],
  silverstone: [230, 330],
  suzuka: [545, 545],
  interlagos: [180, 270],
  austin: [440, 510],
  montreal: [30, 30],
  monza: [440, 530],
  miami: [280, 330],
};
function checkWarnings(t) {
  const sites = panels[t.key];
  assert.equal(sites.length, { spa: 21, vegas: 21, monaco: 19, silverstone: 17, suzuka: 29, austin: 20, montreal: 15, monza: 17, miami: 21 }[t.key] ?? 16);
  const lamps = new Float32Array(sites.length);
  for (let i = 0; i < sites.length; i++) {
    const s = Math.abs(sites[i]);
    assert.ok(s < t.length && (i === 0 || s > Math.abs(sites[i - 1])));
  }
  const stop = (s) => Object.freeze({ s, h: t.at(s).h, speed: 0, impact: 0, finish: 0 });
  // just after the control line, and before the first panel, which hangs at 2 m in monza.
  const first = stop(t.length + Math.min(3, Math.abs(sites[0]) / 2));
  const next = stop(Math.abs(sites[0]) + 10);
  const race = Object.freeze({ phase: "racing", time: 70, cars: [first] });
  advisories(t, { ...race, phase: "grid" }, lamps);
  assert.ok(lamps.every((n) => n === 0));
  advisories(t, race, lamps);
  assert.equal(lamps.at(-1), 2);
  assert.equal(lamps[0], 1);
  if (t.key === "spa") {
    advisories(t, { ...race, cars: [stop(1410)] }, lamps);
    assert.deepEqual(Array.from(lamps.slice(2, 5)), [2, 2, 1]);
    advisories(t, { ...race, cars: [stop(1900)] }, lamps);
    assert.deepEqual(Array.from(lamps.slice(2, 6)), [2, 2, 2, 1]);
  }
  // a second incident overrides the green at the next post, in either order.
  for (const cars of [
    [first, next],
    [next, first],
  ]) {
    advisories(t, { ...race, cars }, lamps);
    assert.equal(lamps[0], 2);
    assert.equal(lamps[1], 1);
  }
  for (const change of [{ impact: 5 }, { speed: -8 }, { h: next.h + Math.PI }]) {
    advisories(t, { ...race, cars: [{ ...next, speed: 22, ...change }] }, lamps);
    assert.equal(lamps[0], 2);
  }
  advisories(
    t,
    {
      ...race,
      cars: [
        { ...first, finish: 50 },
        { ...next, speed: 40 },
      ],
    },
    lamps,
  );
  assert.ok(lamps.every((n) => n === 0));
}
async function shot(name) {
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, name + ".jpg"), quality: 92 });
}
async function select(t) {
  await page.waitForSelector('#garage [data-action="venue-' + t.key + '"][aria-pressed=true]', { state: "attached" });
  assert.equal(await page.locator("#garage h1").getAttribute("aria-label"), t.name);
  assert.ok((await page.textContent("#garage .eyebrow")).includes((t.length / 1000).toFixed(3)));
  if (t.corners.length) assert.equal(new URL(page.url()).searchParams.get("track"), t.key);
  assert.equal(await page.locator("#minimap circle").count(), 20);
  assert.equal(
    await page.locator("#minimap .route path").first().getAttribute("d"),
    await page.locator('.venues [aria-pressed=true] path').getAttribute("d"),
  );
}
const settled = () => page.evaluate(async () => (await import("/deck/racing.js")).settled());
// a circuit that needs another file than those in its list still comes, but later than it could.
async function checkNeeds(track) {
  await settled();
  const late = [...asked].filter((name) => name && !needs[track.key].includes(name));
  assert.deepEqual(late, [], track.key + " needs other files now. run bun tools/needs.mjs");
}
async function checkStand(track) {
  await page.waitForSelector("#racing.drawn");
  // verify the exported bays with the same loader the driver uses. a misplaced
  // instance leaves spectators suspended in midair even when the file loads.
  const report = await page.evaluate(async (key) => {
    const { sites } = await import("/deck/circuits/sites.js");
    const { GLTFLoader, Matrix4 } = await import("/deck/three.js");
    const path = "/deck/circuits/" + sites[key].name + ".glb";
    await new Promise(requestAnimationFrame);
    const loaded = performance.getEntriesByType("resource").some((r) => r.name.endsWith(path));
    const { scene } = await new GLTFLoader().loadAsync(path);
    const seating = [];
    let meshes = 0;
    scene.traverse((obj) => {
      if (obj.isMesh) meshes++;
      const seats = obj.userData.seating;
      if (!seats) return;
      const matrix = new Matrix4();
      const positions = Array.from({ length: obj.count }, (_, i) => {
        obj.getMatrixAt(i, matrix);
        return -matrix.elements[14];
      });
      seating.push({ ...seats, positions });
    });
    return { loaded, meshes, seating };
  }, track.key);
  assert.ok(report.loaded && report.meshes <= 16, "load the stand with shared geometry");
  assert.equal(report.seating.length, track.key === "spa" ? 1 : 2);
  for (const { rows, chairs, centres, positions, sunlight } of report.seating) {
    assert.equal(positions.length, centres.length);
    assert.ok(positions.every((p, i) => Math.abs(p - centres[i]) < 0.001));
    assert.ok(chairs > 0 && chairs < 32 && rows > 0);
    assert.equal(sunlight.length, rows * positions.length);
    assert.ok(sunlight.every((n) => Number.isInteger(n) && n >= 0 && n < 2 ** chairs));
    assert.ok(
      sunlight.some((n) => n > 0 && n < 2 ** chairs - 1),
      "partial shade across a row",
    );
  }
}
async function checkSeat(id, formula) {
  await page.keyboard.press("c");
  await page.waitForSelector('#hud[data-camera="cockpit"]');
  const rendered = await page.evaluate(async () => {
    const { Scene } = await import("/deck/three.js");
    const previous = Scene.prototype.onAfterRender;
    const targets = new Set(),
      mirrors = new Set();
    let frames = 0,
      seat,
      lamps;
    Scene.prototype.onAfterRender = function (renderer, ...args) {
      const target = renderer.getRenderTarget();
      targets.add(target?.texture);
      if (mirrors.has(target?.texture)) frames++;
      else if (!lamps) {
        this.traverseVisible((mesh) => {
          if (lamps || mesh.name !== "Chassis") return;
          const light = mesh.getObjectByName("Brake glow");
          if (!light?.visible) return;
          const mask = light.material.map.image;
          const { data } = mask.getContext("2d").getImageData(0, 0, mask.width, mask.height);
          lamps = { lit: data.some((v, i) => i % 4 === 3 && v > 30), size: data.length };
        });
      }
      const wheel = this.getObjectByName("Steering");
      if (wheel) {
        const maps = this.children.map((o) => o.material?.map).filter((m) => targets.has(m));
        for (const map of maps) mirrors.add(map);
        seat = { name: this.name, mirrors: maps.length, angle: wheel.rotation.z };
      }
      previous.call(this, renderer, ...args);
    };
    try {
      for (let i = 0; i < 40 && frames < 2; i++) await new Promise(requestAnimationFrame);
      return { ...seat, lamps, frames, views: mirrors.size };
    } finally {
      Scene.prototype.onAfterRender = previous;
    }
  });
  assert.equal(rendered.name, formula ? "Formula seat" : "GT seat");
  assert.ok(Number.isFinite(rendered.angle));
  assert.ok(rendered.lamps?.lit && rendered.lamps.size < 256 * 1024, "small brake mask follows the pedal");
  assert.equal(rendered.views, 1, "all mirrors share a single rear view");
  assert.ok(rendered.frames >= 2, "the rear view should update");
  assert.equal(rendered.mirrors, formula ? 2 : 3);
  await shot(id + "-cockpit");
}

async function checkLightsOut(t, formula) {
  const id = t.key + (formula ? "-formula" : "-gt");
  await click(formula ? "formula" : "gt");
  await click(formula ? "race" : "trial");
  await shot(id + "-garage");
  await click("launch");
  await wait("grid");
  const start = await read();
  assert.equal(start.circuit, t.key);
  assert.equal(start.formula, formula);
  assert.equal(start.model, formula ? "formula" : "gt3");
  assert.equal(start.cars.length, formula ? 4 : 1);
  // the world can publish the grid one frame before the hud paints it.
  await page.locator("#lights").waitFor({ state: "visible" });
  const besideClock = await page.evaluate(() => {
    const count = document.querySelector("#lights").getBoundingClientRect();
    const clock = document.querySelector("#clock").getBoundingClientRect();
    const buttons = document.querySelector("#hud .buttons").getBoundingClientRect();
    return count.left > clock.right && count.right < buttons.left && count.bottom < innerHeight * 0.18;
  });
  assert.ok(besideClock, "keep the countdown beside the timer and above the gantry");
  assert.ok(Math.abs(start.cars[0].s - t.start + (formula ? 27 : 3)) < 0.01);
  assert.ok(!start.auto && !start.assisted);
  await shot(id + "-grid");
  const run = { to: runs[t.key][formula ? 0 : 1], speed: { monaco: 14, montreal: 18, miami: 40 }[t.key] ?? 45 };
  await page.keyboard.down("w");
  await wait("racing");
  await page.waitForFunction(
    (braking) =>
      JSON.parse(document.querySelector("[data-testid=race-state]").textContent).cars[0].s >= braking,
    run.to,
  );
  const c = (await read()).cars[0];
  assert.equal(await page.locator("#lights").isVisible(), false);
  assert.ok(
    c.speed > run.speed && c.steer === 0 && c.wheel === 0,
    "straight launch at " + c.s + " m, speed " + c.speed + ", steer " + c.steer + ", rack " + c.wheel,
  );
  // without steering the car keeps to a straight line. the road may bend a little below it, as at interlagos.
  const from = position(t, start.cars[0].s, start.cars[0].offset),
    to = position(t, c.s, c.offset);
  const aside = (to.x - from.x) * Math.cos(start.cars[0].h) + (to.z - from.z) * Math.sin(start.cars[0].h);
  assert.ok(Math.abs(aside) < 1.25, "the car drifted " + aside.toFixed(2) + " m out of its starting lane");
  assert.equal(c.hits, 0);
  await shot(id + "-approach");
  await page.keyboard.up("w");
  await page.keyboard.down("Space");
  await page.waitForFunction(
    () => JSON.parse(document.querySelector("[data-testid=race-state]").textContent).cars[0].brake > 0.05,
  );
  await shot(id + "-braking");
  await page.keyboard.down("a");
  await page.waitForTimeout(225);
  // read before the key goes up: the wheel is straight again 140 ms later, and a busy machine can answer after that.
  const moved = await read();
  await page.keyboard.up("a");
  assert.ok(moved.cars[0].steer < 0 && !moved.auto);
  assert.equal(moved.circuit, t.key);
  await page.keyboard.press("c");
  await shot(id + "-nose");
  await checkSeat(id, formula);
  await page.keyboard.up("Space");
  await click("pause", "#hud");
  await page.waitForSelector("#pause");
  assert.equal(await page.textContent("#pause .eyebrow"), t.name);
  await click("camera", "#pause");
  assert.equal(await page.textContent('#pause [data-action="camera"] b'), "chase");
  await click("restart", "#pause");
  await wait("grid");
  assert.deepEqual((await read()).cars, start.cars);
  await click("pause", "#hud");
  await click("menu", "#pause");
  await wait("menu");
  await select(t);
  console.log(id, "grid, steering, camera, restart and garage passed");
}

async function finish(t, formula) {
  const id = t.key + (formula ? "-formula" : "-gt");
  await click("tracks");
  await click("venue-" + t.key);
  await click(formula ? "formula" : "gt");
  await click(formula ? "race" : "trial");
  await click("watch");
  await wait("racing");
  if (process.env.FULL === "cockpit") {
    if ((await page.getAttribute("#hud", "data-camera")) === "chase") await page.keyboard.press("c");
    await page.waitForSelector('#hud:is([data-camera="nose"],[data-camera="cockpit"])');
    if ((await page.getAttribute("#hud", "data-camera")) === "nose") await page.keyboard.press("c");
    await page.waitForSelector('#hud[data-camera="cockpit"]');
  }
  const seen = new Set();
  // keep sampling beyond the start straight. slow corners and the second
  // lap exercise scenery, tyre marks and traffic that a grid sample misses.
  const sample = await page.evaluateHandle(() => {
    const times = [];
    const canvas = document.querySelector("#asphalt");
    let minWidth = canvas.width,
      request,
      last;
    function frame(now) {
      if (last !== undefined) times.push(now - last);
      last = now;
      minWidth = Math.min(minWidth, canvas.width);
      request = requestAnimationFrame(frame);
    }
    request = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(request);
      const elapsed = times.reduce((sum, n) => sum + n, 0);
      times.sort((a, b) => a - b);
      return {
        frames: times.length,
        fps: Number(((times.length * 1000) / elapsed).toFixed(1)),
        p95ms: Number(times[Math.floor(times.length * 0.95)].toFixed(1)),
        p99ms: Number(times[Math.floor(times.length * 0.99)].toFixed(1)),
        minWidth,
      };
    };
  });
  const start = Date.now();
  for (;;) {
    const state = await read();
    assert.equal(state.circuit, t.key);
    assert.equal(state.formula, formula);
    // at lights out the clock reads zero until the first control tick.
    assert.ok(state.auto);
    assert.equal(state.assisted, state.time > 0);
    const c = state.cars[0];
    assert.equal(c.hits, 0);
    assert.ok(Math.abs(c.offset) <= t.at(c.s).half);
    if (state.phase === "finished") {
      const frames = await sample.evaluate((stop) => stop());
      await sample.dispose();
      console.log(id, "full run at 1440 by 900", frames);
      assert.ok(frames.frames > 0 && frames.minWidth > 0);
      assert.equal(state.sectors.length, 6);
      assert.ok(state.sectors.every((s) => s > 0));
      assert.ok(Math.abs(state.time - state.sectors.reduce((sum, n) => sum + n, 0)) < 0.001);
      await page.waitForSelector("#finish tbody tr");
      assert.equal(await page.locator("#finish tbody tr").count(), 2);
      assert.ok((await page.textContent("#finish .eyebrow")).includes(t.name));
      await shot(id + "-finish");
      console.log(id, "two laps", state.time, "s, splits", state.sectors);
      break;
    }
    assert.ok(Date.now() - start < 425000);
    const number = state.sectors.length;
    if (!seen.has(number)) {
      seen.add(number);
      await shot(id + "-sector-" + number);
    }
    await page.waitForTimeout(380);
  }
  await click("menu", "#finish");
  await page.waitForSelector("#garage");
  assert.equal(await page.textContent("#record"), "");
}
try {
  const [original, ...modern] = circuits, [spa] = modern;
  // ONLY=vegas,monaco drives on these circuits. without it every grand prix gets its turn.
  const chosen = modern.filter((t) => (process.env.ONLY ?? t.key).split(",").includes(t.key));
  await page.goto(new URL("?track=unknown", base).href);
  await started(page);
  await select(original);
  await page.keyboard.press("ArrowLeft");
  await select(modern.at(-1));
  await page.keyboard.press("ArrowRight");
  await select(original);
  await page.keyboard.press("ArrowRight");
  await select(spa);
  await page.reload();
  await started(page);
  await select(spa);
  for (const t of chosen) {
    checkWarnings(t);
    await settled();
    await click("tracks");
    asked.clear();
    await click("venue-" + t.key);
    await select(t);
    await checkNeeds(t);
    if (sites[t.key]) await checkStand(t);
    for (const formula of [true, false]) await checkLightsOut(t, formula);
  }
  if (process.env.FULL === "1" || process.env.FULL === "cockpit")
    for (const t of chosen) for (const formula of [true, false]) await finish(t, formula);
  await click("tracks");
  await click("venue-aurelia");
  await select(original);
  await click("launch");
  await wait("grid");
  assert.equal((await read()).circuit, "aurelia");
  assert.deepEqual(errors, []);
  console.log("circuit switching and deep links passed");
} catch (error) {
  console.error(errors);
  await shot("circuits-failure");
  throw error;
} finally {
  await browser.close();
}
