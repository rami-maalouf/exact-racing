// compare the same brake-and-steer manoeuvre at different entry speeds.
// only the browser controls drive. the timing comes from the game clock.
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { connectGamepad } from "./gamepad.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";

const browser = await chromium.launch({ channel: "chromium", headless: true });
const url = process.argv[2] ?? "http://127.0.0.1:8794/";

async function test(car) {
  const page = await browser.newPage({ viewport: { width: 1120, height: 700 } });
  const pad = await connectGamepad(page);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const wait = (phase, speed = 0, slowing = false) =>
    page.waitForFunction(
      ([phase, speed, slowing]) => {
        const s = JSON.parse(document.querySelector("[data-testid=race-state]").textContent);
        const kmh = s.cars[0].speed * 3.6;
        return s.phase === phase && (slowing ? kmh <= speed : kmh >= speed);
      },
      [phase, speed, slowing],
      { timeout: 25000 },
    );

  async function drive(kmh, mode) {
    const stick = mode === "stick";
    if (stick) await pad(0, 1);
    else await page.keyboard.down("w");
    await wait("racing", Math.max(105, kmh + 23));
    if (stick) await pad(0, -1);
    else {
      await page.keyboard.down("s");
      // holding gas under the brake lets the switch happen on one tick.
      if (mode !== "pickup") await page.keyboard.up("w");
    }
    await wait("racing", kmh, true);
    if (stick) await pad(-0.83, -1);
    else if (mode === "pickup") await page.keyboard.up("s");
    else {
      await page.keyboard.down("d");
      if (mode === "release") await page.keyboard.up("s");
    }
  }

  async function measure(kmh, mode = "brake") {
    const stick = mode === "stick";
    const label = [car, mode, kmh].join("-");
    await wait("grid");
    const recording = page.evaluate(
      (pickup) =>
        new Promise((resolve, reject) => {
          const rows = [];
          const timeout = setTimeout(() => reject(Error("manoeuvre timed out")), 35000);
          let entry;
          function sample() {
            const s = JSON.parse(document.querySelector("[data-testid=race-state]").textContent);
            if (!s.trial || s.auto || s.assisted) return reject(Error("manual trial interrupted"));
            const previous = rows.at(-1);
            if (s.phase === "racing" && s.time !== previous?.time) {
              const c = s.cars[0];
              if (pickup ? previous?.brake === 1 && c.throttle === 1 : c.steer !== 0) entry ??= previous;
              rows.push({ time: s.time, ...c });
            }
            if (!entry || s.time < entry.time + 0.62) return requestAnimationFrame(sample);
            clearTimeout(timeout);
            resolve({ rows, entry });
          }
          sample();
        }),
      mode === "pickup",
    );
    const [{ rows, entry }] = await Promise.all([recording, drive(kmh, mode)]);
    if (process.env.SHOTS) {
      await Bun.write(join(process.env.SHOTS, label + ".json"), JSON.stringify(rows));
      await page.screenshot({ path: join(process.env.SHOTS, label + ".jpg"), quality: 90 });
    }
    if (stick) await pad(0, 0);
    else {
      await page.keyboard.up("w");
      await page.keyboard.up("d");
      await page.keyboard.up("s");
    }
    await page.keyboard.press("r");
    const after = (seconds) => rows.find((c) => c.time >= entry.time + seconds - 0.001);
    const end = after(0.6);
    // only the launch contains a first-to-second upshift. after braking
    // the car can already be in second with a negative filtered acceleration.
    const launch = rows.slice(0, rows.findIndex((c) => c.brake > 0));
    const pull = launch.filter((c) => c.gear === 2 && c.throttle === 1);
    const minimum = Math.min(...pull.map((c) => c.ax));
    assert.ok(pull.length > 5 && minimum > (car === "gt" ? 4 : 9), label + " harsh upshift");
    assert.ok(rows.every((c) => !c.hits && !c.impact && !c.gravel), label + " contact or gravel");
    assert.ok(Math.abs(entry.speed * 3.6 - kmh) < 5 && entry.brake === 1, label + " missed entry");
    assert.ok(end.time - entry.time < 0.66, label + " missed sample");
    if (mode === "pickup") {
      const early = after(0.05);
      const later = after(0.25);
      const initial = (early.speed - entry.speed) / (early.time - entry.time);
      const settled = (later.speed - early.speed) / (later.time - early.time);
      console.log(label, "initial and settled m/s²", initial.toFixed(2), settled.toFixed(2));
      assert.equal(entry.gear, kmh === 45 ? 1 : 2);
      assert.ok(end.throttle === 1 && end.brake === 0 && end.steer === 0);
      assert.ok(initial > 0 && initial < 0.7 * settled, label + " abrupt power delivery");
      return;
    }
    const change = end.h - entry.h;
    const angle = (Math.atan2(Math.sin(change), Math.cos(change)) * (stick ? -180 : 180)) / Math.PI;
    console.log(label, "entry km/h", (entry.speed * 3.6).toFixed(1), "degrees", angle.toFixed(1));
    assert.ok(stick ? end.steer < -0.65 && end.steer > -0.8 : end.steer === 1);
    if (mode === "release") assert.equal(end.brake, 0);
    else assert.ok(end.brake === 1 && (entry.speed - end.speed) * 3.6 > 19);
    return angle;
  }

  try {
    await page.goto(url);
    for (const action of [car, "trial", "launch"]) {
      await page.locator('#garage [data-action="' + action + '"]').click();
    }
    await page.waitForSelector("#hud");
    await measure(45, "pickup");
    await measure(70, "pickup");
    const slow = await measure(45);
    const medium = await measure(70);
    const fast = await measure(145);
    const partial = await measure(70, "stick");
    const released = await measure(45, "release");
    assert.ok(slow > 18 && slow > fast * 1.3 && medium > fast * 1.3, car + " weak turn while slowing");
    assert.ok(partial > medium * 0.65 && partial < medium + 1, car + " inconsistent stick response");
    assert.ok(released > slow + 1, car + " brake release did not free front grip");
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}

try {
  const results = await Promise.allSettled(["gt", "formula"].map(test));
  for (const result of results) if (result.status === "rejected") throw result.reason;
} finally {
  await browser.close();
}
