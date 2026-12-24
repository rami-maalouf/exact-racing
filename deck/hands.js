// what the motors of a controller play. the heavy motor sits in the left grip and the light
// one in the right grip, so a kerb on the left shakes the left hand. every value comes from
// the wheels that the eye sees and the ear hears (ride.js), at the same moment.
const share = (value) => Math.min(1, Math.max(0, value || 0));
// seconds until a blow has faded to a third. a motor cannot follow anything faster.
const fade = 0.045;

export function hands() {
  // the two grips, then the two triggers of a controller that has motors there.
  const felt = { heavy: 0, light: 0, brake: 0, gas: 0 };
  const blows = [0, 0], sides = [0, 0];
  let jolt = 0, gear, hits, clock = 0;
  return (car, dt) => {
    const { ride, fire } = car, speed = Math.abs(car.speed), pace = share(speed / 45);
    const rest = Math.exp(-dt / fade);
    sides.fill(0);
    clock += dt;
    jolt *= rest;
    // the front axle meets an edge first, and the rear axle gives a second blow a moment later.
    ride?.tyres.forEach((tyre, i) => {
      const side = i % 2;
      blows[side] = Math.max(blows[side], tyre.blow > 0 ? share(0.3 + 0.7 * tyre.blow) * share(speed / 12) : 0);
      const loose = tyre.gravel * (0.3 + 0.3 * Math.random()) + tyre.grass * (0.12 + 0.12 * Math.random());
      sides[side] = Math.max(sides[side], (0.42 * tyre.kerb + loose) * pace * share(tyre.load / 1.2));
    });
    // a gear and a bang in the pipes push the back of the driver, a wall the whole car.
    if (gear !== undefined && car.gear !== gear && speed > 3) jolt = Math.max(jolt, 0.24);
    jolt = Math.max(jolt, 0.22 * (fire?.size ?? 0));
    if (hits !== undefined && car.hits > hits) jolt = share(0.35 + car.impact / 14);
    gear = car.gear;
    hits = car.hits;
    // tyres that slide shudder, and the electronics pulse against them.
    const front = Math.max(Math.abs(car.slideFL ?? 0), Math.abs(car.slideFR ?? 0));
    const rear = Math.max(Math.abs(car.slideRL ?? 0), Math.abs(car.slideRR ?? 0));
    const beat = clock * 14 % 1 < 0.5 ? 1 : 0.25;
    felt.brake = speed < 3 ? 0 : beat * Math.max(0.5 * (ride?.help.brake ?? 0), 0.6 * share((front - 1.2) / 3) * (car.brake > 0.1));
    felt.gas = speed < 1 ? 0 : beat * Math.max(0.35 * (ride?.help.gas ?? 0), 0.5 * share((rear - 1.2) / 3) * (car.throttle > 0.1));
    const slides = 0.35 * Math.max(felt.brake, felt.gas) + 0.2 * (ride?.body.scrape ?? 0);
    const left = Math.max(blows[0], sides[0]), right = Math.max(blows[1], sides[1]);
    felt.heavy = share(Math.max(left, 0.25 * right, jolt) + slides);
    felt.light = share(1.35 * (Math.max(right, 0.25 * left, 0.8 * jolt) + slides));
    blows[0] *= rest;
    blows[1] *= rest;
    return felt;
  };
}
