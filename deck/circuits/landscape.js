import { flora } from "../flora.js";
import { layLand, sight } from "./land.js";

// a plant for every tree of the survey that somebody on the lap can see.
async function vegetation({ scene, forest, land, turn, leaves }, blocked) {
  const plants = [];
  for (const [i, tree] of land.trees.entries()) {
    if (i % 512 === 0) await turn();
    if (!blocked(tree[0], tree[2])) plants.push(tree);
  }
  return flora(scene, forest, plants, turn, sight(land.parts), leaves);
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
  const grow = await vegetation(ctx, ctx.built);
  // a tool that looks at the circuit from the sky needs every plant.
  return (camera) => {
    const stretch = show(camera);
    grow(camera.position, camera.everywhere ? undefined : stretch);
  };
}
