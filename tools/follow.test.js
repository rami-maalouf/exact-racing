import { beforeEach, expect, test } from "bun:test";
import * as T from "../deck/three.js";
import { vehicle } from "../deck/models.js";
import { roadContact, slope } from "../deck/ground.js";
import { ride } from "../deck/ride.js";
import { surveyed } from "../deck/track.js";

let calm = false;
globalThis.window ??= {};
window.matchMedia = () => ({ get matches() { return calm; } });
const { follower } = await import("../deck/follow.js");
const { neck } = await import("../deck/neck.js");
beforeEach(() => (calm = false));
const spa = await surveyed("spa"), axles = { front: 1.24, rear: 1.217, halfTrack: 0.79 };

// a car on rails with one camera on it. each is called with the place of the camera in
// the frame of the car: metres to the right, up and ahead, then its lean to the left.
function drive({ view, behind = false, from, seconds, speed = 60, offset = 0, hz = 60, track = spa, model = "gt3", change, each }) {
  const camera = new T.PerspectiveCamera(60, 16 / 9, 0.1, 3000), eye = follower(camera);
  const springs = ride(vehicle(model), axles), root = new T.Object3D(), body = new T.Object3D();
  root.add(body);
  const c = { s: from, offset, speed, lateral: 0, yaw: 0, ax: 0, ay: 0, impact: 0, ride: springs };
  const state = { cars: [c], model, formula: model === "formula" }, options = { camera: view, behind, pan: 0, tilt: 0 };
  for (let i = 0; i <= Math.round(seconds * hz); i++) {
    const time = i / hz;
    const road = roadContact(track, c.s, c.offset);
    c.h = road.h;
    change?.(c, time);
    springs.step(c, track, 1 / hz, road);
    const [pitch, bank] = slope(road, c.h);
    root.position.set(road.x, road.y, road.z);
    root.rotation.set(-Math.atan(pitch), Math.PI - c.h, -Math.atan(bank), "YXZ");
    body.position.y = springs.body.up;
    body.rotation.set(-springs.body.nose, 0, -springs.body.right);
    root.updateMatrixWorld(true);
    eye.follow({ root, rig: { body } }, state, options, 1 / hz, time * 1000, track, { width: 1280, height: 720 });
    const at = root.worldToLocal(camera.position.clone());
    const turn = new T.Euler().setFromQuaternion(root.quaternion.clone().invert().multiply(camera.quaternion), "YXZ");
    each(time, [-at.x, at.y, at.z, turn.z], body, camera);
    c.s += speed / hz / (1 - offset * road.bend);
  }
}

test("short dips on the vegas straight keep both the rear wing and the horizon steady", async () => {
  const track = await surveyed("vegas");
  for (const hz of [30, 60, 144]) {
    const wing = [], horizon = [];
    drive({
      view: "chase", track, model: "formula", from: 8, speed: 64, seconds: 3, hz,
      each(time, place, body, camera) {
        if (time < 1) return;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        wing.push(body.parent.localToWorld(new T.Vector3(0, 0.9, -2)).project(camera).y);
        horizon.push(camera.getWorldDirection(new T.Vector3()).y);
      },
    });
    const range = (samples) => Math.max(...samples) - Math.min(...samples);
    expect(range(wing) * 540).toBeLessThan(12);
    expect(range(horizon)).toBeLessThan(0.015);
  }
});

test("the chase camera still follows the long climb to turn one in austin", async () => {
  const track = await surveyed("austin");
  let initial;
  drive({
    view: "chase", track, from: 415, speed: 50, seconds: 3,
    each(time, place, body, camera) {
      const grade = track.at(415 + 50 * time).grade;
      const forward = camera.getWorldDirection(new T.Vector3());
      // the angle below the road should stay nearly constant as the slope doubles.
      const pitch = Math.asin(forward.y) - Math.asin(grade);
      initial ??= pitch;
      expect(Math.abs(pitch - initial)).toBeLessThan(0.01);
    },
  });
});

test("with reduced motion the camera does not move against the road, whatever the car does", () => {
  calm = true;
  for (const view of ["chase", "nose"]) {
    const seen = [];
    // hard braking and a wall on an even climb. the camera may only follow the slope of the road.
    drive({
      view, from: 1700, seconds: 1.5, speed: 40,
      change(c, time) {
        c.ax = time > 0.5 ? -12 : 0;
        c.impact = time > 1 ? 6 : 0;
        c.lateral = time > 1 ? -2 : 0;
      },
      each: (time, place) => seen.push(place),
    });
    for (const place of seen) for (const k of [0, 1, 2]) expect(Math.abs(place[k] - seen[0][k])).toBeLessThan(0.04);
  }
});

