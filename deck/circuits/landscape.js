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

// people keep out of the trees.
async function woods(trees, turn) {
  const spot = (x, z) => Math.floor(x / 4) * 4096 + Math.floor(z / 4);
  const taken = new Set();
  for (const [i, [x, , z]] of trees.entries()) {
    if (i % 4096 === 0) await turn();
    taken.add(spot(x, z));
  }
  return (x, z) => taken.has(spot(x, z));
}

export async function landscape(ctx, build) {
  const { land, turn } = ctx,
    show = layLand(ctx, land);
  await build(land.ground, await woods(land.trees, turn));
  const grow = await vegetation(ctx, ctx.built);
  // everything stands. nobody asks for the large lists of corners and trees again. the road still wants the green of the land.
  ctx.land = { near: land.near, pictures: land.pictures };
  // a tool that looks at the circuit from the sky needs every plant.
  return (camera) => {
    const stretch = show(camera);
    grow(camera.position, camera.everywhere ? undefined : stretch);
  };
}
