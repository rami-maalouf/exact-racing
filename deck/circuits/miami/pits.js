import * as T from "../../three.js";
import { panel } from "../../armco.js";
import { board } from "../../light.js";
import { local } from "../kit.js";
import { pitBoxes, team } from "../paddock.js";
import { box, pane, plan, steel, teal, white } from "./site.js";

// the long house of the pits between the road and the stadium. the laser points give its line: garages and two floors up to
// 15.4 m, and on the roof a white hall that stands back by seven metres and reaches 20.9 m.

export const umbrella = new T.ConeGeometry(0.62, 1, 8, 1, true);

// a wall of bright shapes, as painters leave them all over this town. it shows nothing in particular.
const mural = (c) => {
  const { width, height } = c.canvas;
  c.fillStyle = "#e9e4d6";
  c.fillRect(0, 0, width, height);
  let seed = 41;
  const dice = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const paints = ["#0f9aa4", "#f2762e", "#f0528c", "#f7c948", "#26356b", "#3fb8a6", "#fdfaf0", "#d9412f"];
  for (let i = 0; i < 46; i++) {
    c.fillStyle = paints[Math.floor(dice() * paints.length)];
    const x = dice() * width, y = dice() * height, r = 20 + dice() * 74, turn = dice() * 6.28;
    c.save();
    c.translate(x, y);
    c.rotate(turn);
    c.beginPath();
    if (i % 3 === 0) c.ellipse(0, 0, r * 1.5, r * 0.34, 0, 0, 6.3);
    else if (i % 3 === 1) c.arc(0, 0, r * 0.8, 0, 2 + dice() * 3);
    else c.moveTo(-r, 0), c.quadraticCurveTo(0, -r * 1.4, r, 0), c.quadraticCurveTo(0, -r * 0.5, -r, 0);
    c.fill();
    c.restore();
  }
};

// the lane: metres from its wall, and the colour up to there.
const bands = [[0.9, 0x55575a], [1.05, 0xe4e4dc], [4.6, 0x3f4144], [4.75, 0xe4e4dc], [8.4, 0x47494c], [8.55, 0xe4e4dc], [13.4, 0x8d8c86]];

function lane({ track, quad, paint, clear }) {
  for (let s = -66; s < 262; s += 4) {
    const ends = [s, s + 4].map((s) => {
      const p = track.at(s),
        foot = p.right.wall + 0.55;
      return (d) => local(p, foot + d, p.bank * foot + 0.02);
    });
    const [p, q] = ends;
    let d = 0;
    for (const [end, colour] of bands) {
      quad(paint(colour), p(d), p(end), q(end), q(d), 0, 0, 1, 1, 900);
      d = end;
    }
    if (s % 20 === 2 || s % 20 === -18) clear({ ...track.at(s), ...p(7) }, 14, 24);
  }
}

