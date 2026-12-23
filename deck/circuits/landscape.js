import { flora } from "../flora.js";
import { layLand } from "./land.js";

// a plant for every tree of the survey that somebody on the lap can see.
function vegetation({ scene, forest, shadow }, trees, blocked) {
  const plants = trees.filter(([x, , z]) => !blocked(x, z));
  for (const [x, , z, height] of plants)
    if (height > 6) shadow({ x, z }, height * 0.48, height * 0.44, height * 0.49, 0.28, true);
  return flora(scene, forest, plants);
}

export function landscape(ctx, build) {
  const { land } = ctx,
    show = layLand(ctx, land);
  // people keep out of the trees.
  const spot = (x, z) => Math.floor(x / 4) + ":" + Math.floor(z / 4);
  const taken = new Set(land.trees.map(([x, , z]) => spot(x, z)));
  build(land.ground, (x, z) => (taken.has(spot(x, z)) ? 9 : 0));
  const grow = vegetation(ctx, land.trees, ctx.built);
  return (time, camera) => {
    show(camera);
    grow(time, camera.position);
  };
}
