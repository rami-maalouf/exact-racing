// what the tyres leave behind: rubber on the road, ruts in the gravel, and everything
// that they throw into the air. it all starts at the contact patch of the wheel that the
// ride (ride.js) moves, so what a player sees fly is what the car feels and sounds like.
import { ring as marks } from "./marks.js";
import { particles } from "./particles.js";
import * as T from "./three.js";
import { blow, wind } from "./wind.js";

const { clamp, smoothstep } = T.MathUtils;
const spread = (width) => (Math.random() - 0.5) * width;
const colour = (r, g, b) => new T.Color().setRGB(r, g, b);
const smoke = colour(0.85, 0.86, 0.88), rubber = colour(0.03, 0.03, 0.033), fire = colour(11, 11, 11);
const flame = colour(1.6, 0.52, 0.1), root = colour(0.3, 0.55, 1.7), soot = colour(0.16, 0.15, 0.14);
const turf = [colour(0.13, 0.22, 0.04), colour(0.09, 0.15, 0.03), colour(0.12, 0.08, 0.045)];
const straw = colour(0.36, 0.33, 0.2);
// the traps of the ardennes are pale and creamy, those of styria grey, the coast has sand, and northamptonshire its flint.
const stones = { spa: colour(0.6, 0.53, 0.42), spielberg: colour(0.47, 0.46, 0.43), aurelia: colour(0.62, 0.48, 0.31), vegas: colour(0.5, 0.45, 0.38), monaco: colour(0.5, 0.48, 0.45), silverstone: colour(0.6, 0.5, 0.36), suzuka: colour(0.56, 0.5, 0.41), interlagos: colour(0.54, 0.45, 0.36), austin: colour(0.6, 0.54, 0.45), montreal: colour(0.5, 0.48, 0.44), monza: colour(0.4, 0.37, 0.315), miami: colour(0.62, 0.58, 0.5) };
// dry dust is paler than the stones and has less colour, so it shows above them.
const dry = Object.fromEntries(Object.entries(stones).map(([key, tone]) => [key, tone.clone().lerp(colour(0.78, 0.75, 0.7), 0.45)]));
// single stones are paler or darker than the dust of all.
const gravel = Object.fromEntries(Object.entries(stones).map(([key, tone]) => [key, [0.5, 0.95, 1.4].map((k) => tone.clone().multiplyScalar(k))]));
// angles in radians at which a tyre gives its best, to turn a share of the grip into metres.
const best = 0.11;
// metres from the eye beyond which nobody sees what a tyre throws.
const far = 170;