test("braking brings the camera behind the car nearer and lower, and a wall moves it to the side of that wall first", () => {
  const paths = [-1, 1].map((side) => {
    const path = [];
    drive({
      view: "chase", from: 1700, seconds: 1.6,
      change(c, time) {
        c.ax = time > 0.3 && time < 1.1 ? -14 : 0;
        if (time > 1.2 && !c.impact) Object.assign(c, { impact: 6, lateral: -2.5 * side, yaw: 1.2 * side });
      },
      each: (time, place) => path.push([time, ...place]),
    });
    const at = (time) => path.find(([t]) => t >= time);
    expect(at(1)[3]).toBeGreaterThan(at(0.2)[3] + 0.3);
    expect(at(1)[2]).toBeLessThan(at(0.2)[2] - 0.05);
    // the car jumps away from the wall and the camera stays behind.
    expect((at(1.3)[1] - at(1.19)[1]) * side).toBeGreaterThan(0.01);
    return path;
  });
  // the two sides mirror each other, apart from the small bank of the road.
  const [left, right] = paths, hit = left.findIndex(([time]) => time > 1.19);
  for (let i = hit; left[i][0] < 1.45; i++) {
    expect(Math.abs(left[i][1] - left[hit][1] + right[i][1] - right[hit][1])).toBeLessThan(0.02);
  }
});

test("the nose camera is bolted to the body, which dives and leans under it", () => {
  let first, most = 0;
  drive({
    view: "nose", from: 1700, seconds: 1.6,
    change: (c, time) => Object.assign(c, { ax: time > 0.3 ? -14 : 0, ay: time > 0.8 ? 12 : 0 }),
    each(time, [right, up, ahead, lean], body) {
      // back into the frame of the body.
      const place = body.worldToLocal(body.parent.localToWorld(new T.Vector3(-right, up, ahead)));
      first ??= place;
      expect(place.distanceTo(first)).toBeLessThan(1e-6);
      expect(lean + body.rotation.z).toBeCloseTo(0, 2);
      most = Math.max(most, Math.abs(body.rotation.x) + Math.abs(body.rotation.z));
    },
  });
  expect(most).toBeGreaterThan(0.03);
});

test("looking back from the nose or seat keeps nearby traffic in frame through braking", () => {
  for (const view of ["nose", "cockpit"]) {
    for (const model of ["formula", "g63"]) {
      let lens;
      drive({
        view, model, behind: true, from: 1700, seconds: 0.8,
        change: (c, time) => Object.assign(c, { speed: 65 - 15 * time, ax: -15, ay: 8 }),
        each(time, place, body, camera) {
          lens ??= camera.fov;
          expect(camera.fov).toBe(lens);
          camera.updateProjectionMatrix();
          camera.updateMatrixWorld();
          // the outer edges of both adjacent lanes and the road straight back.
          for (const point of [[-5, 0, -5], [5, 2, -5], [0, 0, -14]]) {
            const p = body.parent.localToWorld(new T.Vector3(...point)).project(camera);
            expect(Math.abs(p.x)).toBeLessThan(0.95);
            expect(Math.abs(p.y)).toBeLessThan(0.65);
            expect(Math.abs(p.z)).toBeLessThan(1);
          }
        },
      });
    }
  }
});

test("reverse chase shows a following car over the roof and keeps the front bumper in frame", () => {
  drive({
    view: "chase", model: "g63", behind: true, from: 1700, speed: 0, seconds: 0,
    each(time, place, body, camera) {
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      const screenY = (y, z) => body.parent.localToWorld(new T.Vector3(0, y, z)).project(camera).y;
      expect(screenY(1.97, -6) - screenY(1.97, 0)).toBeGreaterThan(0.15);
      expect(screenY(0.2, 2.35)).toBeGreaterThan(-0.95);
    },
  });
});

test("a camera moves the same at 30 and at 144 pictures per second", () => {
  for (const view of ["chase", "nose"]) {
    const paths = [30, 60, 144].map((hz) => {
      const path = [];
      drive({ view, from: 1010, seconds: 3, speed: 66, hz, each: (time, place) => path.push([time, ...place]) });
      return [0.5, 1, 1.5, 2, 2.5].map((time) => path.find(([t]) => t >= time - 1e-6));
    });
    for (const path of paths.slice(1)) {
      for (const [i, place] of path.entries()) for (const k of [1, 2, 3]) expect(Math.abs(place[k] - paths[0][i][k])).toBeLessThan(0.06);
    }
  }
});

test("the view from the seat opens with speed, and a wall does not close it in one picture", () => {
  const head = neck(), springs = ride(vehicle("gt3"), axles);
  const after = (speed, seconds) => {
    for (let i = 0; i < seconds * 60; i++) {
      const c = { s: 1900, offset: 0, speed, lateral: 0, yaw: 0, ax: 0, ay: 0, impact: 0, h: spa.at(1900).h, ride: springs };
      springs.step(c, spa, 1 / 60, roadContact(spa, c.s, c.offset));
      head.step(c, spa, spa.at(c.s), 1 / 60, 1);
    }
    return head.wide;
  };
  expect(after(5, 1 / 60)).toBe(0);
  expect(after(73, 3)).toBeCloseTo(3.5, 2);
  expect(after(10, 1 / 60)).toBeGreaterThan(3.2);
  // a new view starts with the speed that the car has.
  head.reset();
  expect(after(73, 1 / 60)).toBeCloseTo(3.5, 4);
});
