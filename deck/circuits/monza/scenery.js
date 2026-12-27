import { crowd, loadCrowd } from "../../crowd.js";
import { loadFlora } from "../../flora.js";
import { local } from "../kit.js";
import { loadLand } from "../land.js";
import { landscape } from "../landscape.js";
import { audience } from "../people.js";
import { marshalPosts, screens } from "../support.js";
import { alps } from "./alps.js";
import { buildings } from "./buildings.js";
import { ovalRoad } from "./oval-road.js";
import { painting } from "./paint.js";
import { seating } from "./stands.js";

// monza: a fast road between the old trees of a royal park, and the steep bends of the old oval beside it.
export const load = ({ key }, turn) =>
  Promise.all([loadLand(key, turn), loadFlora(new URL("../../forest/", import.meta.url)), loadCrowd()]);

const signs = {
  text: "MONZA",
  start: 347,
  banner: ["#f1f2ef", "#1b2534"],
  palette: (label) => [
    label("MONZA", "#1b2534", "#f9f8f6", 10, true),
    label("EXACT  RACING", "#ab1b21", "#fffaf3", 9),
    label("B  R  I  A  N  Z  A", "#0f5134", "#f6f3e4", 9),
    label("V   E   L   A     SPORT", "#f5f4e1", "#192030", 9),
    label("Buon viaggio", "#1a4a86", "#faf6df", 9),
  ],
  // the wide beam over the grid and the one after turn 3, both read from the picture from the air.
  bridges: [[5773, 1], [2001, 4]],
  approaches: [[912, -1, 200], [2134, -1, 150], [2570, -1, 100], [2850, 1, 100], [3932, -1, 200], [5112, -1, 200]],
  // boards on the rails: from, to, side, and which of the five signs.
  followWall: true,
  panels: [
    [-90, 348, 1, 1], [170, 430, -1, 0], [500, 656, -1, 2], [690, 890, -1, 3], [830, 900, 1, 4], [1022, 1130, -1, 1],
    [1160, 1300, -1, 0], [1360, 1540, -1, 2], [1600, 1890, -1, 4], [2020, 2110, 1, 1], [2222, 2300, -1, 3], [2350, 2480, -1, 0],
    [2510, 2590, -1, 1], [2610, 2760, -1, 2], [2880, 3010, -1, 4], [3250, 3390, 1, 1], [3650, 3790, -1, 3], [3850, 3930, 1, 0],
    [3946, 3980, -1, 1], [4110, 4210, -1, 2], [4250, 4390, 1, 4], [4450, 4680, -1, 1], [4760, 4860, 1, 0], [4880, 5110, -1, 3],
    [5134, 5190, -1, 1], [5200, 5250, -1, 0], [5260, 5320, -1, 2], [5400, 5480, -1, 4], [5590, 5690, -1, 1],
  ],
};

// the posts of the marshals from the map of the circuit for 2026. less than nothing is on the left.
const posts = [
  [316, 0], [-910, 1], [1008, 2], [-1620, 3], [2154, 4], [-2182, 5], [-2606, 6], [-2898, 7], [3964, 8], [-4084, 9], [4194, 10],
  [-5124, 11], [-448, "0.1"], [-568, "0.2"], [584, "0.3"], [-684, "0.4"], [826, "0.5"], [-1098, "2.1"], [1150, "2.2"],
  [1292, "2.3"], [-1368, "2.4"], [1638, "3.1"], [1834, "3.2"], [2034, "3.3"], [2434, "5.1"], [2518, "6.1"], [2718, "6.2"],
  [2978, "7.1"], [3126, "7.2"], [3374, "7.4"], [3512, "7.5"], [-3650, "7.7"], [3842, "8.1"], [-4182, "10.1"], [4392, "10.2"],
  [4564, "10.3"], [4712, "10.4"], [4900, "10.5"], [5064, "11.1"], [5224, "11.3"], [-5426, "11.5"], [5580, "11.6"],
];

// who has no seat stands on the grass of the park, on the long green stretches of the map for the spectators: from, to, side,
// and how far behind the barrier. they stand in the shade between the old trees, but not in a trunk or in a bush.
const slopes = [
  [640, 815, -1, 3, 16, -0.8], [1110, 1330, -1, 3, 14, -0.8], [1130, 1380, 1, 3, 16, -0.8], [1560, 1990, 1, 3, 16, -0.8], [2240, 2560, 1, 3, 16, -0.8],
  [2640, 2830, 1, 3, 16, -0.8], [2950, 3400, 1, 3, 18, -0.8], [3470, 3590, 1, 3, 18, -0.8], [3625, 3860, 1, 3, 18, -0.8], [4745, 4850, -1, 3, 14, -0.8],
];

// the survey counts every top. one old oak has many of them, so where several stand together only the highest one stays.
function thinned(survey) {
  const cell = 8,
    kept = new Map(),
    gone = new Set();
  for (const plant of survey) if (Math.floor(plant[4]) === 11) plant[6] = Math.max(plant[6], 0.8);
  for (const tree of survey.filter((t) => t[3] > 15).sort((a, b) => b[3] - a[3])) {
    const [i, j] = [Math.floor(tree[0] / cell), Math.floor(tree[2] / cell)],
      room = Math.min(0.2 * tree[3], cell);
    let free = true;
    for (let u = i - 1; u <= i + 1; u++)
      for (let v = j - 1; v <= j + 1; v++)
        for (const [x, z] of kept.get(u * 65536 + v) ?? []) if (Math.hypot(x - tree[0], z - tree[2]) < room) free = false;
    if (!free) {
      gone.add(tree);
      continue;
    }
    const key = i * 65536 + j;
    if (!kept.has(key)) kept.set(key, []);
    kept.get(key).push([tree[0], tree[2]]);
  }
  return survey.filter((tree) => !gone.has(tree));
}

