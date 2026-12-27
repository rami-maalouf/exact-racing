import { vehicle } from "../deck/models.js";

// external test driver only. it can read the car and guide, then move a stick
// and pedals or press keys. it has no access to race state setters or opponents.
function targetSpeed(guide, player, horizon) {
  const aim = player.s + player.speed * horizon;
  const i = guide.findIndex(([s]) => s >= aim);
  if (i === 0) return guide[0][2];
  if (i < 0) throw Error("target outside the published guide");
  const [s, , speed] = guide[i - 1];
  const [next, , limit] = guide[i];
  return speed + ((limit - speed) * (aim - s) / (next - s));
}

export function testDriver(track, { car, pace, pad, paced }) {
  const formula = car === "formula";
  // between walls a person keeps a reserve and looks round each corner, not across it.
  const narrow = track.points.filter((p) => p.left.wall + p.right.wall < 2 * p.half + 10).length;
  const walled = narrow === track.points.length;
  const street = narrow > 0.9 * track.points.length;
  if (walled) pace = Math.min(pace, formula ? 0.8 : 0.86);
  // allow for steering travel before the apex. the tall g 63 also
  // needs extra clearance while it rolls back after a correction.
  // who cuts the line between maggotts and chapel needs more grip than it asks for.
  const flow = !formula && track.key === "silverstone";
  // there a key can only turn the wheel all the way, and the guide leaves no room for that in five bends without a pause.
  if (flow && !pad) pace = Math.min(pace, 0.93);
  // the film cars turn in quicker than a finger lets go, so on keys they ask early for a turn and keep a reserve.
  const film = vehicle(car).city === null;
  if (film && !pad) pace = Math.min(pace, 0.9);
  // on open circuits, start moving the wheel earlier as hand speed builds.
  // on tight streets a longer sight line cuts across the barriers.
  const early = pad ? 0.1 : film ? 0.5 : street ? 0.25 : 0.4;
  const keys = formula ? 0.48 : flow ? 0.6 : 0.64;
  const preview = pad ? (formula ? 0.33 : 0.6) : keys;
  const margin = flow || film ? 0.95 : car === "g63" ? 0.7 : formula ? 0.75 : 0.9;
  const lead = pad || street ? 0 : film ? 0.05 : 0.07;
  const lookAhead = walled ? preview * 1.1 : preview + lead;
  const clamp = (x) => Math.max(-1, Math.min(1, x));
  return (player, guide) => {
    const v = Math.max(8, player.speed);
    const ahead = Math.max(walled ? 4 : 10, v * lookAhead);
    const [s, off] = guide.find(([s]) => s >= player.s + ahead);
    const { x, z, h } = track.at(player.s);
    const target = track.at(s);
    const aim = off * (pad ? 0.84 : margin);
    const dx = target.x + Math.cos(target.h) * aim - x - Math.cos(h) * player.offset;
    const dz = target.z + Math.sin(target.h) * aim - z - Math.sin(h) * player.offset;
    const angle = Math.atan2(dx, -dz) - player.h - Math.atan2(player.lateral, v);
    const yaw = (2 * v * Math.sin(angle)) / Math.hypot(dx, dz);
    const desired = yaw + early * Math.max(-0.65, Math.min(0.65, yaw));
    let speed = targetSpeed(guide, player, paced ? 0.27 : 0.2) * pace;
    speed = Math.min(speed, targetSpeed(guide, player, 0) * pace + 0.6);
    if (pad) {
      // scale with lateral acceleration (speed times yaw rate) as steering
      // travel narrows at speed. the browser still applies its real dead zone.
      const demand = desired + 0.25 * (desired - player.yaw);
      const gain = formula ? 1.1 : Math.max(1.2, v / 20);
      return [clamp(demand * gain + 0.16 * Math.sign(demand)), clamp((speed - player.speed) * 0.32)];
    }
    // the tall g 63 keeps turning while it rolls back upright. release its
    // key a little before the car reaches the wanted rate, as a person does.
    const unwind = player.steer * (!paced ? 0.12 : car === "g63" ? 0.09 : 0);
    const error = desired - player.yaw - unwind;
    const turn = desired > 0.01 && error > 0 ? 1 : desired < -0.01 && error < 0 ? -1 : 0;
    // a held key is full throttle. lift when asking for even more steering
    // near full lock, then feed power back in as the car turns.
    const lift = player.speed > 25 && turn * player.steer > 0.78;
    return [turn, player.speed < speed && !lift ? 1 : player.speed < speed + 1.2 ? 0 : -1];
  };
}
