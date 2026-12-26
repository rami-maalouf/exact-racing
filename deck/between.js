// the simulation moves in whole ticks of a sixtieth of a second, but a screen shows each
// picture at its own time. carry the cars on from the last tick to the moment of the
// picture, so that motion is even at 75, 90, 120 and 144 pictures per second. only the
// picture and the sound see these cars. laps, ghosts and records keep the ticks.
import { hz } from "./grid.js";

const tick = 1 / hz;

export function between() {
  let clock = 0, ahead = 0;
  const cars = [], shown = {}, shadow = {};

  // the last steps of Car::drive in logic/src/vehicle.rs, for a part of one tick.
  function carry(car, track, copy) {
    Object.assign(copy, car);
    if (!ahead) return copy;
    const road = track.at(car.s), turn = car.h - road.h;
    const sn = Math.sin(turn), cs = Math.cos(turn);
    const scale = Math.max(0.2, 1 - car.offset * road.bend);
    copy.s += ((cs * car.speed - sn * car.lateral) * ahead) / scale;
    copy.offset += (sn * car.speed + cs * car.lateral) * ahead;
    copy.h += car.yaw * ahead;
    return copy;
  }

  return function at(state, ghost, dt, track) {
    // a tick is seen half a tick after it was made on average. follow that slowly, so
    // that the uneven arrival of the ticks cannot shake the picture.
    if (state.phase !== "racing" || state.rewinding) {
      // while the race runs back, no car goes on from its tick.
      if (state.phase !== "finished") ahead = 0;
    } else if (!state.paused) {
      clock += dt;
      const late = state.time + tick / 2 - clock;
      clock += Math.abs(late) > 3 * tick ? late : late * Math.min(1, 2 * dt);
      ahead = Math.min(2 * tick, Math.max(-tick, clock - state.time));
    }
    Object.assign(shown, state);
    cars.length = state.cars.length;
    state.cars.forEach((car, i) => (cars[i] = carry(car, track, cars[i] ?? {})));
    shown.cars = cars;
    return { state: shown, ghost: ghost && carry(ghost, track, shadow) };
  };
}
