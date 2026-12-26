import { loadCrowd } from "../../crowd.js";
import { flora, loadFlora } from "../../flora.js";
import { nearest } from "../../lap.js";
import { blocks } from "../blocks.js";
import { picture, shape } from "../land.js";
import { ground } from "./ground.js";
import { sea } from "./sea.js";
import { garages, stand } from "./stands.js";
import { TUNNEL, footing, street, tunnel as tube } from "./tunnel.js";
export { signals } from "./signals.js";
export { TUNNEL as tunnel, street };
import { yachts } from "./yachts.js";

// monaco: the town of the survey, its port and its boats.
export async function load({ key }) {
  const [head, near, far, plants, bodies] = await Promise.all([
    shape(key),
    picture(key + "-near.webp"),
    picture(key + "-far.webp"),
    loadFlora(new URL("../../aurelia/", import.meta.url)),
    loadCrowd(),
  ]);
  return { ...head, pictures: { near, far }, plants, bodies };
}

const text = (bytes) => JSON.parse(new TextDecoder().decode(bytes));

// a row is [style, tone, flags, foot, top, x, z, ...] in tenths of a metre.
const tones = [[238, 228, 206], [244, 240, 230], [234, 218, 190], [238, 220, 202], [228, 200, 178], [246, 243, 236], [222, 216, 206], [240, 232, 204]];
const house = (styles, road) => ([style, tone, flags, base, top, ...ring]) => ({
  plan: Array.from({ length: ring.length / 2 }, (_, i) => [ring[2 * i] / 10, ring[2 * i + 1] / 10]),
  base: base / 10,
  top: top / 10,
  style: styles[style],
  tone: tones[tone % tones.length],
  shops: !!(flags & 1),
  detail: !!(flags & 2),
  far: !road.some((p) => Math.hypot(p.x - ring[0] / 10, p.z - ring[1] / 10) < 180),
});

// the laser knows where a tree stands and how tall it is, but not its kind. palms line the port, and pines and oaks the hill.
function* grove(bytes, names, high, points) {
  const rows = new Int16Array(bytes.slice().buffer),
    beside = nearest(points);
  for (let i = 0; i < rows.length; i += 5) {
    const [x, z, y, tall] = [rows[i], rows[i + 1], rows[i + 2], rows[i + 3]].map((v) => v / 10);
    const p = points[beside(x, z)],
      away = Math.hypot(p.x - x, p.z - z);
    // a low crown would hang through the fence, which stands 5 m from the middle of the road.
    if (tall < 8 && away < 5.4 + 0.6 * tall) continue;
    const luck = Math.abs(Math.sin(x * 12.99 + z * 78.23) * 43758.5) % 1;
    const kind =
      tall < 2.6 ? (luck < 0.5 ? "bush" : "oleander")
      : y < 14 && tall > 4 && tall < 14 ? (luck < 0.75 ? "palm" : "umbrella-tall")
      : tall < 6 ? (luck < 0.4 ? "olive" : luck < 0.7 ? "oak" : "bush")
      : luck < 0.45 ? "oak" : luck < 0.62 ? "umbrella" : luck < 0.87 ? "umbrella-tall" : "cypress";
    // beside the road the ground is known at every 3 m, and no trunk may end above it.
    yield [x, away < 44 ? Math.min(y, high(x, z)) - 0.4 : y - 0.1, z, tall, names.indexOf(kind), luck < 0.5 ? 1 : -1, 0];
  }
}

export async function build(ctx, land) {
  const { scene, turn } = ctx, { parts, pictures, near, styles } = land;
  const { width, height } = pictures.near.image;
  // the strip beside the road takes its colour from the same picture.
  ctx.land = { pictures, near: [near[0], near[1], 1 / width / near[2]] };
  const high = ground(ctx, land);
  tube(ctx);
  await turn();
  const time = await sea(ctx);
  await turn();
  yachts(ctx);
  await turn();
  const houses = [...text(parts.houses).map(house(styles, ctx.track.points.filter((_, i) => i % 10 === 0))), ...garages(ctx), footing(ctx)];
  // large squares, because each square that the eye sees is a draw of its own.
  await blocks(ctx, houses, { range: 0, size: 600, roofs: { map: pictures.near, box: near } });
  await turn();
  const grow = await flora(scene, land.plants, [...grove(parts.trees, Object.keys(land.plants.kinds), high, ctx.track.points)], turn);
  await turn();
  const watch = await stand(ctx, land.bodies, high);
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  return (seconds, { position }) => {
    time.value = calm.matches ? seconds * 0.15 : seconds;
    grow(position);
    watch(seconds, position);
  };
}
