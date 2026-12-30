import { axleSlip, tread } from "./chassis.js";

// everything the telemetry screen knows about a lap, without any drawing.
// laps are sampled by distance, so two of them line up corner by corner.
const G = 9.81;
const percent = (value) => 100 * value;

const always = {
  speed: (car) => 3.6 * Math.hypot(car.speed, car.lateral),
  throttle: (car) => percent(car.throttle),
  brake: (car) => percent(car.brake),
  steering: (car) => (car.wheel * 180) / Math.PI,
  gear: (car) => Math.round(car.gear),
  rpm: (car) => car.rpm,
  long: (car) => car.ax / G,
  lat: (car) => car.ay / G,
  offset: (car) => car.offset,
};
const disc = (axle) => (car) => 0.5 * (car["disc" + axle + "L"] + car["disc" + axle + "R"]);
const tyre = (axle) => (car) => 0.5 * (tread(car, axle + "L") + tread(car, axle + "R"));
const angle = (car, axle) => axleSlip(car, axle, (wheel) => Math.abs(car["angle" + wheel]));
const detailed = {
  frontSlip: (car) => percent(axleSlip(car, "F")),
  rearSlip: (car) => percent(axleSlip(car, "R")),
  // positive when the nose runs wide first, negative when the tail does.
  balance: (car) => percent(angle(car, "F") - angle(car, "R")),
  aids: (car) => percent(Math.min(1, Math.max(car.abs, car.tc, car.esc))),
  frontTyre: tyre("F"),
  rearTyre: tyre("R"),
  frontDisc: disc("F"),
  rearDisc: disc("R"),
  frontLock: (car) => percent(-axleSlip(car, "F", (wheel) => Math.min(0, car["slide" + wheel]))),
  rearSpin: (car) => percent(axleSlip(car, "R", (wheel) => Math.max(0, car["slide" + wheel]))),
};

export function trace(drive, lap, track) {
  const { run } = drive;
  const n = Math.round(track.length / 2);
  const step = track.length / n;
  const origin = lap * track.length;
  // the first lap counts from the green light, like its official time.
  const began = lap ? drive.timeAt(origin) : 0;
  const read = run.detail ? { ...always, ...detailed } : always;
  const columns = { time: new Float32Array(n + 1) };
  for (const key of Object.keys(read)) columns[key] = new Float32Array(n + 1);
  for (let i = 0; i <= n; i++) {
    const at = drive.timeAt(origin + i * step);
    const [car] = drive.at(at, true).cars;
    columns.time[i] = at - began;
    for (const key of Object.keys(read)) columns[key][i] = read[key](car);
  }
  const [a, b, c] = run.sectors.slice(3 * lap);
  return { drive, run, lap, step, n, began, columns, time: a + b + c, detailed: !!run.detail };
}

// a circuit without named corners gets one for each clear peak in its bend.
export function corners(track) {
  if (track.corners.length) return track.corners.map(([s, name], i) => ({ s, name, id: "T" + (i + 1) }));
  const { points, step } = track;
  const n = points.length;
  const bend = points.map((_, i) => {
    let sum = 0;
    for (let k = -5; k <= 5; k++) sum += points[(i + k + n) % n].bend;
    return sum / 11;
  });
  const found = [];
  for (let i = 1; i < n - 1; i++) {
    const tight = Math.abs(bend[i]);
    if (tight < 0.009 || tight < Math.abs(bend[i - 1]) || tight <= Math.abs(bend[i + 1])) continue;
    const last = found.at(-1);
    if (last && last.sign === Math.sign(bend[i]) && i * step - last.s < 70) {
      if (tight > last.tight) Object.assign(last, { s: i * step, tight });
    } else found.push({ s: i * step, sign: Math.sign(bend[i]), tight });
  }
  return found.map(({ s }, i) => ({ s, name: "Turn " + (i + 1), id: "T" + (i + 1) }));
}

// a corner owns the road from the top speed before it to the top speed after
// it. braking, turning and the run out all count towards the same number.
export function segments(track, reference) {
  const { step, n, columns } = reference;
  const list = corners(track);
  let from = 0;
  return list.map((corner, i) => {
    let to = n;
    if (i + 1 < list.length) {
      to = Math.round(corner.s / step);
      const next = Math.round(list[i + 1].s / step);
      for (let k = to; k <= next; k++) if (columns.speed[k] > columns.speed[to]) to = k;
    }
    const segment = { ...corner, from, to, apex: Math.round(corner.s / step) };
    from = to;
    return segment;
  });
}

