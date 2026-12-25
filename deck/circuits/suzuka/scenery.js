import { crowd, loadCrowd } from "../../crowd.js";
import { loadFlora } from "../../flora.js";
import { loadLand } from "../land.js";
import { landscape } from "../landscape.js";
import { panels } from "../marshalling.js";
import { audience } from "../people.js";
import { marshals } from "../support.js";
import { crossing, deck } from "./crossing.js";
import { park } from "./park.js";
import { pits } from "./pits.js";
import { seating } from "./stands.js";

// suzuka: wooded hills, the stands and the park with its wheel.
export const load = ({ key }, turn) =>
  Promise.all([loadLand(key, turn), loadFlora(new URL("../../forest/", import.meta.url)), loadCrowd()]);

// where the boards and gantries stand is read from the picture from the air. the names on them are those of the place.
const signs = {
  text: "SUZUKA",
  start: 322,
  banner: ["#f1f2ef", "#1b2534"],
  palette: (label) => [
    label("SUZUKA", "#1b2534", "#f9f8f6", 10, true),
    label("EXACT  RACING", "#ab1b21", "#fffaf3", 9),
    label("M      I      E", "#12473e", "#f2ead2", 9),
    label("V   E   L   A     SPORT", "#f5f4e1", "#192030", 9),
    label("I  S  E     B  A  Y", "#1a3f66", "#faf6df", 9),
  ],
  bridges: [[41, 0], [3385, 3], [4412, 2], [4526, 4], [5342, 1]],
  approaches: [[665, -1, 200], [2290, -1, 100], [2895, 1, 150], [3785, 1, 150], [4950, 1, 100], [5385, -1, 150]],
  walls: [
    [-160, 392, 1, 0], [-150, 340, -1, 1], [480, 640, 1, 2], [380, 590, -1, 3], [1810, 1980, -1, 4], [2170, 2290, -1, 1],
    [2620, 2760, 1, 3], [2640, 2760, -1, 0], [3030, 3100, -1, 2], [3310, 3490, 1, 1], [3330, 3490, -1, 4],
    [4230, 4400, 1, 3], [4200, 4400, -1, 0], [4550, 4790, -1, 2], [4590, 4890, 1, 4], [5230, 5330, -1, 0],
  ],
};

export async function build(ctx, [land, forest, bodies]) {
  const { scene, turn } = ctx;
  Object.assign(ctx, { land, forest, signs, decks: [deck] });
  const people = audience(ctx, bodies);
  let screens;
  const show = await landscape(ctx, async (ground) => {
    await seating(ctx, people, ground);
    await turn();
    crossing(ctx, ground);
    screens = pits(ctx, ground);
    await turn();
    park(ctx, ground);
    // each light panel hangs beside a post of the marshals.
    marshals(ctx, ground, panels.suzuka.map((s, i) => [s + 7 * Math.sign(s), i + 1]));
    await turn();
  });
  const watch = await crowd(scene, bodies, people.rows, turn, people.tops);
  return (time, camera, state) => {
    show(camera);
    watch(time, camera.position);
    screens(state);
  };
}
