import { crowd, loadCrowd } from "../../crowd.js";
import { loadFlora } from "../../flora.js";
import { loadLand } from "../land.js";
import { landscape } from "../landscape.js";
import { audience } from "../people.js";
import { local } from "../kit.js";
import { marshalPosts, screens } from "../support.js";
import { buildings } from "./buildings.js";
import { painting } from "./paint.js";
import { seating } from "./stands.js";
import { yards } from "./yards.js";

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
    label("H I L L   C O U N T R Y", "#0f4a35", "#f3e9c0", 9),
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
  // boards on the barrier: from, to, side, and which of the five signs.
  fit: true,
  panels: [
    [-90, 424, 1, 2], [-60, 372, -1, 0], [606, 724, 1, 1], [1180, 1290, -1, 3], [1410, 1540, 1, 1], [1560, 1652, -1, 0], [1910, 2060, 1, 4],
    [2260, 2420, -1, 3], [2560, 2690, 1, 2], [2960, 3240, -1, 1], [3420, 3640, 1, 0], [3776, 3868, 1, 1], [4010, 4110, -1, 3], [4286, 4400, 1, 4],
    [4540, 4720, -1, 2], [5036, 5114, 1, 3], [5180, 5300, -1, 0], [5336, 5426, 1, 1],
  ],
};

// where the large screens stand: metres after the line, and metres behind the barrier. their places are a guess. they look away
// from the road to seats farther off, or to the drivers that come. less than nothing turns them from there to the other side
// of the road. none stands behind the car of the garage.
const sights = [[596, 10.5, -0.1], [1800, -10], [3830, -10], [4435, -10, -0.7], [4880, 12], [5300, -11, -0.2]];

// the posts of the marshals from the circuit map of the race of 2026: metres after the line, negative on the left.
const posts = [
  [166, "20B"], [425, "A"], [634, 1], [715, "1A"], [-880, 2], [-1061, "2A"], [1197, 3], [1340, 4], [-1460, 5], [-1549, "5A"], [1586, 6],
  [1714, 7], [1831, 8], [-2070, 9], [2176, 10], [-2439, "10A"], [2566, 11], [2729, "11A"], [-2983, "11B"], [3194, "11C"], [-3595, "11D"],
  [3772, 12], [3951, "12A"], [-3997, 13], [-4210, 14], [4325, 15], [-4527, 16], [-4605, 17], [4828, 18], [-4895, "18A"], [5023, 19],
  [5333, 20], [5456, "20A"],
];

export async function build(ctx, [land, forest, bodies]) {
  const { scene, turn } = ctx;
  // the summer has dried the grass.
  Object.assign(ctx, { land, forest, signs, coat: await painting(ctx.track, turn), pale: [1.1, 1.04, 0.57, 0] });
  const people = audience(ctx, bodies);
  let score, picture;
  const show = await landscape(ctx, async (ground) => {
    await seating(ctx, people);
    score = await buildings(ctx, people, ground);
    await yards(ctx, ground);
    marshalPosts(ctx, ground, posts);
    // large screens behind the barrier. the kit puts the picture on the side against their heading.
    const beside = (s, side, turned = Math.PI / 2) => {
      const p = ctx.track.at(s),
        { x, z } = local(p, side < 0 ? side - p.left.wall : side + p.right.wall);
      return [x, z, p.h - Math.sign(side) * turned];
    };
    picture = screens(ctx, ground, sights.map((sight) => beside(...sight)));
    await turn();
  });
  const watch = await crowd(scene, bodies, people.rows.splice(0), turn, people.tops);
  return (time, camera, state) => {
    show(camera);
    watch(time, camera.position);
    score(state);
    picture(state);
  };
}