export function measure({ columns, step, detailed }, { from, to, apex }) {
  const { time, speed, throttle, brake } = columns;
  // look for the slowest point after the run up, so that pulling away from the
  // grid does not count as cornering.
  let top = from;
  for (let i = from; i < apex; i++) if (speed[i] > speed[top]) top = i;
  let slow = top;
  let stop = top;
  for (let i = top; i <= to; i++) if (speed[i] < speed[slow]) slow = i;
  while (stop <= slow && brake[stop] <= 5) stop++;
  // the other lap may already have been braking when this corner began.
  while (stop <= slow && stop > 0 && brake[stop - 1] > 5) stop--;
  let gas = slow;
  while (gas < to && throttle[gas] < 90) gas++;
  const peak = (key) => (detailed ? columns[key].subarray(from, to + 1).reduce((a, b) => Math.max(a, b)) : 0);
  return {
    // where the grid lies behind the line, the first corner also holds the way to it.
    time: time[to] - (from && time[from]),
    slowest: speed[slow],
    exit: speed[to],
    // metres before the apex, or null when the driver never brakes here.
    brake: stop <= slow ? (apex - stop) * step : null,
    // metres after the apex, or null when full throttle comes later still.
    gas: gas < to ? (gas - apex) * step : null,
    lock: peak("frontLock"),
    spin: peak("rearSpin"),
  };
}

function reasons(you, other) {
  const list = [];
  const round = Math.round;
  const slower = other.slowest - you.slowest;
  const exit = other.exit - you.exit;
  if (you.brake !== null && other.brake === null) list.push("you brake where the other lap does not");
  else if (you.brake !== null && you.brake - other.brake > 6) list.push(`you brake ${round(you.brake - other.brake)} m earlier`);
  else if (you.brake !== null && other.brake - you.brake > 6 && slower > 2)
    list.push(`you brake ${round(other.brake - you.brake)} m later and miss the corner speed`);
  if (slower > 2.5) list.push(`your slowest point is ${round(slower)} km/h slower`);
  if (you.lock > 160) list.push("a front wheel locks");
  if (you.spin > 160) list.push("the rear wheels spin");
  if (you.gas !== null && other.gas !== null && you.gas - other.gas > 10)
    list.push(`full throttle comes ${round(you.gas - other.gas)} m later`);
  else if (exit > 3) list.push(`you leave ${round(exit)} km/h slower`);
  return list.slice(0, 2);
}

export function compare(a, b, list) {
  return list.map((corner, i) => {
    const you = measure(a, corner);
    const other = b && measure(b, corner);
    // a first lap leaves the grid from rest, which no corner can win back.
    const standing = !!b && i === 0 && (a.lap === 0) !== (b.lap === 0);
    return { corner, you, other, standing, lost: other ? you.time - other.time : 0 };
  });
}

// the corners worth practising, with what differs in each of them.
export function advice(rows, count = 3) {
  return rows
    .filter((row) => row.other && !row.standing && row.lost > 0.03)
    .sort((x, y) => y.lost - x.lost)
    .slice(0, count)
    .map(({ corner, lost, you, other }) => {
      const why = reasons(you, other).join(" and ");
      const text = why ? why[0].toUpperCase() + why.slice(1) + "." : "The time goes little by little. No single input stands out.";
      return { corner, lost, text };
    });
}

// the lap this driver has already driven, one corner at a time.
export function bestCorners(laps, list) {
  return list.reduce(
    (total, corner) => total + Math.min(...laps.map((lap) => measure(lap, corner).time)),
    0,
  );
}

// binary search over the lap clock: the station a car has reached by then.
export function station(lap, seconds) {
  const { time } = lap.columns;
  let lo = 0, hi = lap.n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (time[mid] < seconds) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function delta(a, b) {
  return a.columns.time.map((time, i) => time - b.columns.time[i]);
}

export function csv(a, b) {
  const keys = Object.keys(a.columns).filter((key) => !b || b.columns[key]);
  const head = ["distance_m", ...keys.map((key) => "a_" + key)];
  if (b) head.push("delta_s", ...keys.map((key) => "b_" + key));
  const gaps = b && delta(a, b);
  const rows = [head.join(",")];
  for (let i = 0; i <= a.n; i++) {
    const row = [(i * a.step).toFixed(1), ...keys.map((key) => a.columns[key][i].toFixed(3))];
    if (b) row.push(gaps[i].toFixed(3), ...keys.map((key) => b.columns[key][i].toFixed(3)));
    rows.push(row.join(","));
  }
  return rows.join("\r\n");
}
