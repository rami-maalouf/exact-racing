import * as T from "./three.js";
import { driverSeat } from "./cockpit.js";
import { chaseArm, chaseLens } from "./chase.js";
import { slope } from "./ground.js";
import { vehicleId } from "./models.js";

const clamp = T.MathUtils.clamp;

// the chase, nose, cockpit and rear views of the player's car. the driver's
// seat draws its own interior, so follow returns it while someone sits there.
export function follower(camera) {
  const chase = chaseArm();
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  let cockpit;
  function follow(player, state, options, dt, now, track, { width, height }) {
    const c = state.cars[0];
    const formula = state.formula;
    const speed = Math.hypot(c.speed, c.lateral);
    const shake = Math.min(1, c.impact / 14);
    const bump = Math.sin(c.s * 2.65) * c.kerb * Math.min(1, speed / 17);
    const bounce = reduce.matches ? 0 : shake * 0.083 * Math.sin(state.time * 85) + bump * 0.012;
    if (options.camera === "cockpit" && !options.behind) {
      chase.reset();
      cockpit.sit(camera, player, state, options, now, bounce, shake);
      return cockpit;
    }
    const { x, y, z } = player.root.position;
    const onBoard = options.camera !== "chase",
      lookBack = options.behind;
    const lens = chaseLens(vehicleId(state), speed, camera.aspect, reduce.matches);
    const pan = chase.follow(c.h, state.paused ? 0 : dt, camera.aspect, reduce.matches);
    const h = lookBack ? c.h + Math.PI : (onBoard ? c.h : pan) + (options.pan || 0) * 1.65;
    const head = onBoard ? (formula ? 0.88 : state.model === "g63" ? 1.61 : state.model === "m3" ? 1.19 : 1.1) : lens.eye;
    camera.userData.head = head;
    const road = track.at(c.s);
    const [pitch, bank] = slope(road, h);
    // the transport controls sit over the bottom of the replay.
    if (!onBoard && state.replay) {
      const lift = Math.min(height * 0.18, height < 560 ? 69 : 105);
      camera.setViewOffset(width, height, 0, lift, width, height);
    }
    const dist = onBoard ? -(formula ? 0.6 : 1.05) : lens.reach;
    let px = x - Math.sin(h) * dist,
      pz = z + Math.cos(h) * dist;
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
    camera.position.set(px, y - pitch * dist + head + bounce + clamp(c.ax * 0.003, -0.085, 0.05), pz);
    const ahead = onBoard ? 24 : 12;
    camera.fov = onBoard ? 69 + Math.min(14, speed * 0.18) + Math.max(0, 1.1 - camera.aspect) * 24 : lens.fov;
    camera.lookAt(
      x + Math.sin(h) * ahead,
      y +
        pitch * ahead +
        (onBoard ? 0.55 : head + Math.tan(lens.pitch) * (dist + ahead)) +
        clamp(c.ax * 0.008, -0.2, 0.085) -
        (lookBack ? 0 : options.tilt || 0) * 0.29 * ahead,
      z - Math.cos(h) * ahead,
    );
    camera.rotateZ(
      (onBoard ? bank * 0.82 + clamp(c.ay * 0.0012, -0.04, 0.04) : 0) +
        (reduce.matches ? 0 : shake * 0.016 * Math.sin(state.time * 49)),
    );
  }
  // the first call builds the seat for this class of car, before anybody looks from it.
  function seat(formula) {
    cockpit ??= driverSeat();
    return cockpit.prepare(formula);
  }
  return { follow, seat, reset: chase.reset };
}
