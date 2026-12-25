import { crowd, loadCrowd } from "../../crowd.js";
import { loadFlora } from "../../flora.js";
import { loadLand } from "../land.js";
import { landscape } from "../landscape.js";
import { audience } from "../people.js";
import { painting } from "./paint.js";
import { seating } from "./stands.js";

// austin: a hill with a blind top, dry grass and low trees, and wide country to the horizon.
// the oaks, the thin grey trees and the bushes of a warm coast look like those of texas.
export const load = ({ key }, turn) =>
  Promise.all([loadLand(key, turn), loadFlora(new URL("../../aurelia/", import.meta.url)), loadCrowd()]);

const signs = {
  text: "AUSTIN",
  start: 297,
  palette: (label) => [
    label("AUSTIN", "#1b2534", "#f9f8f6", 10),
    label("EXACT  RACING", "#ab1b21", "#fffaf3", 9),
    label("T   E   X   A   S", "#12305c", "#fefffa", 9),
    label("V   E   L   A     SPORT", "#f5f4e1", "#192030", 9),
    label("H I L L   C O U N T R Y", "#7a3b16", "#faf6df", 9),
  ],
  bridges: [],
  approaches: [
    [640, 1, 150],
    [2570, 1, 150],
    [3770, 1, 200],
    [4280, 1, 100],
    [5030, 1, 100],
    [5330, 1, 100],
  ],
  walls: [],
};

export async function build(ctx, [land, forest, bodies]) {
  const { scene, turn } = ctx;
  Object.assign(ctx, { land, forest, signs, coat: await painting(ctx.track, turn) });
  const people = audience(ctx, bodies);
  const show = await landscape(ctx, async (ground) => {
    await seating(ctx, people, ground);
    await turn();
  });
  const watch = await crowd(scene, bodies, people.rows, turn, people.tops);
  return (time, camera) => {
    show(camera);
    watch(time, camera.position);
  };
}
