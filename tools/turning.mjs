// compare the same brake-and-steer manoeuvre at different entry speeds.
// only the browser controls drive. the timing comes from the game clock.
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { connectGamepad } from "./gamepad.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";
import { patient } from "./patient.mjs";
import { started } from "./started.mjs";

const browser = await chromium.launch({ channel: "chromium", headless: true });
const url = process.argv[2] ?? "http://127.0.0.1:8794/";

async function test(car) {
  const page = await browser.newPage({ viewport: { width: 1120, height: 700 } });
  const pad = await connectGamepad(page);
  // each picture shows one tick, so every machine measures the same.
  const go = await patient(page, 1000 / 60);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (line) => line.type() === "error" && errors.push(line.text()));
  // the race stands from the moment that somebody waits for until the next call, so the input in between comes in time.
  const seen = () => page.evaluate(() => document.querySelector("[data-testid=race-state]").textContent.slice(0, 700));
  const wait = (phase, speed = 0, slowing = false, time = 0, locked = false) =>
    page.waitForFunction(
      ([phase, speed, slowing, time, locked]) => {
        window.hold(Infinity);
        const s = JSON.parse(document.querySelector("[data-testid=race-state]").textContent);
        const kmh = s.cars[0].speed * 3.6;
        if (s.phase !== phase || s.time < time || (slowing ? kmh > speed : kmh < speed)) return false;
        if (locked && s.cars[0].steer !== 1) return false;
        window.hold();
        return { time: s.time };
      },
      [phase, speed, slowing, time, locked],
      { timeout: 60000 },
    ).catch(async (error) => {
      throw Error(`${car} waits for ${phase} and ${speed} km/h, but the race is at ${await seen()}, errors ${errors.join(" | ") || "none"}`, { cause: error });
    });

  async function drive(kmh, mode, stick) {
    if (stick) await pad(0, 1);
    else await page.keyboard.down("w");
    if (mode === "corner") {
      // enter under power on keys and coasting on a partly deflected stick.
      // let the wheel settle before isolating the effect of the brake.
      const start = await wait("racing", kmh);
      if (stick) {
        await pad(-0.72, 0);
        await wait("racing", 0, false, (await start.jsonValue()).time + 0.39);
      } else {
        await page.keyboard.down("d");
        await wait("racing", 0, false, 0, true);
      }
      if (stick) await pad(-0.72, -1);
      else await page.keyboard.down("s");
      return;
    }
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

  async function record(kmh, mode, stick, label) {
    await wait("grid");
    const recording = page.evaluate(
      ({ mode, kmh }) =>
        new Promise((resolve, reject) => {
          const rows = [];
          const timeout = setTimeout(() => reject(Error("manoeuvre timed out")), 90000);
          let entry;
          function sample() {
            const s = JSON.parse(document.querySelector("[data-testid=race-state]").textContent);
            if (!s.trial || s.auto || s.assisted) return reject(Error("manual trial interrupted"));
            const previous = rows.at(-1);
            if (s.phase === "racing" && s.time !== previous?.time) {
              const c = s.cars[0];
              let started = c.steer !== 0;
              if (mode === "corner") started = c.brake > 0;
              if (mode === "pickup") started = previous?.brake === 1 && c.throttle === 1;
              if (started) entry ??= previous;
              rows.push({ time: s.time, ...c });
            }
            // stop at the measured tick. the barrier is two ticks beyond the braking sample.
            const duration = mode === "corner" ? 0.5 : kmh === 45 && mode !== "pickup" ? 0.8 : 0.6;
            if (!entry || s.time < entry.time + duration - 0.001) return requestAnimationFrame(sample);
            clearTimeout(timeout);
            resolve({ rows, entry });
          }
          sample();
        }),
      { mode, kmh },
    );
    const [result] = await Promise.all([recording, drive(kmh, mode, stick).then(go)]);
    if (process.env.SHOTS) {
      await Bun.write(join(process.env.SHOTS, label + ".json"), JSON.stringify(result.rows));
      await page.screenshot({ path: join(process.env.SHOTS, label + ".jpg"), quality: 90 });
    }
    if (stick) await pad(0, 0);
    else {
      await page.keyboard.up("w");
      await page.keyboard.up("d");
      await page.keyboard.up("s");
    }
    // the new race stands on the grid until somebody waits for it.
    await page.evaluate(() => window.hold());
    await page.keyboard.press("Shift+R");
    return result;
  }

  async function measure(kmh, mode = "brake", stick = false) {
    const label = [car, mode + (stick ? "-stick" : ""), kmh].join("-");
    const { rows, entry } = await record(kmh, mode, stick, label);
    assert.ok(
      rows.every((c, i) => !i || c.time - rows[i - 1].time < 0.02),
      label + " missed a tick",
    );
    const after = (seconds) => rows.find((c) => c.time >= entry.time + seconds - 0.001);
    const end = after(mode === "corner" ? 0.5 : 0.6);
    // how far the car has turned, in degrees.
    const turned = ({ h }) => (Math.atan2(Math.sin(h - entry.h), Math.cos(h - entry.h)) * (stick ? -180 : 180)) / Math.PI;
    // only the launch contains a first-to-second upshift. after braking
    // the car can already be in second with a negative filtered acceleration.
    const launch = rows.slice(
      0,
      rows.findIndex((c) => c.brake > 0),
    );
    const pull = launch.filter((c) => c.gear === 2 && c.throttle === 1);
    const minimum = Math.min(...pull.map((c) => c.ax));
    assert.ok(pull.length > 5 && minimum > (car === "gt" ? 4 : 9), label + " harsh upshift");
    assert.ok(
      rows.every((c) => !c.hits && !c.impact && !c.gravel),
      label + " contact or gravel",
    );
    assert.ok(end.time - entry.time < 0.66, label + " missed sample");
    if (mode === "corner") {
      const early = rows.filter((c) => c.time > entry.time && c.time <= entry.time + 0.301);
      const retained = Math.min(...early.map((c) => c.yaw / entry.yaw));
      console.log(label, "minimum turn rate as fraction of entry", retained.toFixed(3));
      assert.ok(entry.brake === 0 && entry.yaw * (stick ? -1 : 1) > 0.25, label + " missed turn");
      assert.ok(
        early.length >= 10 && early.every((c) => c.brake === 1 && c.steer === entry.steer && !c.kerb),
      );
      assert.ok(retained > 0.65, label + " straightened under braking");
      // the front tyres keep turning the car, so less grip is left to slow it
      // than on a straight.
      assert.ok(end.steer === entry.steer && end.brake === 1 && (entry.speed - end.speed) * 3.6 > 12);
      return;
    }
    assert.ok(Math.abs(entry.speed * 3.6 - kmh) < 5 && entry.brake === 1, label + " missed entry");
    if (mode === "pickup") {
      const early = after(0.05);
      const later = after(0.25);
      const initial = (early.speed - entry.speed) / (early.time - entry.time);
      const settled = (later.speed - early.speed) / (later.time - early.time);
      console.log(label, "initial and settled m/s²", initial.toFixed(2), settled.toFixed(2));
      assert.equal(entry.gear, kmh === 45 ? 1 : 2);
      assert.ok(end.throttle === 1 && end.brake === 0 && end.steer === 0);
      // the line pressure takes a few hundredths to fall, so the car still slows
      // at first. the drive must then build without a jolt.
      assert.ok(initial > -8 && initial < 0.7 * settled, label + " abrupt power delivery");
      assert.ok(after(0.15).speed > after(0.1).speed, label + " brakes held on after release");
      return;
    }
    const tap = Math.abs(after(0.1).steer);
    assert.ok(tap > 0.05 && tap < 0.12, label + " abrupt or delayed steering");
    const angle = turned(end);
    console.log(label, "entry km/h", (entry.speed * 3.6).toFixed(1), "degrees", angle.toFixed(1));
    assert.ok(stick ? end.steer < -0.65 && end.steer > -0.8 : end.steer === 1);
    if (mode === "release") assert.equal(end.brake, 0);
    else assert.ok(end.brake === 1 && (entry.speed - end.speed) * 3.6 > 19);
    // keep the turn-in checks at 600 ms. at hairpin speed the extra
    // steering travel costs two more tenths before the tyres settle.
    if (kmh !== 45) return { angle };
    const arc = turned(after(0.8));
    console.log(label, "degrees after 0.8 s", arc.toFixed(1));
    return { angle, arc };
  }

  try {
    // a road car needs more than 200 m to reach 168 km/h. leave room for
    // the entire braking test before the first turn on the grid straight.
    const straight = new URL(url);
    straight.searchParams.set("track", "spielberg");
    await page.goto(straight.href);
    await started(page);
    for (const action of [car, "trial", "launch"]) {
      await page.locator('#garage [data-action="' + action + '"]').click();
    }
    await page.waitForSelector("#hud");
    await measure(45, "pickup");
    await measure(70, "pickup");
    const { angle: slow, arc: braking } = await measure(45);
    const { angle: medium } = await measure(70);
    const { angle: fast } = await measure(145);
    const { angle: partial } = await measure(70, "brake", true);
    const { arc: released } = await measure(45, "release");
    await measure(125, "corner");
    await measure(110, "corner", true);
    // formula almost stops under full braking at the hairpin. compare both
    // the initial arc and the extra rotation once the wheel reaches lock.
    const minimum = car === "formula" ? 16 : 26;
    assert.ok(braking > minimum && slow > fast && medium > fast * 1.25, car + " weak turn while slowing");
    assert.ok(partial > medium * 0.65 && partial < medium + 1, car + " inconsistent stick response");
    assert.ok(released > braking + 1, car + " brake release did not free front grip");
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
