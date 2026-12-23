import { flora } from "../flora.js";
import { layLand } from "./land.js";
import { tufts } from "./tufts.js";

// a plant for every tree of the survey that somebody on the lap can see.
async function vegetation(ctx, trees) {
  const { scene, forest, shadow, turn, built } = ctx;
  const plants = [];
  for (const [i, tree] of trees.entries()) {
    if (i % 512 === 0) await turn();
    const [x, , z, height] = tree;
    if (built(x, z)) continue;
    plants.push(tree);
    if (height > 6) shadow({ x, z }, height * 0.48, height * 0.44, height * 0.49, 0.28, true);
  }
  return flora(scene, forest, plants, turn, tufts(ctx));
}

export async function landscape(ctx, build) {
  const { land, turn } = ctx,
    show = layLand(ctx, land);
  // people keep out of the trees.
  const spot = (x, z) => Math.floor(x / 4) * 4096 + Math.floor(z / 4);
  const taken = new Set();
  for (const [i, [x, , z]] of land.trees.entries()) {
    if (i % 4096 === 0) await turn();
    taken.add(spot(x, z));
  }
  await build(land.ground, (x, z) => taken.has(spot(x, z)));
  const grow = await vegetation(ctx, land.trees);
  return (camera) => {
    show(camera);
    grow(camera.position);
  };
}
