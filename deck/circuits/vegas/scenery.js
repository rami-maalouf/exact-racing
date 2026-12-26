import { crowd, loadCrowd } from "../../crowd.js";
import { bleacher } from "../grandstands.js";
import { local } from "../kit.js";
import { audience } from "../people.js";
import { land, palms, roofs } from "./ground.js";
import { hotels } from "./hotels.js";
import { landmarks } from "./landmarks.js";
import { mirror, screens, strip } from "./signs.js";

export const load = () => loadCrowd();

// the stands of the race: the middle of each on the lap, its side, metres from the wall, length and rows. where they
// stand follows the seating plan of 2026, and their size is an estimate. deck/sound/around.js knows them too.
const stands = [
  [-104, 1, 5, 96, 20], [8, 1, 5, 96, 20], [120, 1, 5, 96, 20], [226, 1, 5, 88, 20], [650, -1, 7, 60, 14], [1500, 1, 8, 60, 12],
  [1700, 1, 8, 90, 14], [1810, 1, 9, 70, 14], [2330, -1, 8, 70, 12], [2420, -1, 8, 80, 12], [3110, 1, 8, 56, 10], [5420, 1, 8, 60, 10], [5960, 1, 7, 60, 14],
];

export async function build(ctx, bodies) {
  const { scene, texture, track, turn } = ctx,
    above = roofs(texture);
  land(ctx, above);
  await turn();
  const wall = screens(ctx);
  await hotels(ctx, above, wall);
  await turn();
  palms(ctx);
  await turn();
  strip(ctx, wall);
  await turn();
  await landmarks(ctx, wall);
  wall.finish();
  await turn();
  const people = audience(ctx, bodies);
  for (const [s, side, gap, length, rows] of stands) {
    const p = track.at(s),
      edge = side * ((side < 0 ? p.left : p.right).wall + gap);
    bleacher(ctx, people, { ...p, ...local(p, edge), h: side < 0 ? p.h : p.h + Math.PI, length, rows, depth: rows * 0.85, first: 1.6, seats: "steel" });
    await turn();
  }
  ctx.mirror = mirror(ctx, wall.lights);
  ctx.signs = {
    text: "LAS VEGAS",
    start: 92,
    palette: (label) => [
      label("LAS VEGAS", "#1b2534", "#f9f8f6", 10),
      label("EXACT  RACING", "#ab1b21", "#fffaf3", 9),
      label("N   E   V   A   D   A", "#3a1650", "#ffd27a", 9),
      label("V   E   L   A     SPORT", "#f5f4e1", "#192030", 9),
      label("T H E   S T R I P", "#0c4a5c", "#faf6df", 9),
    ],
    // foot bridges over the streets carry the other names, see signs.js.
    bridges: [[435, 1], [545, 3]],
    approaches: [[290, -1, 150], [1570, -1, 150], [2230, 1, 100], [2715, -1, 150], [3970, 1, 200], [5170, 1, 200], [6000, -1, 150]],
    panels: [[-150, 262, 1, 0], [600, 690, -1, 1], [860, 1180, 1, 2], [1280, 1540, -1, 3], [2300, 2620, -1, 4], [3300, 3700, 1, 0], [4100, 4500, -1, 1], [4600, 5000, 1, 2], [5450, 5950, -1, 4]],
  };
  const watch = await crowd(scene, bodies, people.rows.splice(0), turn, people.tops);
  return (time, camera) => {
    watch(time, camera.position);
    wall.time.value = time;
  };
}
