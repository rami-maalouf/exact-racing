// a weight on a spring and a damper, solved exactly for any length of a picture, so
// that it moves the same at 30 and at 144 pictures per second.
export function sway(hz, damping) {
  const w = 2 * Math.PI * hz, fade = damping * w, turn = w * Math.sqrt(1 - damping ** 2);
  const self = {
    at: 0,
    rate: 0,
    // move for dt seconds under a steady force that would hold the weight at rest.
    step(rest, dt) {
      const y = self.at - rest;
      const sn = Math.sin(turn * dt), cs = Math.cos(turn * dt), left = Math.exp(-fade * dt);
      self.at = rest + left * (y * cs + ((self.rate + fade * y) / turn) * sn);
      self.rate = left * (self.rate * cs - ((fade * self.rate + w * w * y) / turn) * sn);
      return self.at;
    },
    reset() {
      self.at = self.rate = 0;
    },
  };
  return self;
}

// let a value grow freely while it is small and never let it pass the limit.
export const soft = (value, limit) => value / Math.hypot(1, value / limit);
