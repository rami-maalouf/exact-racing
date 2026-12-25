import { crowd, loadCrowd } from "../../crowd.js";
import { loadFlora } from "../../flora.js";
import { loadLand } from "../land.js";
import { landscape } from "../landscape.js";
import { panels } from "../marshalling.js";
import { audience } from "../people.js";
import { marshalPosts, screens } from "../support.js";
import { horizon, loadCity } from "./horizon.js";
import { island } from "./island.js";
import { pits } from "./pits.js";
import { loadRiver, river } from "./river.js";
import { seating } from "./stands.js";

// the long island in the river: water on both sides, tall trees over the walls and the city behind the harbour.
export const load = ({ key }, turn) =>
  Promise.all([loadLand(key, turn), loadFlora(new URL("../../forest/", import.meta.url)), loadRiver(), loadCrowd(), loadCity()]);

// the survey counts every top. one old poplar has many of them, so of the tallest trees only the highest one stays where
// several stand together. none is higher than 27 m, and a birch does not get that tall: it becomes a beech. what is
// higher than 38 m is a mast, and the tops inside the round lattice are its bars.
function thinned(survey) {
  const cell = 8,
    kept = new Map(),
    gone = new Set();
  const trees = survey.filter(([x, , z, tall]) => tall < 38 && Math.hypot(x + 680.6, z + 1555.4) > 39);
  // the ferns behind the walls stand below the trees, so the sun reaches only their tips.
  for (const plant of trees) if (Math.floor(plant[4]) === 11) plant[6] = Math.max(plant[6], 0.85);
  for (const tree of trees.filter((t) => t[3] > 18).sort((a, b) => b[3] - a[3])) {
    const [i, j] = [Math.floor(tree[0] / cell), Math.floor(tree[2] / cell)],
      room = Math.min(0.24 * tree[3], cell);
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
    tree[3] = Math.min(tree[3], 27);
    if (Math.floor(tree[4]) === 6) tree[4] += 2;
  }
  return trees.filter((tree) => !gone.has(tree));
}

// half the width of a birch, a beech, a maple and a hazel below the top of a fence, as a share of the height.
const spread = { 6: 0.26, 7: 0.26, 9: 0.33, 10: 0.64 };

// the survey knows the top of a plant, not its width. where the low branches would hang through the fence and over the
// boards, the plant stands farther behind the wall. between two walls it is only as large as its place.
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
  // how far a place lies behind the nearest wall, and the way out from there.
  const behind = (x, z) => {
    let [least, gap, out] = [cell, cell];
    for (const [a, b, u, v] of walls.get(key(x, z)) ?? []) {
      const far = Math.hypot(x - a, z - b);
      if (far < least) [least, gap, out] = [far, (x - a) * u + (z - b) * v, [u, v]];
    }
    return { gap, out };
  };
  for (const tree of trees) {
    const share = spread[Math.floor(tree[4])],
      need = share * Math.min(tree[3], 13) + 0.3,
      { gap, out } = behind(tree[0], tree[2]);
    if (!(gap < need)) continue;
    const [x, z] = [tree[0] + out[0] * (need - gap), tree[2] + out[1] * (need - gap)],
      room = behind(x, z).gap;
    tree[1] += ground(x, z) - ground(tree[0], tree[2]);
    [tree[0], tree[2]] = [x, z];
    if (room < need - 0.3) tree[3] = Math.max(0.5, room - 0.3) / share;
  }
  return trees;
}

export async function build(ctx, [land, forest, levels, bodies, blocks]) {
  const { scene, turn } = ctx;
  land.trees = apart(thinned(land.trees), ctx.track, land.ground);
  // in june the crowns of the island are a calm, deep green. the mean of photographs is (82, 100, 53).
  Object.assign(ctx, { land, forest, leaves: [0.84, 0.88, 1.9] });
  ctx.signs = {
    text: "MONTREAL",
    start: 8,
    palette: (label) => [
      label("MONTREAL", "#1b2534", "#f9f8f6", 10),
      label("EXACT  RACING", "#ab1b21", "#fffaf3", 9),
      label("Q   U   E   B   E   C", "#1c4a94", "#fefffa", 9),
      label("V   E   L   A     SPORT", "#f5f4e1", "#192030", 9),
      label("Bonne route", "#f3f2ed", "#17191d", 8.5),
    ],
    bridges: [],
    approaches: [
      [228, 1, 100],
      [728, -1, 100],
      [1240, 1, 100],
      [2006, -1, 150],
      [2680, -1, 150],
      [3896, -1, 150],
    ],
    panels: [
      [-240, 80, 1, 0],
      [440, 700, -1, 1],
      [870, 1190, 1, 2],
      [1430, 1800, -1, 3],
      [2160, 2470, -1, 0],
      [2950, 3180, -1, 2],
      [3300, 3720, -1, 1],
      // the wall at the exit of the last chicane is white from top to foot, with words as high as it.
      [3946, 4056, 1, 4, 1.16],
    ],
  };
  const people = audience(ctx, bodies);
  let watched;
  const show = await landscape(ctx, async (ground) => {
    await seating(ctx, people);
    await turn();
    pits(ctx, people);
    island(ctx);
    await turn();
    horizon(ctx, blocks);
    await turn();
    // each light panel hangs beside a post of the marshals, but the first one hangs over the lane of the pits.
    marshalPosts(ctx, ground, panels.montreal.map((s, i) => [s + 7 * Math.sign(s), i + 1]).slice(1));
    // the race on a screen: opposite the long stand, behind the hairpin and behind the last chicane. their places are estimates.
    watched = screens(ctx, ground, [
      [6.5, 137, 3.75],
      [-352, -1612, 6.1],
      [-58, -385, 2.95],
    ]);
    await turn();
  });
  await turn();
  const flow = await river(ctx, levels);
  const watch = await crowd(scene, bodies, people.rows.splice(0), turn, people.tops);
  return (time, camera, state) => {
    show(camera);
    watch(time, camera.position);
    watched(state);
    flow.value = time;
  };
}
