import { kit } from "./kit.js";
import { landscape } from "./landscape.js";
import { asphalt, barriers } from "./road.js";
import { grandstands, loadGrandstand } from "./grandstands.js";
import { paddock } from "./paddock.js";
import { signals } from "./signals.js";
import { landmarks } from "./landmarks.js";
import { support } from "./support.js";
import { banks } from "./banks.js";

// a builder waits for its turn between two blocks, so that the page never stops.
export async function buildGrandPrix(scene, track, texture, turn = async () => {}) {
  const stand = loadGrandstand(track.key);
  stand.catch(() => {});
  const ctx = kit(scene, track, texture);
  scene.userData.projection = { shade: ctx.shade, atlas: ctx.atlas };
  let screens, flags;
  await landscape(ctx, async (ground, trees) => {
    await stand;
    await turn();
    const crowd = grandstands(ctx);
    await turn();
    paddock(ctx);
    await turn();
    landmarks(ctx, ground);
    await turn();
    screens = support(ctx, ground);
    await turn();
    flags = banks(ctx, crowd, ground, trees);
    await turn();
  });
  await turn();
  const roll = asphalt(ctx);
  await turn();
  barriers(ctx);
  await turn();
  const update = signals(ctx);
  await turn();
  ctx.finish();
  return (time, camera, state) => {
    ctx.cull(camera);
    roll(state);
    update(state);
    screens(state);
    flags(time);
  };
}
