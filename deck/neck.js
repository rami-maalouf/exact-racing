import { soft, sway } from "./sway.js";

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// a head on a neck. the car pulls the seat away under it, so it leans out of a corner,
// nods under braking and dips in a compression, then settles. the eyes hold the horizon:
// what the springs of the car do shows in the cockpit around them, not in the world.
// metres in the frame of the car, and radians that look right, up and lean to the left. wide: the
// degrees that the view opens with speed.
export function neck() {
  const across = sway(2.5, 0.5), along = sway(2.2, 0.55), up = sway(3.1, 0.38);
  const turn = sway(0.85, 0.9), rise = sway(1, 0.85);
  const head = { right: 0, up: 0, ahead: 0, yaw: 0, pitch: 0, lean: 0, wide: 0, step, reset };
  let seat = 0, fast;

  // firm: how freely the head can move, from 0 to 1. padding holds it in the formula car.
  function step(car, track, road, dt, firm) {
    const { body, shake, knock, tyres } = car.ride;
    const speed = Math.max(0, car.speed);
    // the seat jumps and the head stays behind for a moment.
    up.rate -= shake.upRate - seat;
    seat = shake.upRate;
    if (knock.force) {
      along.rate -= soft(knock.forward * 0.28, 1.3);
      across.rate -= soft(knock.right * 0.28, 1.3);
    }
    across.step(soft(-0.0031 * car.ay, 0.055), dt);
    along.step(soft(-0.0032 * car.ax, 0.055), dt);
    up.step(soft(-0.0034 * road.sag * speed * speed, 0.05), dt);

    // look where the road goes, a second ahead. a spinning car leaves nothing to look at.
    const far = Math.min(55, 9 + speed * 0.85), there = track.at(car.s + far);
    const corner = wrap(there.h - car.h);
    turn.step(Math.abs(corner) < 1.6 ? soft(0.24 * corner, 0.15) : 0, dt);
    rise.step(soft(0.42 * (Math.atan2(there.y - road.y, far) - Math.atan(road.grade)), 0.065), dt);

    // the same share of the way as behind the car. a crash stops the car at once, but not the view.
    const pace = Math.min(1, Math.max(0, (speed - 8) / 65));
    fast = (fast ?? pace) + (pace - (fast ?? pace)) * (1 - Math.exp(-3 * dt));
    head.wide = 3.5 * fast;

    // the teeth of a kerb are too fast for a spring. they rattle the whole shell.
    let teeth = 0, tip = 0;
    for (const tyre of tyres) {
      teeth += tyre.tooth;
      tip += tyre.tooth * Math.sign(tyre.y);
    }
    head.right = firm * across.at;
    head.ahead = firm * along.at;
    head.up = firm * up.at - 0.3 * teeth;
    head.yaw = turn.at;
    // most of a head is in front of its neck. it nods at the first bite of the brakes and at each new gear, not while they last.
    const nod = firm * soft(0.15 * along.rate, 0.05);
    head.pitch = rise.at - nod - 0.3 * head.ahead - 0.45 * body.nose - 0.4 * shake.nose - 0.12 * teeth;
    head.lean = -0.25 * head.right - 0.5 * body.right - 0.35 * shake.right - 0.1 * tip;
    return head;
  }

  function reset() {
    for (const part of [across, along, up, turn, rise]) part.reset();
    head.right = head.up = head.ahead = head.yaw = head.pitch = head.lean = head.wide = seat = 0;
    fast = undefined;
  }
  return head;
}
