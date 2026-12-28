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
  const boom = sway(0.8, 0.75), crane = sway(0.95, 0.85), swing = sway(1.3, 0.4), tilt = sway(2.4, 0.3);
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
    // limit travel over short dips independently of brake dive.
    crane.step(soft(-0.005 * lift, 0.05) + soft(0.011 * Math.min(0, c.ax), 0.29), dt);
    swing.step(0, dt);
    tilt.step(-0.05 * shake.right, dt);
  }

  // a camera that is bolted to the car, tall metres above the road and reach metres in front of the middle. the
  // bonnet stands still in its picture, and the horizon leans and nods.
  function bolt(body, { behind, pan = 0, tilt = 0 }, tall, reach) {
    camera.userData.head = tall;
    body.updateWorldMatrix(true, false);
    body.localToWorld(camera.position.set(0, tall, reach));
    body.getWorldQuaternion(camera.quaternion);
    // a car looks along +z and a camera along -z.
    camera.rotateY((behind ? 0 : Math.PI) - pan * 1.65);
    camera.rotateX(behind ? -Math.atan(tall / 14) : Math.atan((0.55 - tall) / 24) - tilt * 0.29);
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
    const lookBack = options.behind;
    const shape = player.rig.body.userData.preview;
    if (options.camera !== "chase") {
      chase.reset();
      const tall = formula ? 0.88 : ["g63", "larry-rv", "tow-mater", "fillmore", "sarge"].includes(state.model) ? 1.61 : state.model === "m3" ? 1.19 : 1.1;
      const rise = shape ? shape.height * 0.88 : tall;
      if (lookBack) {
        // look back from the cabin, level with the road even under braking.
        // keep the lens fixed at speed so a closing car stays easy to judge.
        bolt(player.root, options, clamp(rise, 1.1, 2.4), 0);
        camera.fov = clamp(T.MathUtils.radToDeg(2 * Math.atan(1.1 / camera.aspect)), 58, 98);
        return;
      }
      const reach = shape ? shape.length * 0.46 : formula ? 0.6 : 1.05;
      bolt(still ? player.root : player.rig.body, options, rise, reach);
      camera.fov = 69 + Math.min(14, speed * 0.18) + Math.max(0, 1.1 - camera.aspect) * 24;
      return;
    }
    const { x, y, z } = player.root.position;
    // use the actual silhouette so the roof never hides the road.
    const lens = chaseLens(vehicleId(state), speed, camera.aspect, calm, shape);
    if (lookBack) {
      // look over the driver's roof at a car tucked into the slipstream.
      lens.eye += 0.8;
      lens.reach += 0.8;
      lens.pitch -= 0.09;
    }
    const pan = chase.follow(c.h, time, camera.aspect, calm);
    const h = (lookBack ? c.h + Math.PI : pan) + (options.pan || 0) * 1.65;
    camera.userData.head = lens.eye;
    // follow the climb over roughly a second of driving. stay close to the local
    // tangent on sharp crests and leave the bank and the car's own pitch alone.
    const span = Math.min(30, speed * 0.45);
    let grade = road.grade;
    if (!still && span > 1) {
      const average = (track.at(c.s + span).y - track.at(c.s - span).y) / (2 * span);
      grade += clamp(average - grade, -0.025, 0.025);
    }
    const [pitch] = slope({ grade, h: road.h, bank: road.bank }, h);
    // leave room below the car for replay controls or the landscape phone dashboard.
    if (state.replay || options.centerDash) {
      const lift = state.replay ? Math.min(height * 0.18, height < 560 ? 69 : 105) : Math.min(height * 0.15, 54);
      camera.setViewOffset(width, height, 0, lift, width, height);
    }
    // what the weight of the camera adds: metres back, to the right and up, then radians
    // that lean to the left and look up.
    let dist = lens.reach, aside = 0, up = 0, lean = 0, nod = 0;
    if (!still) {
      const way = lookBack ? -1 : 1;
      aside = way * swing.at;
      up = crane.at;
      dist -= way * boom.at;
      lean = way * tilt.at;
      // the arm that carries the camera bends while it speeds up.
      nod = -way * soft(0.03 * boom.rate, 0.03);
    }
    const cs = Math.cos(h), sn = Math.sin(h);
    let px = x - sn * dist + cs * aside,
      pz = z + cs * dist + sn * aside;
    // keep the chase boom on the driver's side of the catch fence in spins.
    const side = Math.cos(road.h),
      sine = Math.sin(road.h);
    const extent = c.offset + (px - x) * side + (pz - z) * sine;
    const behind = track.at(c.s - dist * Math.cos(h - road.h));
    const correction = clamp(extent, -behind.left.wall + 0.65, behind.right.wall - 0.65) - extent;
    px += side * correction;
    pz += sine * correction;
    camera.position.set(px, y - pitch * dist + lens.eye + up, pz);
    camera.fov = lens.fov;
    const ahead = 12;
    camera.lookAt(
      x + Math.sin(h) * ahead,
      y + (pitch + nod) * ahead + lens.eye + 0.35 * up + Math.tan(lens.pitch) * (dist + ahead) - (lookBack ? 0 : options.tilt || 0) * 0.29 * ahead,
      z - Math.cos(h) * ahead,
    );
    camera.rotateZ(lean);
  }
  // the first call builds the seat for this class of car, before anybody looks from it.
  function seat(formula) {
    cockpit ??= driverSeat(renderer);
    return cockpit.prepare(formula);
  }
  return { follow, seat, reset };
}
