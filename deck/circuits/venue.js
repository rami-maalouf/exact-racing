import { crowd, loadCrowd } from "../crowd.js";
import { loadFlora } from "../flora.js";
import { kit } from "./kit.js";
import { loadLand } from "./land.js";
import { landscape } from "./landscape.js";
import { asphalt, barriers } from "./road.js";
import { grandstands, loadStand } from "./grandstands.js";
import { paddock } from "./paddock.js";
import { signals } from "./signals.js";
import { flags } from "./flags.js";
import { landmarks } from "./landmarks.js";
import { support } from "./support.js";
import { banks } from "./banks.js";
import { audience } from "./people.js";

// a builder waits for its turn between two blocks, so that the page never stops.
export async function buildGrandPrix(scene, track, texture, turn = async () => {}) {
  const parts = Promise.all([
    loadLand(track.key, turn),
    loadStand(track.key),
    loadFlora(new URL("../forest/", import.meta.url)),
    loadCrowd(),
  ]);
  parts.catch(() => {});
  const ctx = { ...kit(scene, track, texture), turn };
  ctx.flags = flags(ctx);
  scene.userData.projection = { shade: ctx.shade, atlas: ctx.atlas };
  let screens, bodies;
  [ctx.land, ctx.stand, ctx.forest, bodies] = await parts;
  await turn();
  const people = audience(ctx, bodies);
  const show = await landscape(ctx, async (ground, wood) => {
    await grandstands(ctx, people);
    await turn();
    paddock(ctx);
    await turn();
    landmarks(ctx, ground);
    await turn();
    screens = support(ctx, ground);
    await turn();
    banks(ctx, people, ground, wood);
    await turn();
  });
  // the crowd makes its own lists. a full circuit has many thousands of rows, so nobody keeps these.
  const watch = await crowd(scene, bodies, people.rows.splice(0), turn, people.tops);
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
    show(camera);
    watch(time, camera.position);
    roll(state);
    update(state);
    screens(state);
    ctx.flags.update(state);
  };
}
