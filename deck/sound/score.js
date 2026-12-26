// writes the row of numbers for the ear from the state of the game and from the ride of
// each drawn car.
import { vehicleId } from "../models.js";
import { kerbTeeth } from "../relief.js";
import { gap, position } from "../track.js";
import { around } from "./around.js";
import { models, own, rivals, size, tyres, views } from "./row.js";

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const loose = (t) => t.gravel + 0.5 * t.grass;

export function score() {
  const row = new Float32Array(size);
  const surroundings = {};
  // which car each of the three voices belongs to, and for how many rows a voice is silent before it moves to another car.
  const heard = rivals.map(() => 0), silent = rivals.map(() => 0);
  let last = {}, impact = 0, cut = 0;

  // the row of this picture. dt is the time since the last one.
  return (state, options, track, dt) => {
    const c = state.cars[0], { ride } = c, id = vehicleId(state);
    if (state.time < last.time || state.time > last.time + 1 || id !== last.id || track !== last.track) cut++;
    last = { time: state.time, id, track };
    const speed = Math.hypot(c.speed, c.lateral ?? 0);
    const set = (name, value) => (row[own[name]] = value ?? 0);
    set("dt", dt);
    set("live", 1);
    set("cut", cut);
    set("model", models.indexOf(id));
    set("view", Math.max(0, views.indexOf(options.camera)));
    set("back", options.behind ? 1 : 0);
    set("rpm", c.rpm);
    set("throttle", clamp(c.throttle ?? 0, 0, 1));
    set("gear", c.gear);
    set("slip", clamp(Math.max(c.tc ?? 0, c.esc ?? 0), 0, 1));
    set("speed", speed);
    set("tow", clamp(c.tow ?? 0, 0, 1));
    set("scrape", ride.body.scrape);
    set("dip", ride.body.dip);
    set("brake", clamp(c.brake ?? 0, 0, 1));
    set("abs", ride.help.brake);
    set("bang", c.fire?.size);
    set("bangAgo", c.fire?.ago);
    // the impact of the simulation only fades, so a value that stays up is a wall that rubs.
    const faded = impact * Math.exp(-6 * dt);
    set("rub", c.impact > 0.05 && c.impact > faded + 0.02 ? clamp(speed / 25, 0, 1) : 0);
    impact = c.impact;
    set("knock", ride.knock.force);
    set("knockX", ride.knock.y);
    set("knockZ", ride.knock.x);
    around(track, c, surroundings);
    for (const name in surroundings) set(name, surroundings[name]);
    set("cuts", surroundings.cuts * speed);
    const [pitch, deep] = kerbTeeth(track);
    tyres.forEach((at, i) => {
      const t = ride.tyres[i];
      row[at.use] = Math.hypot(c["angle" + t.name] ?? 0, c["slide" + t.name] ?? 0);
      row[at.load] = t.load;
      row[at.kerb] = t.kerb;
      row[at.deep] = deep;
      row[at.gravel] = t.gravel;
      row[at.grass] = t.grass;
      // the count starts again long before it gets too big for a row, at a multiple of
      // the pattern of the teeth.
      row[at.teeth] = (((t.s / pitch) % 4096) + 4096) % 4096;
      row[at.blow] = t.blow;
      row[at.ago] = t.ago;
    });
    // the ear stands behind the car, or it sits in it.
    const here = position(track, c.s, c.offset), sn = Math.sin(c.h), cs = Math.cos(c.h);
    const behind = row[own.view] ? 0 : 7;
    const fly = state.helicopter;
    if (fly) {
      const x = fly.x - here.x, z = fly.z - here.z, far = Math.hypot(x, z, fly.y - here.y);
      // a driver at speed hears only the own car.
      const loud = Math.min(1, 45 / far) ** 1.5 * (1 - 0.85 * clamp(speed / 30, 0, 1)), turn = (0.5 * (cs * x + sn * z)) / far;
      row[own.rotorL] = loud * Math.sqrt(0.5 - turn);
      row[own.rotorR] = loud * Math.sqrt(0.5 + turn);
    }
    // the ear hears the nearest cars. a car keeps its voice until another one is clearly nearer.
    const away = (i) => Math.abs(gap(track, c.s, state.cars[i].s)) - (heard.includes(i) ? 8 : 0);
    const near = state.cars.map((_, i) => i).slice(1).sort((a, b) => away(a) - away(b)).slice(0, rivals.length);
    const fresh = near.filter((i) => !heard.includes(i));
    heard.forEach((i, voice) => {
      if (near.includes(i)) return;
      heard[voice] = fresh.shift() ?? 0;
      silent[voice] = i ? 2 : 0;
    });
    rivals.forEach((at, i) => {
      const other = heard[i] && state.cars[heard[i]];
      // it ends at the old place and begins at the new one. else the way between them would sound like a fast drive.
      const quiet = silent[i] && silent[i]--;
      row[at.rpm] = other && !quiet ? other.rpm : 0;
      if (!other || quiet === 2) return;
      const there = position(track, other.s, other.offset);
      const x = there.x - here.x + sn * behind, z = there.z - here.z - cs * behind;
      row[at.right] = cs * x + sn * z;
      row[at.ahead] = sn * x - cs * z;
      row[at.up] = there.y - here.y;
      row[at.turn] = Math.atan2(Math.sin(other.h - c.h), Math.cos(other.h - c.h));
      row[at.throttle] = clamp(other.throttle ?? 0, 0, 1);
      row[at.gear] = other.gear;
      row[at.speed] = Math.hypot(other.speed, other.lateral ?? 0);
      let use = 0, stones = 0;
      for (const t of other.ride?.tyres ?? []) {
        use = Math.max(use, Math.hypot(other["angle" + t.name] ?? 0, other["slide" + t.name] ?? 0));
        stones = Math.max(stones, loose(t));
      }
      row[at.use] = use;
      row[at.loose] = stones;
      row[at.bang] = other.fire?.size ?? 0;
      row[at.bangAgo] = other.fire?.ago ?? 0;
    });
    return row;
  };
}