// where people stand nobody lets bushes grow: the grass below the old trees is free of them, so a driver sees the crowd.
function mown(plants, track) {
  const free = new Set();
  for (const [from, to, side, , outer] of slopes)
    for (let s = from; s < to; s += 1.5) {
      const p = track.at(s),
        wall = side < 0 ? p.left.wall : p.right.wall;
      for (let k = 0; k < outer + 2; k += 1.5) {
        const { x, z } = local(p, side * (wall + k));
        free.add(Math.floor(x / 2) * 65536 + Math.floor(z / 2));
      }
    }
  return plants.filter(([x, , z, tall, kind]) => (tall > 7 && Math.floor(kind) < 10) || !free.has(Math.floor(x / 2) * 65536 + Math.floor(z / 2)));
}

// half the width of a birch, a beech, a maple, a hazel and a fern below the top of a fence, as a share of the height.
const spread = { 6: 0.26, 7: 0.26, 9: 0.33, 10: 0.64, 11: 1 };

// the survey knows the top of a plant, not its width. where the low branches would hang through the fence and over the
// boards, the plant stands farther behind the wall.
function apart(trees, track, ground) {
  const cell = 10,
    walls = new Map(),
    key = (x, z) => Math.floor(x / cell) * 65536 + Math.floor(z / cell);
  for (let s = 0; s < track.length; s += 2) {
    const p = track.at(s);
    for (const [side, { wall }] of [
      [-1, p.left],
      [1, p.right],
    ]) {
      const [u, v] = [side * Math.cos(p.h), side * Math.sin(p.h)],
        [x, z] = [p.x + u * wall, p.z + v * wall];
      for (const i of [-cell, 0, cell])
        for (const j of [-cell, 0, cell]) {
          const at = key(x + i, z + j);
          if (!walls.has(at)) walls.set(at, []);
          walls.get(at).push([x, z, u, v]);
        }
    }
  }
  for (const tree of trees) {
    const [x, , z, tall, kind] = tree;
    // how far it stands behind the nearest wall, and the way out from there.
    let [least, gap, out] = [cell, cell];
    for (const [a, b, u, v] of walls.get(key(x, z)) ?? []) {
      const far = Math.hypot(x - a, z - b);
      if (far < least) [least, gap, out] = [far, (x - a) * u + (z - b) * v, [u, v]];
    }
    const more = spread[Math.floor(kind)] * Math.min(tall, 13) + 0.3 - gap;
    if (!(more > 0)) continue;
    [tree[0], tree[2]] = [x + out[0] * more, z + out[1] * more];
    tree[1] += ground(tree[0], tree[2]) - ground(x, z);
  }
  return trees;
}

export async function build(ctx, [land, forest, bodies]) {
  const { scene, track, turn } = ctx;
  const few = thinned(land.trees);
  await turn();
  land.trees = apart(mown(few, track), track, land.ground);
  await turn();
  // at the end of the summer the oaks and hornbeams of the park are a deep green.
  Object.assign(ctx, { land, forest, signs, coat: painting(track), leaves: [0.8, 0.84, 1.7] });
  const people = audience(ctx, bodies);
  let watched;
  alps(scene);
  const show = await landscape(ctx, async (ground) => {
    const palette = signs.palette(ctx.label);
    await seating(ctx, people, ground, palette);
    await turn();
    ovalRoad(ctx, ground);
    await turn();
    buildings(ctx, people, ground, palette);
    await turn();
    marshalPosts(ctx, ground, posts);
    const full = new Set();
    for (const [i, [x, , z, tall, kind]] of land.trees.entries()) {
      if (i % 4000 === 0) await turn();
      const reach = Math.floor(kind) === 10 ? 0.35 * tall : 0.7;
      for (let u = Math.floor(x - reach); u <= x + reach; u++) for (let v = Math.floor(z - reach); v <= z + reach; v++) full.add(u * 65536 + v);
    }
    for (const slope of slopes) {
      const places = people.slope(slope, ground, (x, z) => full.has(Math.floor(x) * 65536 + Math.floor(z)));
      for (let i = 12; i < places.length; i += 60) ctx.flags.hoist({ ...places[i], h: 0 }, 3.2 + ctx.random(), 1.1, "italy");
      await turn();
    }
    // large screens behind the barrier. a photograph of 2026 shows the one opposite the stands on the old oval, the other places are a guess.
    const beside = (s, side, lean) => {
      const p = track.at(s),
        { x, z } = local(p, side);
      return [x, z, p.h + Math.sign(side) * lean];
    };
    watched = screens(ctx, ground, [beside(812, -25, 1.25), beside(1160, 26, 1.2), beside(2306, 30, 1.2), beside(5010, 40, 1.3), beside(455, -34, 1.2)]);
    await turn();
  });
  const watch = await crowd(scene, bodies, people.rows.splice(0), turn, people.tops);
  return (time, camera, state) => {
    show(camera);
    watch(time, camera.position);
    watched(state);
  };
}
