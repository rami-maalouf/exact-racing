import { crowd, loadCrowd } from "../../crowd.js";
import { loadFlora } from "../../flora.js";
import { loadLand } from "../land.js";
import { landscape } from "../landscape.js";
import { audience } from "../people.js";
import { local } from "../kit.js";
import { pond } from "../pond.js";
import { marshalPosts, screens } from "../support.js";
import { campus } from "./campus.js";
import { beach, harbour } from "./harbour.js";
import { painting } from "./paint.js";
import { pits } from "./pits.js";
import { bridges } from "./roads.js";
import { stadium } from "./stadium.js";
import { scaffold, seating } from "./stands.js";

// miami: a road round a stadium, on flat land, between walls and over painted asphalt. the plants of a warm coast grow there.
export const load = ({ key }, turn) =>
  Promise.all([loadLand(key, turn), loadFlora(new URL("../../aurelia/", import.meta.url)), loadCrowd()]);

// the canal behind the straight, from the laser points: x and both edges of the water.
const canal = [[-1500, -202, -167], [-1200, -192, -156], [-1000, -186, -149], [-700, -174, -138], [-400, -164, -127], [-100, -155, -115], [200, -146, -103], [500, -134, -91], [800, -123, -84], [1050, -116, -76], [1300, -108, -65], [1600, -97, -52], [1850, -87, -42]];
const water = [...canal.map(([x, north]) => [x, north - 4]), ...canal.toReversed().map(([x, , south]) => [x, south + 4])];

const signs = {
  text: "MIAMI",
  start: 148,
  banner: ["#0f8f98", "#fdfcf8"],
  palette: (label) => [
    label("MIAMI", "#0a8f96", "#fdfcf8", 10),
    label("EXACT  RACING", "#ab1b21", "#fffaf3", 9),
    label("F   L   O   R   I   D   A", "#e2571e", "#fffdf6", 9),
    label("V   E   L   A     SPORT", "#f5f4e1", "#192030", 9),
    label("G A R D E N S", "#1c3f94", "#fefffa", 9),
  ],
  bridges: [],
  approaches: [[405, -1, 150], [1590, 1, 150], [3147, 1, 150], [3472, 1, 100], [4918, 1, 200]],
  // boards on the walls: from, to, side, which sign, and how high.
  fit: true,
  panels: [
    [-60, 250, -1, 0, 1.05], [250, 372, -1, 1, 1.05], [520, 640, -1, 2, 1.05], [560, 760, 1, 0, 1.05], [760, 900, -1, 3, 1.05], [930, 1130, -1, 0, 1.05], [900, 1100, 1, 4, 1.05],
    [1180, 1330, 1, 0, 1.05], [1250, 1400, -1, 1, 1.05], [1470, 1730, 1, 0, 1], [1620, 1760, -1, 2, 1.05], [1790, 2000, 1, 0, 1.05], [2020, 2210, -1, 1, 1.05], [2230, 2430, 1, 4, 1.05],
    [2260, 2470, -1, 0, 1.05], [2500, 2720, 1, 3, 1.05], [2740, 2960, -1, 2, 1.05], [2800, 2990, 1, 0, 1.05], [3010, 3140, 1, 1, 1.05], [3170, 3290, -1, 0, 1.05], [3210, 3330, 1, 2, 1.05],
    [3340, 3450, -1, 4, 1.05], [3450, 3510, 1, 0, 1.05], [3520, 3600, -1, 1, 1.05], [3640, 3900, 1, 0, 1.05], [3930, 4150, 1, 3, 1.05], [4170, 4400, 1, 1, 1.05], [4170, 4400, -1, 0, 1.05],
    [4420, 4640, 1, 4, 1.05], [4440, 4640, -1, 2, 1.05], [4660, 4880, 1, 0, 1.05], [4900, 5010, -1, 0, 1.05], [5030, 5200, -1, 1, 1.05], [5210, 5340, -1, 0, 1.05],
  ],
};

// large screens: metres after the line, and metres behind the barrier. their places are estimates.
const sights = [[214, 14], [440, -14, 0.3], [1560, -38, -0.3], [1420, 9, 0.3], [2210, -9, 0.3], [3110, -12, 0.3], [4880, 14], [5215, 24, 0.2]];

// the posts of the marshals from the circuit map: metres after the line, negative on the left.
const posts = [
  [246, "0.4"], [-392, "0.9"], [526, "2"], [-656, "3"], [-754, "3.2"], [878, "3.5"], [-1042, "3.7"], [1190, "4"], [-1270, "4.9"], [1508, "6.2"], [1638, "7.9"], [1762, "8.2"],
  [-1922, "8.5"], [2102, "8.7"], [-2180, "8.9"], [2440, "9.7"], [2696, "10.2"], [-2916, "10.5"], [3132, "11"], [-3260, "11.5"], [-3316, "12.4"], [3410, "13.1"], [3544, "14"],
  [-3636, "15.5"], [3866, "16.3"], [-4032, "16.4"], [4436, "16.6"], [-4786, "16.8"], [4916, "17"], [5082, "18"], [-5326, "19.3"], [-76, "19.9"],
];

// palms that come in pots for the days of the race: x, z and height. each one is seen from where its next neighbour is seen.
const potted = [
  [-590, 344, 8], [-583, 318, 9], [-566, 300, 8], [-545, 291, 9], [-552, 384, 8], [-575, 370, 9], [-524, 316, 7], [-500, 372, 8], [-530, 344, 8],
  [760, 178, 9], [764, 200, 8], [776, 216, 9], [775, 166, 8], [802, 222, 9], [826, 208, 8], [806, 170, 9], [784, 196, 7],
  [246, 236, 8], [258, 262, 9], [234, 214, 8], [262, 246, 7], [226, 176, 9], [214, 182, 8],
];
function plant(land) {
  const { trees, ground } = land;
  for (const [x, z, high] of potted) {
    let best = Infinity, next = 0;
    for (const tree of trees) {
      const far = (tree[0] - x) ** 2 + (tree[2] - z) ** 2;
      if (far < best) [best, next] = [far, tree[7]];
    }
    trees.push([x, ground(x, z), z, high, 4, (x + z) & 1 ? 1 : -1, 0, next]);
  }
}

export async function build(ctx, [land, forest, bodies]) {
  const { scene, turn } = ctx;
  plant(land);
  Object.assign(ctx, { land, forest, signs, coat: painting(ctx.track), pale: [0.98, 1.08, 0.48, 0] });
  const people = audience(ctx, bodies);
  const canals = pond(ctx, water, 0.12);
  let picture;
  const show = await landscape(ctx, async (ground) => {
    stadium(ctx, ground);
    await turn();
    await pits(ctx, people, ground);
    await seating(ctx, people, ground, scaffold(ctx));
    await bridges(ctx, ground);
    harbour(ctx, people, ground);
    beach(ctx, people, ground);
    await turn();
    await campus(ctx, people, ground);
    marshalPosts(ctx, ground, posts);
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
    canals(time);
    watch(time, camera.position);
    picture(state);
  };
}
