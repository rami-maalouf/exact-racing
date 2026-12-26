import * as T from "../../three.js";
import { hall } from "../support.js";

// the park beside the last corner, read from the picture from the air: the large wheel, a railway on legs and halls.
// places are in metres on the map of the game.
const white = 0xeceeec,
  red = 0xc4262b,
  steel = 0x8b959b;

// fifty metres from side to side. it stands on red legs, and its boxes hang between two rims.
function wheel(ctx, ground) {
  const { beam, solid, block, clear } = ctx;
  const foot = { x: 21, z: -112.5, h: Math.atan2(0.62, -0.78) };
  foot.y = ground(foot.x, foot.z);
  clear(foot, 24, 58);
  const hub = 27.5,
    boxes = 32,
    tones = [0xd63a35, 0xf0c12f, 0x2f73c0, 0x37a06b, 0xf0f0ec, 0xe8822c];
  const at = (r, turn, out) =>
    new T.Vector3(
      foot.x + 0.62 * r * Math.cos(turn) + 0.78 * out,
      foot.y + hub + r * Math.sin(turn),
      foot.z + 0.78 * r * Math.cos(turn) - 0.62 * out,
    );
  for (let i = 0; i < boxes; i++) {
    const a = (i / boxes) * 2 * Math.PI,
      b = ((i + 1) / boxes) * 2 * Math.PI;
    for (const out of [-1.45, 1.45]) {
      beam(at(24.6, a, out), at(24.6, b, out), 0.34, white, true, 2400);
      beam(at(21.8, a, out), at(21.8, b, out), 0.24, white, true, 2400);
      beam(at(21.8, a, out), at(24.6, b, out), 0.13, white, false, 1100);
      beam(at(1.4, a, out * 1.5), at(24.6, a, out), 0.15, white, false, 2400);
    }
    beam(at(24.6, a, -1.45), at(24.6, a, 1.45), 0.2, white, false, 1100);
    const box = at(24.8, a, 0);
    box.y -= 1.2;
    solid(box, 2, 2.1, 1.9, tones[i % tones.length], foot.h, 0, 0, 2400);
    box.y += 0.25;
    solid(box, 2.05, 0.95, 1.95, 0x2b3b48, foot.h, 0, 0, 1100);
  }
  beam(at(0, 0, -5.2), at(0, 0, 5.2), 2.6, white, true, 2400);
  for (const out of [-1, 1]) {
    const top = at(0, 0, out * 4.4);
    const feet = [-14, 14].map((r) => at(0, 0, out * 11).add(new T.Vector3(0.62 * r, -hub - 1, 0.78 * r)));
    for (const leg of feet) beam(leg, top, 1.05, red, true, 2400);
    // three braces tie the legs of one side together.
    for (const t of [0.22, 0.45, 0.68]) beam(feet[0].clone().lerp(top, t), feet[1].clone().lerp(top, t), 0.55, red, true, 1500);
    beam(feet[0].clone().lerp(top, 0.22), feet[1].clone().lerp(top, 0.45), 0.4, red, true, 1100);
    beam(feet[1].clone().lerp(top, 0.22), feet[0].clone().lerp(top, 0.45), 0.4, red, true, 1100);
  }
  for (const r of [-14, 14]) {
    const ends = [-11, 11].map((out) => at(0, 0, out).add(new T.Vector3(0.62 * r, -hub + 3.4, 0.78 * r)));
    beam(ends[0], ends[1], 0.55, red, true, 1500);
  }
  // the platform and the red house below it.
  block(foot, 0, 0, -2, 10, 4.6, 26, 0xd9d6cc, 0, 1200);
  block(foot, 13, -4, -2, 10, 6.4, 12, 0xa34a3c, 0, 1200);
}

// a small railway on legs, with its loops beside the end of the straight.
function railway(ctx, ground) {
  const { beam, clear } = ctx;
  const middle = { x: 33, z: -56 };
  clear({ ...middle, h: 0 }, 56, 40);
  const path = new T.CatmullRomCurve3(
    [
      [14, 3, -62], [18, 9, -72], [30, 13, -76], [38, 8, -70], [34, 4, -60], [24, 6, -56], [18, 10, -48], [26, 12, -40],
      [40, 7, -44], [52, 10, -50], [60, 6, -56], [54, 3, -62], [44, 6, -58], [36, 9, -50], [28, 5, -46], [18, 4, -54],
    ].map(([x, y, z]) => new T.Vector3(x, ground(x, z) + y, z)),
    true,
  );
  const steps = 110,
    up = new T.Vector3(0, 1, 0);
  const rail = Array.from({ length: steps + 1 }, (_, i) => {
    const v = path.getPointAt(i / steps),
      side = path.getTangentAt(i / steps).cross(up).normalize().multiplyScalar(0.55);
    return { v, a: v.clone().add(side), b: v.clone().sub(side) };
  });
  for (let i = 0; i < steps; i++) {
    const [p, q] = [rail[i], rail[i + 1]];
    beam(p.a, q.a, 0.16, white, false, 700);
    beam(p.b, q.b, 0.16, white, false, 700);
    beam(p.a, p.b, 0.1, steel, false, 360);
    if (i % 4 === 0) beam(new T.Vector3(p.v.x, ground(p.v.x, p.v.z) - 1, p.v.z), p.v, 0.32, steel, true, 700);
  }
}

export function park(ctx, ground) {
  const { block } = ctx;
  wheel(ctx, ground);
  railway(ctx, ground);
  hall(ctx, ground, 71.3, -89.9, 0.7, 31, 36, 9);
  hall(ctx, ground, 94.4, -135.5, 0.7, 22, 16, 6);
  hall(ctx, ground, 136.3, -38.8, 0.12, 24, 13, 7);
  hall(ctx, ground, -20.3, -101.7, 2.35, 22, 12, 5.5);
  // the low white stand with a blue front, behind the end of the last corner.
  const p = { x: -61.6, z: -148.5, y: ground(-61.6, -148.5), h: 2.05 };
  block(p, 0, 0, -1, 9, 5, 20, white, 0, 700);
  block(p, 4.9, 0, -1, 0.5, 2.6, 21, 0x2f8fd0, 0, 700);
}
