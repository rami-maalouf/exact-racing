import { land, palms, roofs } from "./ground.js";
import { hotels } from "./hotels.js";
import { landmarks } from "./landmarks.js";
import { mirror, screens, strip } from "./signs.js";

export const load = async () => [];

export async function build(ctx) {
  const { texture, turn } = ctx,
    above = roofs(texture);
  land(ctx, above);
  await turn();
  const wall = screens(ctx);
  hotels(ctx, above, wall);
  await turn();
  palms(ctx);
  await turn();
  strip(ctx, wall);
  landmarks(ctx, wall);
  wall.finish();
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
    walls: [[-150, 262, 1, 0], [600, 690, -1, 1], [860, 1180, 1, 2], [1280, 1540, -1, 3], [2300, 2620, -1, 4], [3300, 3700, 1, 0], [4100, 4500, -1, 1], [4600, 5000, 1, 2], [5450, 5950, -1, 4]],
  };
  return (time) => {
    wall.time.value = time;
  };
}
