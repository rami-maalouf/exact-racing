import { crowd, loadCrowd } from "../../crowd.js";
import { loadFlora } from "../../flora.js";
import { blocks } from "../blocks.js";
import { bleacher } from "../grandstands.js";
import { local } from "../kit.js";
import { loadLand, shape } from "../land.js";
import { landscape } from "../landscape.js";
import { audience } from "../people.js";
import { stand } from "../sites.js";
import { marshalPosts, screens } from "../support.js";
import { lake } from "./lake.js";
import { marks } from "./marks.js";
import { paintwork } from "./paint.js";
import { pits } from "./pits.js";
import { stands } from "./stands.js";
import { tribune } from "./tribune.js";

// interlagos: a bowl with two lakes, and são paulo on the hills around it.
export const load = ({ key }, turn) =>
  Promise.all([
    loadLand(key, turn),
    shape(key + "-city"),
    loadFlora(new URL("../../forest/", import.meta.url)),
    loadCrowd(),
  ]);

// tools/interlagos/city.py measured where a house stands and how high it is. the colours are those of the quarters
// around the circuit: bare brick on the small houses, cement, and paint in white, cream, ochre and here and there blue,
// green or pink.
const brick = [[164, 122, 100], [154, 116, 98], [176, 136, 112]],
  low = [
    [168, 166, 160], [188, 184, 176], [236, 232, 222], [226, 220, 206], [240, 236, 228], [214, 198, 168], [204, 178, 134],
    [178, 192, 200], [182, 196, 176], [210, 182, 170],
  ],
  tall = [[238, 234, 224], [228, 222, 210], [222, 210, 190], [206, 204, 200], [214, 190, 164], [198, 206, 210]];

// the house of orange brick behind turn 1, which a driver sees at the end of the start straight. a photograph shows its colour.
const orange = [206, 134, 100],
  behindTurnOne = ([x, z], height) => height > 12 && x > 110 && x < 190 && z > 430 && z < 462;

function city({ styles, parts }) {
  const small = styles.indexOf("suburb");
  return JSON.parse(new TextDecoder().decode(parts.houses)).map(([style, tone, detail, base, top, ...ring]) => {
    const plan = Array.from({ length: ring.length / 2 }, (_, i) => [ring[2 * i] / 10, ring[2 * i + 1] / 10]),
      height = (top - base) / 10,
      brickHouse = behindTurnOne(plan[0], height);
    return {
      plan,
      // the wall goes on into the ground, because the land has fewer corners than the survey.
      base: base / 10 - 1.5,
      top: top / 10,
      style: brickHouse ? "plain" : styles[style],
      tone: brickHouse ? orange : height > 18 ? tall[tone % tall.length] : style === small && tone % 4 === 0 ? brick[tone % 3] : low[tone % low.length],
      detail: !!detail,
    };
  });
}

// the posts of the marshals from the map of the circuit for 2026. less than nothing is on the left. the third one has
// its place at 595 on the map, where the pit exit runs here.
const posts = [
  [406, 2], [-490, 3], [801, 3.1], [-939, 3.3], [1296, 3.9], [-1403, 4], [1626, 5], [-2069, 6], [-2193, 7],
  [-2402, 8], [2513, 9], [-2811, 10], [2968, 11], [3284, 12], [3561, 13.5], [-3859, 14.5],
];

const signs = {
  text: "INTERLAGOS",
  start: 78,
  palette: (label) => [
    label("INTERLAGOS", "#1b2534", "#f9f8f6", 10),
    label("EXACT  RACING", "#ab1b21", "#fffaf3", 9),
    label("S   Ã   O     P   A   U   L   O", "#0d5a4a", "#fefffa", 9),
    label("V   E   L   A     SPORT", "#f5f4e1", "#192030", 9),
    label("BOA   VIAGEM", "#1c4a94", "#ffe45c", 9),
  ],
  bridges: [],
  followWall: true,
  approaches: [
    [345, 1, 100],
    [1440, 1, 150],
    [2030, -1, 100],
    [2480, 1, 50],
    [2760, -1, 100],
    [3250, 1, 100],
  ],
  panels: [
    [404, 500, 1, 2],
    [700, 850, -1, 1],
    [1050, 1280, 1, 2],
    [1452, 1560, 1, 4],
    [1680, 1800, -1, 3],
    [2046, 2142, -1, 0],
    [2330, 2400, -1, 1],
    [2748, 2838, -1, 4],
    [3060, 3150, 1, 2],
    [3236, 3326, 1, 0],
    [3620, 3840, 1, 4],
    [3870, 3950, 1, 1],
  ],
};

// two corners of the land stand right behind the barrier of laranjinha, as high as a car, and the triangles before them would
// reach over the barrier. they come down to the ground beside them. each is a place, and how many metres it falls.
const heaps = [[-20, -232, 3], [-20, -230, 2]];
function level({ x, z, cell, corners }) {
  for (let i = 0; i < corners.length; i += 4)
    for (const [px, pz, fall] of heaps) if (corners[i] === (px - x) / cell && corners[i + 2] === (pz - z) / cell) corners[i + 1] -= 16 * fall;
}

export async function build(ctx, [land, houses, forest, bodies]) {
  const { scene, track, turn } = ctx;
  level(land);
  Object.assign(ctx, { land, forest, signs, paintwork: paintwork(track) });
  const people = audience(ctx, bodies);
  let watchScreens;
  const show = await landscape(ctx, async (ground) => {
    for (const site of stands) {
      await turn();
      const level = site.s === undefined ? site : { ...site, up: site.up - track.at(site.s).bank * site.side };
      bleacher(ctx, people, stand(track, level));
    }
    await turn();
    pits(ctx);
    await turn();
    tribune(ctx);
    await turn();
    marks(ctx, ground);
    await turn();
    marshalPosts(ctx, ground, posts);
    const beside = (s, side) => {
      const p = track.at(s),
        { x, z } = local(p, side);
      return [x, z, p.h - Math.sign(side) * 0.35];
    };
    watchScreens = screens(ctx, ground, [beside(520, 46), beside(3300, -58), beside(3900, -44)]);
  });
  const water = lake(ctx);
  const { near, pictures } = land,
    { width, height } = pictures.near.image;
  await blocks(ctx, city(houses), {
    range: 0,
    // the houses lie kilometres apart. in small squares each few of them are a draw of their own, and that took a third of
    // the time of a picture.
    size: 600,
    roofs: { map: pictures.near, box: [near[0], near[1], 1 / width / near[2], 1 / height / near[2]] },
  });
  const watch = await crowd(scene, bodies, people.rows.splice(0), turn, people.tops);
  return (time, camera, state) => {
    show(camera);
    water(time);
    watch(time, camera.position);
    watchScreens(state);
  };
}
