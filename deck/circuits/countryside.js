import { crowd, loadCrowd } from "../crowd.js";
import { loadFlora } from "../flora.js";
import { loadLand } from "./land.js";
import { landscape } from "./landscape.js";
import { grandstands, loadStand } from "./grandstands.js";
import { paddock } from "./paddock.js";
import { landmarks } from "./landmarks.js";
import { support } from "./support.js";
import { banks } from "./banks.js";
import { audience } from "./people.js";

// spa and the red bull ring: hills, forests, stands and people.
export const load = ({ key }, turn) =>
  Promise.all([loadLand(key, turn), loadStand(key), loadFlora(new URL("../forest/", import.meta.url)), loadCrowd()]);

export async function build(ctx, [land, stand, forest, bodies]) {
  const { scene, turn } = ctx;
  Object.assign(ctx, { land, stand, forest });
  let screens;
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
  return (time, camera, state) => {
    show(camera);
    watch(time, camera.position);
    screens(state);
  };
}
