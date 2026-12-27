// replay the turn that used to break rear grip, then take the same bend
// with an earlier turn-in. only web input events and gamepad samples drive.
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { connectGamepad } from "./gamepad.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";
import { patient } from "./patient.mjs";
import { started } from "./started.mjs";

// the distances below refer to the first right-hander at costa aurelia.
const url = new URL(process.argv[2] ?? "http://127.0.0.1:8794/");
url.searchParams.set("track", "aurelia");
const browser = await chromium.launch({ channel: "chromium", headless: true });

async function trial(car, input, late) {
  const touch = input === "touch";
  const pad = input === "gamepad";
  const label = [car, input, late ? "late" : "exit"].join("-");
  const page = await browser.newPage({
    hasTouch: touch,
    viewport: touch ? { width: 844, height: 390 } : { width: 1152, height: 720 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    const gamepad = pad && (await connectGamepad(page));
    if (touch) await page.addInitScript(() => localStorage.setItem("exact-racing:steering", "buttons"));
    const go = await patient(page);
    await page.goto(url.href);
    await started(page);
    const select = (id) => page.locator('#garage [data-action="' + id + '"]').click();
    await select(car);
    await select("trial");
    await select("launch");
    await page.waitForSelector("#hud");
    await page.bringToFront();
    if (late) {
      await page.keyboard.press("g");
      await page.keyboard.press("g");
    }
    // the race stands from the moment that somebody waits for until the next call, so the input in between comes in time.
    const wait = async (value, distance = false) => {
      const frame = await page.waitForFunction(
        ([value, distance]) => {
          window.hold(Infinity);
          const s = JSON.parse(document.querySelector("[data-testid=race-state]").textContent);
          if ((distance ? s.cars[0].s : s.time) < value) return false;
          window.hold();
          return s;
        },
        [value, distance],
        { timeout: 18000 },
      );
      const s = await frame.jsonValue();
      assert.equal(s.circuit, "aurelia");
      assert.ok(s.trial && !s.auto && !s.assisted && s.phase === "racing");
      return s.time;
    };
    const session = touch && (await page.context().newCDPSession(page));
    const fingers =
      touch &&
      Object.fromEntries(
        await Promise.all(
          ["gas", "brake", "right"].map(async (key) => {
            const { x, y, width, height } = await page.locator('[data-key="' + key + '"]').boundingBox();
            return [key, { x: x + width / 2, y: y + height / 2, id: key === "right" ? 2 : 1 }];
          }),
        ),
      );
    const point = (type, ...keys) =>
      session.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: keys.map((key) => fingers[key]),
      });
    if (pad) await gamepad(0, 1);
    else if (touch) await point("touchStart", "gas");
    else await page.keyboard.down("w");

    const formula = car === "formula";
    const onTime = pad ? (formula ? 164 : 157) : formula ? 179 : 166;
    const start = await wait(late ? (pad ? 184 : 190) : onTime, true);
    const recording = page.evaluate(
      (end) =>
        new Promise((resolve, reject) => {
          const rows = [];
          const timeout = setTimeout(() => reject(Error("turn did not finish")), 12000);
          function sample() {
            const s = JSON.parse(document.querySelector("[data-testid=race-state]").textContent);
            if (s.assisted || s.auto || s.paused) return reject(Error("manual input interrupted"));
            if (s.time !== rows.at(-1)?.time) rows.push({ time: s.time, ...s.cars[0] });
            if (s.time < end) return requestAnimationFrame(sample);
            clearTimeout(timeout);
            resolve(rows);
          }
          sample();
        }),
      start + 2.2,
    );
    if (pad) {
      await gamepad(0.35, -0.85);
      await wait(start + 0.28);
      await gamepad(0.62, -0.55);
      await wait(start + 0.62);
      await gamepad(0.85, 0.38);
      await wait(start + 1.14);
      await gamepad(0.55, 0.87);
      await wait(start + 1.8);
      await gamepad(0, 0, false);
    } else {
      if (touch) {
        await point("touchMove", "brake");
        await point("touchStart", "brake", "right");
      } else {
        await page.keyboard.down("d");
        await page.keyboard.down("s");
      }
      await wait(start + (late ? 0.66 : 0.83));
      if (touch) await point("touchMove", "gas", "right");
      else await page.keyboard.up("s");
      await wait(start + (late ? 1.4 : 1.65));
      if (touch) {
        await point("touchEnd");
        await point("touchStart", "gas");
      } else await page.keyboard.up("d");
    }
    await go();
    const rows = await recording;
    const beforeImpact = rows.filter((c) => c.hits === 0);
    const last = rows.at(-1);
    const peak = Math.max(
      ...beforeImpact.map((c) => (Math.abs(Math.atan2(c.lateral, c.speed)) * 180) / Math.PI),
    );
    const outside = Math.max(...rows.map((c) => Math.abs(c.offset)));
    if (process.env.SHOTS) {
      await Bun.write(join(process.env.SHOTS, label + ".json"), JSON.stringify(rows));
      await page.screenshot({ path: join(process.env.SHOTS, label + ".jpg"), quality: 94 });
    }
    console.log(
      label,
      "km/h",
      Math.round(rows[0].speed * 3.6),
      "peak pre-contact sideslip",
      peak.toFixed(2),
      "max offset",
      outside.toFixed(2),
      "m, contacts",
      last.hits,
    );
    assert.ok(beforeImpact.at(-1).time > start + 0.9, label + " insufficient approach");
    assert.ok(
      beforeImpact.some((c) => c.steer > 0.25 && c.brake > 0.4),
      label + " turn under braking",
    );
    assert.ok(
      beforeImpact.some((c) => c.steer > 0.6 && c.throttle > 0.2),
      label + " power on exit",
    );
    assert.ok(peak < 10, label + " lost rear grip");
    assert.equal(last.steer, 0, label + " steering did not release");
    if (pad) {
      const partial = beforeImpact.filter((c) => c.steer > 0.1 && c.steer < 0.9);
      assert.ok(
        partial.some((c) => c.brake > 0.7 && c.brake < 0.95),
        "missing heavy braking",
      );
      assert.ok(
        partial.some((c) => c.brake > 0.35 && c.brake < 0.6),
        "missing brake release",
      );
      assert.ok(
        partial.some((c) => c.throttle > 0.15 && c.throttle < 0.5),
        "missing partial throttle",
      );
      assert.equal(last.throttle + last.brake, 0, "stale input after disconnect");
    }
    if (!late) {
      assert.equal(last.hits, 0, label + " contact");
      assert.ok(last.s > 235 && outside < 7.5, label + " left the road");
      assert.ok(Math.abs(last.yaw) < 0.15 && Math.abs(last.lateral) < 1.8, label + " failed to settle");
      assert.ok(Math.abs(last.h - rows[0].h) > 0.3, label + " insufficient turn");
      assert.ok(await page.isVisible("#target"));
    } else {
      // late braking is allowed to run wide. a spin before contact is a failure.
      assert.ok(!(await page.isVisible("#target")));
    }
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}

try {
  for (const car of ["formula", "gt"]) {
    for (const input of ["keyboard", "gamepad", "touch"]) {
      await trial(car, input, false);
      if (input !== "touch") await trial(car, input, true);
    }
  }
} finally {
  await browser.close();
}
