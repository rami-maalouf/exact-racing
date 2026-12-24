import * as T from "./three.js";
import { driverSeat } from "./cockpit.js";
import { chaseArm, chaseLens } from "./chase.js";
import { slope } from "./ground.js";
import { vehicleId } from "./models.js";
import { neck } from "./neck.js";
import { soft, sway } from "./sway.js";

const clamp = T.MathUtils.clamp;

// the chase, nose, cockpit and rear views of the player's car. the driver's
// seat draws its own interior, so follow returns it while someone sits there.
export function follower(camera, renderer) {
  const chase = chaseArm(), head = neck();
  // behind the car the camera is a weight on a soft boom. it runs on towards the car under
  // braking, falls back when the car leaps away, sinks into a compression and floats over a crest.
  const boom = sway(0.8, 0.75), crane = sway(0.95, 0.62), swing = sway(1.3, 0.4), tilt = sway(2.4, 0.3);
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  let cockpit;

  function reset() {
    chase.reset();
    head.reset();
    for (const part of [boom, crane, swing, tilt]) part.reset();
  }

  function pull(c, road, speed, dt) {
    const { knock, shake } = c.ride;
    const lift = road.sag * speed * speed;
    if (knock.force) {
      boom.rate -= soft(knock.forward * 0.2, 1.6);
      swing.rate -= soft(knock.right * 0.2, 1.2);
      tilt.rate -= Math.sign(knock.y) * Math.min(0.28, knock.force * 0.03);
    }
    boom.step(soft(-0.042 * c.ax, 0.62), dt);
    crane.step(soft((lift < 0 ? -0.045 : -0.03) * lift + 0.011 * Math.min(0, c.ax), 0.34), dt);
    swing.step(0, dt);
    tilt.step(-0.05 * shake.right, dt);
  }

  function follow(player, state, options, dt, now, track, { width, height }) {
    const c = state.cars[0];
    const formula = state.formula;
    // with reduced motion only the car moves. a car that has left the race has no springs.
    const calm = reduce.matches, still = calm || !c.ride;
    const speed = Math.hypot(c.speed, c.lateral);
    const road = track.at(c.s);
    const time = state.paused ? 0 : dt;
    if (still) head.reset();
    else if (time > 0) {
      head.step(c, track, road, time, formula ? 0.45 : 1);
      pull(c, road, speed, time);
    }
    if (options.camera === "cockpit" && !options.behind) {
      chase.reset();
      cockpit.sit(camera, player, state, options, now, head, still);
      return cockpit;
    }
    const { x, y, z } = player.root.position;
    const onBoard = options.camera !== "chase",
      lookBack = options.behind;
    const lens = chaseLens(vehicleId(state), speed, camera.aspect, calm);
    const pan = chase.follow(c.h, time, camera.aspect, calm);
    const h = lookBack ? c.h + Math.PI : (onBoard ? c.h : pan) + (options.pan || 0) * 1.65;
    const eye = onBoard ? (formula ? 0.88 : state.model === "g63" ? 1.61 : state.model === "m3" ? 1.19 : 1.1) : lens.eye;
    camera.userData.head = eye;
    const [pitch, bank] = slope(road, h);
    // the transport controls sit over the bottom of the replay.
    if (!onBoard && state.replay) {
      const lift = Math.min(height * 0.18, height < 560 ? 69 : 105);
      camera.setViewOffset(width, height, 0, lift, width, height);
    }
    // what the weight of the camera adds: metres to the right and up, then radians
    // that lean to the left, look right and look up.
    let dist = onBoard ? -(formula ? 0.6 : 1.05) : lens.reach;
    let aside = 0, up = 0, lean = 0, gaze = 0, nod = 0;
    if (!still) {
      const { body } = c.ride, way = lookBack ? -1 : 1;
      if (!onBoard) {
        aside = way * swing.at;
        up = crane.at;
        dist -= way * boom.at;
        lean = way * tilt.at;
        // the arm that carries the camera bends while it speeds up.
        nod = -way * soft(0.03 * boom.rate, 0.03);
      } else {
        up = body.up - way * dist * body.nose;
        lean = way * body.right;
        nod = way * body.nose;
      }
      if (onBoard && !lookBack) {
        aside = head.right;
        up += head.up;
        dist -= head.ahead;
        lean += head.lean;
        gaze = head.yaw;
        nod += head.pitch;
      }
    }
    const cs = Math.cos(h), sn = Math.sin(h);
    let px = x - sn * dist + cs * aside,
      pz = z + cs * dist + sn * aside;
    // keep the chase boom on the driver's side of the catch fence in spins.
    if (!onBoard) {
      const side = Math.cos(road.h),
        sine = Math.sin(road.h);
      const extent = c.offset + (px - x) * side + (pz - z) * sine;
      const behind = track.at(c.s - dist * Math.cos(h - road.h));
      const correction = clamp(extent, -behind.left.wall + 0.65, behind.right.wall - 0.65) - extent;
      px += side * correction;
      pz += sine * correction;
    }
    camera.position.set(px, y - pitch * dist + eye + up, pz);
    const ahead = onBoard ? 24 : 12;
    camera.fov = onBoard ? 69 + Math.min(14, speed * 0.18) + Math.max(0, 1.1 - camera.aspect) * 24 : lens.fov;
    camera.lookAt(
      x + Math.sin(h + gaze) * ahead,
      y +
        (pitch + nod) * ahead +
        (onBoard ? 0.55 : eye + 0.35 * up + Math.tan(lens.pitch) * (dist + ahead)) -
        (lookBack ? 0 : options.tilt || 0) * 0.29 * ahead,
      z - Math.cos(h + gaze) * ahead,
    );
    camera.rotateZ((onBoard ? bank * 0.82 : 0) + lean);
  }
  // the first call builds the seat for this class of car, before anybody looks from it.
  function seat(formula) {
    cockpit ??= driverSeat(renderer);
    return cockpit.prepare(formula);
  }
  return { follow, seat, reset };
}
