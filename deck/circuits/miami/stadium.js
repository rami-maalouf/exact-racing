import * as T from "../../three.js";
import { box, concrete, ink, pane, plan, steel, teal, white } from "./site.js";

// the stadium in the middle of the lap: a bowl for a whole city, and over it a white roof with a square hole that hangs from
// four masts. the laser points give the roof, the hole, the masts and the rows of seats. the bands of the walls are drawn
// after photographs.
const HU = 136.6, HV = 123.5; // half the size of the roof
const EDGE = 48.5, RIM = 51; // its height outside and at the hole
const LATE = 1500;

export function stadium(ctx, ground) {
  const { quad, paint, beam, solid, clear, random } = ctx;
  const here = plan(-16.7, 208.5, ground(-75, 20), 31.3),
    { at, p } = here;
  const sheet = (color, a, b, c, d, range = LATE) => quad(paint(color), a, b, c, d, 0, 0, 1, 1, range);
  clear(p, 2 * HU - 20, 2 * HV - 20);

  // four sides of a ring between two frames, each of them half its length, half its width and its height.
  const ring = (color, [a, b, y], [c, d, w], range) => {
    const corners = (u, v, up) => [at(-u, -v, up), at(u, -v, up), at(u, v, up), at(-u, v, up)];
    const [lower, upper] = [corners(a, b, y), corners(c, d, w)];
    for (let i = 0; i < 4; i++) sheet(color, lower[i], lower[(i + 1) % 4], upper[(i + 1) % 4], upper[i], range);
  };
  ring(0xf1f2ef, [HU, HV, EDGE], [67, 40, RIM]);
  ring(0xe3e5e2, [HU, HV, EDGE - 1.5], [HU, HV, EDGE]);
  ring(0xaeb4b5, [HU, HV, EDGE - 1.5], [67, 40, RIM - 5.5]);
  ring(0xd6d9d7, [67, 40, RIM - 5.5], [67, 40, RIM]);
  // the steel below the roof.
  for (let u = -126; u <= 126; u += 14)
    for (const s of [-1, 1]) beam(at(u, s * (HV - 2), EDGE - 2.4), at(u * 0.8, s * 62, RIM - 6.6), 0.7, white, false, 800);
  for (let v = -112; v <= 112; v += 14)
    for (const s of [-1, 1]) beam(at(s * (HU - 2), v, EDGE - 2.4), at(s * 86, v * 0.6, RIM - 6.6), 0.7, white, false, 800);

  // the bowl seen from outside: the raking underside of the upper seats, and the seats themselves inside of it.
  ring(0xa9aca8, [92, 78, 21.5], [116, 102, 41.5]);
  ring(0xd9dbd7, [116, 102, 41.5], [116, 102, 43.8]);
  ring(0x11858d, [82, 60, 22], [115, 101, 43.6]);
  ring(0x11858d, [62, 36, 1.4], [92, 70, 20]);
  sheet(0x3f7a35, at(-60, -34, 0.15), at(60, -34, 0.15), at(60, 34, 0.15), at(-60, 34, 0.15));
  for (let i = 0; i <= 26; i++) {
    const t = i / 13 - 1;
    for (const s of [-1, 1]) beam(at(t * 92, s * 78.4, 21.5), at(t * 116, s * 102.4, 41.5), 0.9, concrete, false, 900);
    if (i % 2 === 0) for (const s of [-1, 1]) beam(at(s * 92.4, t * 78, 21.5), at(s * 116.4, t * 102, 41.5), 0.9, concrete, false, 900);
  }
  // white columns carry the edge of the upper seats and the roof.
  for (const s of [-1, 1]) {
    for (let u = -108; u <= 108; u += 24) beam(at(u, s * 104, 2), at(u, s * 112, EDGE - 2), 0.8, white, true, 1100);
    for (let v = -88; v <= 88; v += 22) beam(at(s * 118, v, 2), at(s * 124, v, EDGE - 2), 0.8, white, true, 1100);
  }

  // the walls: floors of dark glass between bands of concrete. the two long sides bend outwards.
  const outline = [];
  const bulge = (u) => 101 + (Math.abs(u) < 74 ? 20 * Math.cos((Math.PI * u) / 148) : 0);
  for (let u = -112; u < 112; u += 8) outline.push([u, -bulge(u + 0.001)]);
  for (let v = -96; v < 96; v += 12) outline.push([112, v]);
  for (let u = 112; u > -112; u -= 8) outline.push([u, bulge(u)]);
  for (let v = 96; v > -96; v -= 12) outline.push([-112, v]);
  const floors = [[0, 4.6, 0x77807f], [4.6, 5.6, 0xdadbd6], [5.6, 9.6, pane], [9.6, 10.9, 0xdadbd6], [10.9, 14.6, 0x3a474c], [14.6, 15.9, teal], [15.9, 19.8, pane], [19.8, 21.5, 0xdadbd6]];
  outline.forEach(([u, v], i) => {
    const [r, s] = outline[(i + 1) % outline.length];
    for (const [low, high, color] of floors) sheet(color, at(u, v, low), at(r, s, low), at(r, s, high), at(u, v, high), 1100);
    // a fin on every joint, and the roof of the last floor.
    solid(at(u, v, 10.7), 0.7, 21.4, 0.7, 0xd3d5d0, here.turn, 0, 0, 640);
    sheet(0x9b9e9a, at(u, v, 21.5), at(r, s, 21.5), at(r * 0.72, s * 0.62, 21.5), at(u * 0.72, v * 0.62, 21.5));
  });

  // the ramps for the people wind up at the four corners.
  const drum = new T.CylinderGeometry(1, 1, 1, 28, 1, true);
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      const spot = (y) => at(a * 96, b * 113, y);
      for (let k = 0; k < 5; k++) {
        solid(spot(2.6 + k * 4.2), 28, 1.5, 28, 0xd3d5d0, 0, 0.035, 0.02, 1100, drum);
        solid(spot(4.6 + k * 4.2), 24, 2.8, 24, 0x3a4347, 0, 0, 0, 1100, drum);
      }
    }

  // the masts, thin at both ends, and the ropes that hold the roof.
  const spire = new T.LatheGeometry([[0.6, 0], [0.6, 0.45], [0.95, 0.6], [1, 0.7], [0.8, 0.84], [0.16, 1]].map(([r, y]) => new T.Vector2(r, y - 0.5)), 8);
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      const foot = [a * 94, b * 81.5],
        top = at(...foot, 107.6);
      solid(at(...foot, 53.8), 1.75, 107.6, 1.75, 0xf7f8f6, 0, 0, 0, 4000, spire);
      solid(at(...foot, 92), 3.4, 0.4, 3.4, white, 0, 0, 0, 2400, drum);
      for (const [u, v] of [[130, 76], [86, 118], [128, 116], [66, 42], [112, 42], [66, 76], [40, 100], [128, 20]]) {
        const end = at(a * u, b * v, T.MathUtils.lerp(EDGE, RIM, Math.max(0, Math.min(1, (HU - u) / 70))));
        beam(end, top.clone().lerp(at(...foot, 53), 0.08), 0.2, 0xdfe3e4, false, 1800);
      }
    }

  // screens and the name of the race on the outside of the upper seats.
  for (const s of [-1, 1]) {
    const face = (u, up) => at(u * s, s * (up > 30 ? 116 : 111), up);
    for (const u of [-60, 60]) quad(ctx.label("MIAMI", "#0f8f98", "#fdfcf8", 5), face(u - 17, 28), face(u + 17, 28), face(u + 17, 34.8), face(u - 17, 34.8), 0, 0, 1, 1, 1100);
    const side = (v, up) => at(s * (up > 30 ? 131 : 126), v * -s, up);
    quad(ctx.label("MIAMI", "#0f8f98", "#fdfcf8", 5), side(-17, 28), side(17, 28), side(17, 34.8), side(-17, 34.8), 0, 0, 1, 1, 1100);
  }
  // small rooms and stairs at its foot, from the laser points.
  for (const [x, z, turn, w, d, high] of [[161.9, 189, 122, 28.9, 7.3, 5], [-84.1, 52.4, 121, 16.7, 4.3, 5], [-198, 228, 121, 30, 9, 5], [38, 389, 31, 30, 9, 5]]) {
    const spot = plan(x, z, ground(x, z), turn);
    clear(spot.p, w, d);
    box(ctx, spot, [-w / 2, w / 2], [-d / 2, d / 2], [0, high * 0.8], 0xd7d9d4, 600);
    box(ctx, spot, [-w / 2 - 0.4, w / 2 + 0.4], [-d / 2 - 0.4, d / 2 + 0.4], [high * 0.8, high * 0.8 + 0.4], random() < 0.5 ? teal : steel, 600);
    box(ctx, spot, [-w / 2 + 1, w / 2 - 1], [-d / 2 - 0.05, d / 2 + 0.05], [1, high * 0.65], ink, 420);
  }
}