export async function pits(ctx, people, ground) {
  const { quad, paint, beam, clear, glass, random, label } = ctx;
  lane(ctx);
  pitBoxes(ctx, 14, 232);
  const here = plan(66.1, 67.1, ground(66, 60), 31.3),
    { at, p } = here;
  const FROM = -146, TO = 148, DEEP = 27.5;
  for (let u = FROM; u < TO; u += 40) clear({ ...p, ...at(u + 20, DEEP / 2, 0) }, 40, DEEP);
  // the body, then the front of the garages, one bay after the other.
  box(ctx, here, [FROM, TO], [0.6, DEEP], [-1, 15.2], 0xc3c2ba, 1400);
  const bays = 49, bay = (TO - FROM) / bays;
  for (let i = 0; i < bays; i++) {
    const u = FROM + (i + 0.5) * bay,
      tint = team[Math.floor(i / 4) % team.length],
      open = i % 4 !== 3;
    box(ctx, here, [u - bay / 2 + 0.45, u + bay / 2 - 0.45], [0.45, 0.6], [0, 4.1], open ? 0x15191c : 0xd9dad5, 700);
    if (open) box(ctx, here, [u - bay / 2 + 0.7, u + bay / 2 - 0.7], [0.3, 0.45], [3.4, 4.1], tint, 460);
    box(ctx, here, [u - bay / 2 - 0.3, u - bay / 2 + 0.3], [-0.3, 0.6], [0, 15.4], 0xe6e6e0, 1100);
    // two floors of glass behind a balcony.
    for (const [low, high] of [[5.9, 9.4], [10.4, 14.2]]) quad(glass, at(u - bay / 2, 0.55, low), at(u + bay / 2, 0.55, low), at(u + bay / 2, 0.55, high), at(u - bay / 2, 0.55, high), 0, 0, 1, 1, 900);
    if (i % 2) continue;
    for (let k = 0; k < 3; k++)
      if (random() < 0.75) people.wait({ ...at(u + (random() - 0.5) * bay, 5.4, 0), h: p.h - Math.PI / 2 }, here.y + 15.45);
  }
  for (const [low, high, out, colour] of [[4.3, 5.8, -0.9, teal], [9.4, 10.4, -0.9, 0xefefeb], [14.2, 15.4, -0.9, 0xefefeb]]) box(ctx, here, [FROM, TO], [out, 0.6], [low, high], colour, 1400);
  for (let u = FROM + 12; u < TO - 10; u += 24) {
    const face = (d, up) => at(u + d, -0.96, up);
    quad(label("MIAMI", "#0f8f98", "#fdfcf8", 6), face(3.9, 4.42), face(-3.9, 4.42), face(-3.9, 5.7), face(3.9, 5.7), 0, 0, 1, 1, 900);
  }
  for (const low of [5.8, 10.4, 15.4]) {
    quad(paint(0x9fb7bb), at(FROM, -0.8, low), at(TO, -0.8, low), at(TO, -0.8, low + 0.95), at(FROM, -0.8, low + 0.95), 0, 0, 1, 1, 520);
    box(ctx, here, [FROM, TO], [-0.88, -0.76], [low + 0.95, low + 1.03], steel, 700);
  }
  // the terrace, and the white hall on it.
  box(ctx, here, [FROM, TO], [0, DEEP], [15.2, 15.42], 0xb9ab97, 1400);
  box(ctx, here, [-114, 133], [8.5, DEEP - 0.5], [15.4, 20.3], pane, 1200);
  box(ctx, here, [-118, 138], [5.6, DEEP], [20.3, 20.95], 0xf1f2ef, 2200);
  for (let u = -116; u <= 137; u += 7.4) beam(at(u, 6, 15.4), at(u, 6, 20.3), 0.3, white, false, 900);
  for (let i = 0; i < 22; i++) {
    // umbrellas on the terrace.
    const u = FROM + 8 + i * 13.2,
      m = at(u, 3.2, 17.9);
    ctx.solid(m, 2.9, 0.5, 2.9, i % 3 ? 0xf4f2ea : teal, 0.6, 0, 0, 620, umbrella);
    beam(at(u, 3.2, 15.4), m, 0.08, steel, false, 300);
  }
  // both ends: a pale wall, and a painted one that looks down the straight to the first corner.
  box(ctx, here, [TO, TO + 14], [2, DEEP - 3], [-1, 12.8], 0xcfc8b8, 1400);
  box(ctx, here, [TO - 0.5, TO + 14.8], [1.2, DEEP - 2.2], [12.8, 13.4], 0xe9e6dc, 1400);
  box(ctx, here, [FROM - 24, FROM], [3, DEEP - 4], [-1, 12.6], 0xcfc8b8, 1400);
  box(ctx, here, [FROM - 24.8, FROM + 0.5], [2.2, DEEP - 3.2], [12.6, 13.2], 0xe9e6dc, 1400);
  const painted = board({ map: panel(1024, 512, mural), side: T.DoubleSide });
  quad(painted, at(TO + 14.06, 22, 1.2), at(TO + 14.06, 4, 1.2), at(TO + 14.06, 4, 11.4), at(TO + 14.06, 22, 11.4), 0, 0, 1, 1, 1100);
  quad(painted, at(FROM - 24.06, 5, 1.2), at(FROM - 24.06, 21, 1.2), at(FROM - 24.06, 21, 11.4), at(FROM - 24.06, 5, 11.4), 0, 0, 1, 1, 1100);
  await ctx.turn();
}