export function tyreTraces(scene) {
  const lines = marks(scene), air = particles(scene), cars = [], places = [];
  let lastTime = -1;

  // a number of births in this frame that keeps its remainder for the next one.
  function births(w, name, rate, dt) {
    w[name] = (w[name] ?? Math.random()) + rate * Math.min(dt, 0.05);
    const count = Math.floor(w[name]);
    w[name] -= count;
    return count;
  }

  function throwUp(w, t, c, dt, track, x, y, z, vx, vz, sn, cs, slip, use, spinning) {
    const speed = Math.hypot(vx, vz), rear = t.x < 0, side = t.y < 0 ? -1 : 1;
    const loose = Math.min(1, t.gravel + t.grass);
    const stone = dry[track.key], chips = gravel[track.key];
    // smoke: rubber that slides under load, more when it is hot. a wheel that spins burns more of it than a locked one.
    const heat = clamp(((c["surface" + t.name] ?? 95) - 55) / 60, 0.3, 1);
    const burn = smoothstep(use, 1.3, 3) * smoothstep(slip, 3, 13) * (1 - loose) * heat * Math.min(1.4, t.load / 2.45) * (rear ? 1 : 0.7);
    // it is dense and white at the tyre, as high as the roof two lengths behind the car, and then it thins out.
    for (let n = births(w, "smoke", 38 * burn, dt); n > 0; n--) {
      const big = 0.7 + 0.6 * Math.random();
      air.add(
        "cloud", x - sn * 0.12 + cs * side * 0.2, y + 0.1, z + cs * 0.12 + sn * side * 0.2,
        vx * 0.3 - sn * spinning * 0.16 + cs * side * 1.3 + spread(1.3), 0.35 + 0.6 * Math.random(), vz * 0.3 + cs * spinning * 0.16 + sn * side * 1.3 + spread(1.3),
        (0.9 + 1.5 * burn) * big, 0.5, (1.1 + 2.1 * burn) * big, Math.min(0.9, 0.1 + 0.52 * burn), y, smoke,
      );
    }
    // after the gravel a tyre carries stones and dust back to the road for a while.
    w.dirt = Math.max(t.gravel, (w.dirt ?? 0) * Math.exp(-dt * (0.25 + speed / 45)));
    const carried = t.gravel > 0.5 ? 1 : 0.22 * w.dirt * (1 - loose);
    const plough = Math.min(1, slip / 9);
    if (carried > 0.03 && speed + Math.abs(spinning) > 2.5) {
      const dust = carried * (rear ? 17 : 6) * (Math.min(1, speed / 16) + 0.7 * plough);
      for (let n = births(w, "dust", dust, dt); n > 0; n--) {
        const big = 0.7 + 0.6 * Math.random();
        air.add(
          "cloud", x - sn * 0.2 + cs * side * 0.2, y + 0.12, z + cs * 0.2 + sn * side * 0.2,
          vx * 0.42 + cs * side + spread(2.4), 0.5 + 1.1 * Math.random(), vz * 0.42 + sn * side + spread(2.4),
          (1.7 + 1.5 * Math.random()) * big, 0.6, (1.7 + 0.03 * speed) * big, (0.4 + 0.32 * plough) * Math.min(1, 2 * carried), y, stone,
        );
      }
      const bits = carried * Math.min(180, speed * 3.4 + Math.abs(spinning) * 6 + 110 * plough);
      const across = c.lateral + c.yaw * t.x;
      for (let n = births(w, "stones", bits, dt); n > 0; n--) {
        const kick = Math.random() ** 1.6, back = spinning * 0.5 * Math.random();
        air.add(
          "chip", x + cs * spread(0.24), y + 0.03, z + sn * spread(0.24),
          vx * (0.25 + 0.6 * Math.random()) - sn * back + cs * (across * 0.4 * kick + side * 1.4 * Math.random()) + spread(1.6),
          0.6 + kick * (1.6 + 0.11 * speed + 0.12 * Math.abs(spinning)),
          vz * (0.25 + 0.6 * Math.random()) + cs * back + sn * (across * 0.4 * kick + side * 1.4 * Math.random()) + spread(1.6),
          0.9 + 0.6 * Math.random(), 0.011 + 0.022 * Math.random() ** 3, 0, 1, y, chips[Math.floor(3 * Math.random())],
        );
      }
    }
    if (t.grass > 0.4 && speed > 4) {
      for (let n = births(w, "turf", Math.min(34, speed * 0.7 + 30 * plough), dt); n > 0; n--) {
        const kick = Math.random();
        air.add(
          "chip", x + cs * spread(0.26), y + 0.03, z + sn * spread(0.26),
          vx * (0.2 + 0.5 * Math.random()) + spread(2.4), 0.8 + kick * (1.4 + 0.09 * speed), vz * (0.2 + 0.5 * Math.random()) + spread(2.4),
          0.8 + 0.5 * Math.random(), 0.014 + 0.034 * Math.random() ** 2, 0, 1, y, turf[Math.floor(3 * Math.random())],
        );
      }
      for (let n = births(w, "hay", (rear ? 7 : 3) * Math.min(1, speed / 25), dt); n > 0; n--)
        air.add("cloud", x, y + 0.1, z, vx * 0.4 + spread(2), 0.5 + Math.random(), vz * 0.4 + spread(2), 1.1 + Math.random(), 0.5, 1.7, 0.13, y, straw);
    }
    // a kerb is never clean. its first tooth knocks the dust off.
    if (t.blow > 0.3 && t.kerb > 0.3 && speed > 18) {
      for (let n = 0; n < 2; n++)
        air.add("cloud", x, y + 0.08, z, vx * 0.45 + spread(1.5), 0.3 + 0.5 * Math.random(), vz * 0.45 + spread(1.5), 0.8 + 0.5 * Math.random(), 0.35, 1.3, 0.1, y, stone);
    }
    // crumbs of rubber lie beside the line that everybody drives.
    const p = track.at(t.s), out = Math.abs(t.side) / p.half;
    if (out > 0.72 && out < 1 && speed > 14 && !loose) {
      for (let n = births(w, "crumbs", 5 * Math.min(1, speed / 40), dt); n > 0; n--)
        air.add("chip", x, y + 0.03, z, vx * (0.3 + 0.4 * Math.random()) + spread(2), 0.7 + 2.4 * Math.random(), vz * (0.3 + 0.4 * Math.random()) + spread(2), 0.8, 0.012 + 0.016 * Math.random(), 0, 1, y, rubber);
    }
  }

  // sparks from the floor of the formula car and from a body on a wall.
  function strike(history, c, dt, x, y, z, vx, vz, sn, cs, { grade, bank }) {
    const { body, knock } = c.ride, right = -c.ride.tyres[0].y;
    // the skids under the floor are nearly as wide as the car, and the air that rushes out of the diffuser takes the light ones along.
    for (let n = births(history, "floor", 3000 * body.scrape * Math.min(1, Math.abs(c.speed) / 40), dt); n > 0; n--) {
      const along = -1.6 + 1.5 * Math.random(), across = spread(0.95), keep = 0.5 + 0.47 * Math.random() ** 0.7, away = 2.2 * across + spread(2.6);
      air.add(
        "spark", x + sn * along + cs * across, y + 0.02 + grade * along + bank * across, z - cs * along + sn * across,
        vx * keep + cs * away, 0.3 + 5.4 * Math.random() ** 1.7, vz * keep + sn * away,
        0.25 + 0.75 * Math.random() ** 1.6, 0.005 + 0.011 * Math.random() ** 3, 0, 1, y, fire,
      );
    }
    const wall = knock.force > 1.5 ? Math.min(60, 8 * knock.force) : 0;
    if (wall) history.at = [Math.sign(knock.y || 1) * Math.min(right + 0.12, Math.abs(knock.y) + 0.2), knock.x];
    // the impact of the simulation only fades. a value that stays up is a body that rubs.
    const rubs = history.at && c.impact > 0.05 && c.impact > (history.impact ?? 0) * Math.exp(-6 * dt) + 0.02;
    history.impact = c.impact;
    const count = Math.floor(wall) + births(history, "rail", rubs ? 5 * Math.min(18, Math.abs(c.speed)) : 0, dt);
    for (let n = count; n > 0; n--) {
      const [across, along] = history.at, keep = 0.35 + 0.5 * Math.random(), away = -Math.sign(across) * 3.5 * Math.random();
      air.add(
        "spark", x + cs * across + sn * along, y + 0.25 + 0.4 * Math.random() + grade * along + bank * across, z + sn * across - cs * along,
        vx * keep + cs * away + spread(3), 0.5 + 3.5 * Math.random(), vz * keep + sn * away + spread(3),
        0.2 + 0.5 * Math.random(), 0.01 + 0.012 * Math.random(), 0, 1, y, fire,
      );
    }
  }

  // a bang in the pipes: a short flame, blue at its root, and a puff of soot.
  function burst({ ends, size, ago }, x, y, z, vx, vz, sn, cs, { grade, bank }) {
    for (const [right, up, along] of ends) {
      const a = x + sn * along + cs * right, b = z - cs * along + sn * right, high = y + up + grade * along + bank * right;
      const out = Math.abs(right) > 0.8 ? Math.sign(right) * 5 : 0, back = out ? 0 : 7;
      for (let n = 0; n < 4; n++) {
        const push = 0.3 + 0.7 * Math.random();
        air.add(
          "flame", a, high, b, vx - sn * back * push + cs * out * push + spread(0.8), 0.5 * Math.random(), vz + cs * back * push + sn * out * push + spread(0.8),
          0.05 + 0.09 * size * Math.random() - ago * 0.5, 0.11 + 0.1 * size, 0.55 * size, 1, y, n ? flame : root,
        );
      }
      air.add("cloud", a, high, b, vx * 0.7, 0.4, vz * 0.7, 0.6, 0.16, 0.7, 0.1 * size, y, soot);
    }
  }

  return (state, dt, camera, track, contact) => {
    if (!state.paused) blow(Math.max(0, Math.min(0.1, dt)));
    const reset = state.phase === "menu" || state.phase === "grid" || state.time < lastTime || state.rewinding || state.cut;
    lastTime = state.time;
    if (reset) {
      if (cars.length) {
        lines.clear();
        air.clear();
        cars.length = 0;
      }
      return;
    }
    if (state.paused || state.phase !== "racing" || dt <= 0) return;
    const { width } = contact;
    air.begin(Math.min(0.1, dt));
    state.cars.forEach((c, i) => {
      const history = (cars[i] ??= { wheels: c.ride.tyres.map(() => ({})) });
      const p = track.at(c.s), sn = Math.sin(c.h), cs = Math.cos(c.h), turn = c.h - p.h;
      const x = p.x + c.offset * Math.cos(p.h), z = p.z + c.offset * Math.sin(p.h);
      const vx = sn * c.speed + cs * c.lateral, vz = -cs * c.speed + sn * c.lateral;
      const away = (x - camera.position.x) ** 2 + (z - camera.position.z) ** 2, near = away < far ** 2;
      places[i] = { x, z, vx, vz, away };
      const floor = p.y + c.offset * p.bank;
      air.along(vx, p.grade * c.speed + p.bank * c.lateral, vz, 0);
      if (near && c.fire.size) burst(c.fire, x, floor, z, vx, vz, sn, cs, p);
      air.along(vx, p.grade * c.speed + p.bank * c.lateral, vz, Math.min(0.1, dt));
      if (near) strike(history, c, dt, x, floor, z, vx, vz, sn, cs, p);
      if (!i) air.body(x, floor, z, sn, cs, contact.hull);
      c.ride.tyres.forEach((t, k) => {
        const w = history.wheels[k], a = x + sn * t.x + cs * t.y, b = z - cs * t.x + sn * t.y;
        const y = p.y + t.side * p.bank + p.grade * (t.x * Math.cos(turn) - t.y * Math.sin(turn)) + Math.max(0, t.ground);
        // how fast the rubber moves over the ground, along the car and across it.
        const spinning = (c["spin" + t.name] ?? c.speed) - c.speed;
        const angle = c["angle" + t.name] ?? 0, use = Math.hypot(angle, c["slide" + t.name] ?? 0);
        // a car that goes sideways drags its tyres along, also without any speed ahead.
        const slip = Math.hypot(spinning, Math.abs(angle) < 3 ? best * angle * c.speed : c.lateral + c.yaw * t.x);
        if (near) throwUp(w, t, c, dt, track, a, y, b, vx, vz, sn, cs, slip, use, spinning);
        // rubber stays where the tyre slides under load. a tyre in the gravel digs.
        const loose = t.gravel > 0.5, weight = Math.min(1.5, t.load / 2.45);
        // the electronics let a wheel go fourteen times in a second, so its line breaks into dashes.
        const { help } = c.ride, bites = (14 * state.time + 0.23 * k) % 1 < 0.5;
        const dash = bites * 0.14 * (t.x < 0 ? help.gas : help.brake) * smoothstep(c.speed, 3, 12);
        const mark = !near ? 0 : loose
          ? 0.34 + 0.3 * Math.min(1, slip / 8)
          : t.grass > 0.4 ? 0 : Math.max(dash, 0.6 * smoothstep(use, 1.12, 2.4) * smoothstep(slip, 1.2, 7) * weight ** 0.7);
        lines.draw(w, a, y + (loose ? 0.03 : 0.012), b, cs * width, width * (p.bank * Math.cos(turn) - p.grade * Math.sin(turn)), sn * width, 1 - (1 - Math.min(0.85, mark)) ** (loose ? 1.4 : 2.2), loose ? stones[track.key] : null, dt * (Math.hypot(vx, vz) + 8));
      });
    });
    places.length = state.cars.length;
    places.sort((a, b) => a.away - b.away);
    wind.windCars.value.forEach((air, i) => (places[i] ? air.set(places[i].x, places[i].z, places[i].vx, places[i].vz) : air.setScalar(0)));
    air.draw(Math.min(0.1, dt), camera, track.at(state.cars[0].s));
  };
}
