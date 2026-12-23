import { loadCoast } from "../coast.js";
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

// what a circuit has to fetch before its scene can be built. the scene takes it over.
const loading = new Map(),
  ready = new Map();
export function prepareVenue(key) {
  if (ready.has(key)) return Promise.resolve();
  if (!loading.has(key)) {
    const parts = key === "aurelia" ? [loadCoast()] : [loadLand(key), loadStand(key), loadFlora(new URL("../forest/", import.meta.url))];
    const task = Promise.all(parts).then((found) => ready.set(key, found));
    loading.set(key, task);
    // a failed circuit can be tried again after a moment, but not in every frame.
    task.then(
      () => loading.delete(key),
      () => setTimeout(() => loading.delete(key), 3000),
    );
  }
  return loading.get(key);
}
export const venueReady = (key) => ready.has(key);

export function buildGrandPrix(scene, track, texture) {
  const ctx = kit(scene, track, texture);
  scene.userData.projection = { shade: ctx.shade, atlas: ctx.atlas };
  let screens, flags;
  [ctx.land, , ctx.forest] = ready.get(track.key);
  ready.delete(track.key);
  const show = landscape(ctx, (ground, trees) => {
    const crowd = grandstands(ctx);
    paddock(ctx);
    landmarks(ctx, ground);
    screens = support(ctx, ground);
    flags = banks(ctx, crowd, ground, trees);
  });
  const roll = asphalt(ctx);
  barriers(ctx);
  const update = signals(ctx);
  ctx.finish();
  return (time, camera, state) => {
    ctx.cull(camera);
    show(time, camera);
    roll(state);
    update(state);
    screens(state);
    flags(time);
  };
}
