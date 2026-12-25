import * as T from "../../three.js";
import { local } from "../kit.js";

// the clubhouse between luffield and the old pits: two storeys of glass, a deck on the roof and white sails over it. the laser
// survey gives its place, its size and its height. the storeys and the sails are an estimate from photographs of 2026.
const slab = 0xc3c6c4,
  steel = 0x8f979a,
  green = 0x3d5552;

export function clubhouse(ctx, people, ground, [x, z, h, length, depth, , ...rest]) {
  const { block, facade, glass, clear, beam, quad, flags, random } = ctx;
  const p = { x, z, h, y: ground(x, z) },
    top = Math.max(...rest.slice(0, 4)),
    deck = top - 3.9,
    storey = deck / 2;
  clear(p, depth + 4, length + 4);
  block(p, 0, 0, -3, depth - 0.7, 3 + deck, length - 0.7, green, 0, 1000);
  for (const y of [storey - 0.3, deck - 0.4]) block(p, 0, 0, y, depth + 2, 0.75, length + 2, slab, 0, 1000);
  for (const y of [0.2, storey + 0.5]) {
    const high = storey - (y < 1 ? 0.55 : 0.95);
    for (const side of [-1, 1]) {
      facade(p, side * (depth / 2), 0, y, length, high, glass);
      facade({ ...p, h: h + Math.PI / 2 }, side * (length / 2), 0, y, depth, high, glass);
      for (let a = -length / 2; a <= length / 2 + 0.1; a += length / 12) block(p, side * (depth / 2 + 0.06), a, y, 0.08, high, 0.1, steel, 0, 420);
      for (let d = -depth / 2; d <= depth / 2 + 0.1; d += depth / 9) block(p, d, side * (length / 2 + 0.06), y, 0.1, high, 0.08, steel, 0, 420);
    }
  }
  // the rails of the balcony and of the deck.
  for (const y of [storey + 0.45, deck + 0.35])
    for (const rail of [0.45, 0.75, 1.05]) {
      for (const side of [-1, 1]) {
        block(p, side * (depth / 2 + 0.92), 0, y + rail, 0.05, 0.05, length + 1.9, steel, 0, 420);
        block(p, 0, side * (length / 2 + 0.92), y + rail, depth + 1.9, 0.05, 0.05, steel, 0, 420);
      }
    }
  // the sails: a row of humps along the building, lower at both edges.
  // light comes through the cloth.
  const cloth = new T.MeshStandardMaterial({ color: 0xd9dbdc, emissive: 0x74767c, roughness: 0.8, side: T.DoubleSide });
  const humps = 6,
    wide = depth / 2 + 1.8,
    long = length / 2 + 2.2;
  const sail = (u, v) => {
    const hump = Math.abs(Math.sin(Math.PI * u * humps)) ** 0.6;
    return local(p, wide * v, top - 1.35 + 0.75 * hump + 0.6 * (1 - v * v) - 0.35 * v ** 4 * (1 - hump), long * (2 * u - 1));
  };
  const steps = humps * 8;
  for (let i = 0; i < steps; i++)
    for (let k = -3; k < 3; k++)
      quad(cloth, sail(i / steps, k / 3), sail((i + 1) / steps, k / 3), sail((i + 1) / steps, (k + 1) / 3), sail(i / steps, (k + 1) / 3), 0, 0, 1, 1, 1000);
  for (let i = 0; i <= humps; i++)
    for (const v of [-0.72, 0.72]) {
      const foot = local(p, wide * v, deck, long * 0.94 * ((2 * i) / humps - 1)),
        head = sail(Math.min(1, Math.max(0, i / humps)), v);
      beam(foot, new T.Vector3(foot.x, head.y, foot.z), 0.14, steel, true, 520);
    }
  // members and their guests at the rail.
  for (const side of [-1, 1])
    for (let a = 0.8 - length / 2; a < length / 2; a += 0.62) {
      if (random() < 0.3) continue;
      const q = local(p, side * (depth / 2 + 0.45 - random() * 0.9), 0, a);
      people.wait({ x: q.x, z: q.z, h: side > 0 ? h : h + Math.PI }, p.y + deck + 0.35);
    }
  flags.hoist({ ...local(p, 0, top - 0.6, 0), h: 0 }, 5.2, 1.9, "britain");
}
