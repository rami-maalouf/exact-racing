import { crowd, loadCrowd } from "../../crowd.js";
import { loadFlora } from "../../flora.js";
import { loadLand } from "../land.js";
import { landscape } from "../landscape.js";
import { panels } from "../marshalling.js";
import { audience } from "../people.js";
import { marshalPosts, screens } from "../support.js";
import { horizon, loadCity } from "./horizon.js";
import { island } from "./island.js";
import { pits } from "./pits.js";
import { loadRiver, river } from "./river.js";
import { seating } from "./stands.js";

// the long island in the river: water on both sides, tall trees over the walls and the city behind the harbour.
export const load = ({ key }, turn) =>
  Promise.all([loadLand(key, turn), loadFlora(new URL("../../forest/", import.meta.url)), loadRiver(), loadCrowd(), loadCity()]);

export async function build(ctx, [land, forest, levels, bodies, blocks]) {
  const { scene, turn } = ctx;
  Object.assign(ctx, { land, forest });
  ctx.signs = {
    text: "MONTREAL",
    start: 8,
    palette: (label) => [
      label("MONTREAL", "#1b2534", "#f9f8f6", 10),
      label("EXACT  RACING", "#ab1b21", "#fffaf3", 9),
      label("Q   U   E   B   E   C", "#1c4a94", "#fefffa", 9),
      label("V   E   L   A     SPORT", "#f5f4e1", "#192030", 9),
      label("BONNE   ROUTE", "#0d5a4a", "#faf6df", 9),
    ],
    bridges: [],
    approaches: [
      [228, 1, 100],
      [728, -1, 100],
      [1240, 1, 100],
      [2006, -1, 150],
      [2680, -1, 150],
      [3896, -1, 150],
    ],
    panels: [
      [-240, 80, 1, 0],
      [440, 700, -1, 1],
      [870, 1190, 1, 2],
      [1430, 1800, -1, 3],
      [2160, 2470, -1, 0],
      [2950, 3180, -1, 2],
      [3300, 3720, -1, 1],
      // the wall at the exit of the last chicane.
      [3958, 4050, 1, 4],
    ],
  };
  const people = audience(ctx, bodies);
  let watched;
  const show = await landscape(ctx, async (ground) => {
    await seating(ctx, people);
    await turn();
    pits(ctx);
    island(ctx);
    await turn();
    horizon(ctx, blocks);
    await turn();
    // each light panel hangs beside a post of the marshals, but the first one hangs over the lane of the pits.
    marshalPosts(ctx, ground, panels.montreal.map((s, i) => [s + 7 * Math.sign(s), i + 1]).slice(1));
    // the race on a screen: opposite the long stand, behind the hairpin and behind the last chicane. their places are estimates.
    watched = screens(ctx, ground, [
      [6.5, 137, 3.75],
      [-352, -1612, 6.1],
      [-58, -385, 2.95],
    ]);
    await turn();
  });
  await turn();
  const flow = await river(ctx, levels);
  const watch = await crowd(scene, bodies, people.rows, turn, people.tops);
  return (time, camera, state) => {
    show(camera);
    watch(time, camera.position);
    watched(state);
    flow.value = time;
  };
}
