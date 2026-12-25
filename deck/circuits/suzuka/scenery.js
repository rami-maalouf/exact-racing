import { loadFlora } from "../../flora.js";
import { loadLand } from "../land.js";
import { landscape } from "../landscape.js";

// suzuka: wooded hills, the stands and the park with its wheel.
export const load = ({ key }, turn) =>
  Promise.all([loadLand(key, turn), loadFlora(new URL("../../forest/", import.meta.url))]);

export async function build(ctx, [land, forest]) {
  Object.assign(ctx, { land, forest });
  const show = await landscape(ctx, async () => {});
  return (time, camera) => show(camera);
}
