// fire in the pipes. a lower gear at high revolutions, or a throttle that shuts, sends
// fuel into the hot exhaust, and it goes off there. the eye sees the flame and the ear
// hears the bang of the same moment, because both read it here.
import { vehicle } from "./models.js";

// the ends of the pipes: metres to the right, up and forward from the middle of the car.
// wild: how often and how hard it goes off.
const pipes = {
  gt3: { wild: 0.75, ends: [[-0.09, 0.31, -2.3], [0.09, 0.31, -2.3]] },
  touring: { wild: 0.45, ends: [[-0.09, 0.31, -2.3], [0.09, 0.31, -2.3]] },
  m3: { wild: 0.9, ends: [[-0.42, 0.29, -2.4], [0.42, 0.29, -2.4]] },
  g63: { wild: 1, ends: [[-1.0, 0.42, -0.62], [1.0, 0.42, -0.62]] },
  vector: { wild: 0.7, ends: [[-0.2, 0.36, -2.36], [0.2, 0.36, -2.36]] },
  formula: { wild: 0.85, ends: [[0, 0.36, -2.3]] },
};

export function exhaust(id) {
  const spec = vehicle(id);
  const { ends, wild } = pipes[id] ?? {
    wild: spec.top >= 280 ? 0.85 : 0.35,
    ends: spec.top >= 280
      ? [[-0.25, 0.32, -(spec.halfLength ?? 2.2)], [0.25, 0.32, -(spec.halfLength ?? 2.2)]]
      : [[0.32, 0.34, -(spec.halfLength ?? 2.2)]],
  };
  const { rpm: redline } = spec;
  // size: from 0 to 1, only in the frame of the bang. ago: seconds before its end. warm: how hot the pipes are.
  const fire = { ends, size: 0, ago: 0, warm: 0 };
  const wait = [];
  let gear = 0, pushed = false, luck = 0;
  // the luck comes from the revolutions of the moment, so the same drive gives the same bangs.
  const chance = () => (luck = (luck * 9301 + 49297) % 233280) / 233280;

  function step(car, dt) {
    const revs = car.rpm / redline, throttle = Math.max(0, car.throttle);
    fire.size = 0;
    if (dt > 0) {
      fire.warm += (throttle * revs - fire.warm) * Math.min(1, dt * (throttle > 0.3 ? 2.5 : 0.7));
      if (throttle > 0.6) pushed = true;
      const lift = pushed && throttle < 0.2, down = car.gear < gear && car.gear > 0;
      if (down || lift) luck = (Math.round(car.rpm) * 37 + car.gear * 7919) % 233280;
      if (fire.warm > 0.2 && revs > 0.5 && (down || lift) && chance() < wild) {
        const count = 1 + Math.floor(chance() * 2.6 * wild);
        for (let i = 0; i < count; i++) wait.push([0.03 + 0.09 * i + 0.05 * chance(), (0.35 + 0.65 * chance()) * Math.min(1, fire.warm + 0.3)]);
      }
      if (lift) pushed = false;
      gear = car.gear;
      for (const bang of wait) {
        bang[0] -= dt;
        if (bang[0] <= 0 && bang[1] > fire.size) [fire.ago, fire.size] = [Math.min(dt, -bang[0]), bang[1]];
      }
      while (wait.length && wait[0][0] <= 0) wait.shift();
    }
    return fire;
  }
  return { fire, step };
}
