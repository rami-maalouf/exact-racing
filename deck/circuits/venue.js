import { loadFlora } from "../flora.js";
import { kit } from "./kit.js";
import { loadLand } from "./land.js";
import { landscape } from "./landscape.js";
import { asphalt, barriers } from "./road.js";
import { grandstands, loadStand } from "./grandstands.js";
import { paddock } from "./paddock.js";
import { signals } from "./signals.js";
import { landmarks } from "./landmarks.js";
import { support } from "./support.js";
import { banks } from "./banks.js";

// a builder waits for its turn between two blocks, so that the page never stops.
export async function buildGrandPrix(scene, track, texture, turn = async () => {}) {
  const parts = Promise.all([
    loadLand(track.key, turn),
    loadStand(track.key),
    loadFlora(new URL("../forest/", import.meta.url)),
  ]);
  parts.catch(() => {});
  const ctx = { ...kit(scene, track, texture), turn };
  scene.userData.projection = { shade: ctx.shade, atlas: ctx.atlas };
  let screens;
  [ctx.land, , ctx.forest] = await parts;
  await turn();
  const show = await landscape(ctx, async (ground, trees) => {
    const crowd = await grandstands(ctx);
    await turn();
    paddock(ctx);
    await turn();
    landmarks(ctx, ground);
    await turn();
    screens = support(ctx, ground);
    await turn();
    banks(ctx, crowd, ground, trees);
    await turn();
  });
  await turn();
  const roll = asphalt(ctx);
  await turn();
  await barriers(ctx);
  await turn();
  const update = signals(ctx);
  await turn();
  await ctx.finish(turn);
  return (time, camera, state) => {
    ctx.cull(camera);
    show(time, camera);
    roll(state);
    update(state);
    screens(state);
  };
}
