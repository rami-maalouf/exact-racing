import { crowd, loadCrowd } from "../../crowd.js";
import { loadFlora } from "../../flora.js";
import { loadLand } from "../land.js";
import { landscape } from "../landscape.js";
import { audience } from "../people.js";
import { marshalPosts } from "../support.js";
import { buildings } from "./buildings.js";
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
  panels: [],
};

// the posts of the marshals from the circuit map of the race of 2026: metres after the line, negative on the left.
const posts = [
  [166, "20B"], [425, "A"], [634, 1], [715, "1A"], [-880, 2], [-1061, "2A"], [1197, 3], [1340, 4], [-1460, 5], [-1549, "5A"], [1586, 6],
  [1714, 7], [1831, 8], [-2070, 9], [2176, 10], [-2439, "10A"], [2566, 11], [2729, "11A"], [-2983, "11B"], [3194, "11C"], [-3595, "11D"],
  [3772, 12], [3951, "12A"], [-4003, 13], [-4210, 14], [4325, 15], [-4527, 16], [-4605, 17], [4828, 18], [-4895, "18A"], [5023, 19],
  [5351, 20], [5456, "20A"],
];

export async function build(ctx, [land, forest, bodies]) {
  const { scene, turn } = ctx;
  Object.assign(ctx, { land, forest, signs, coat: await painting(ctx.track, turn) });
  const people = audience(ctx, bodies);
  const show = await landscape(ctx, async (ground) => {
    await seating(ctx, people);
    await buildings(ctx, people, ground);
    marshalPosts(ctx, ground, posts);
    await turn();
  });
  const watch = await crowd(scene, bodies, people.rows, turn, people.tops);
  return (time, camera) => {
    show(camera);
    watch(time, camera.position);
  };
}
