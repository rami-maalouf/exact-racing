import { startLights } from "../../circuit.js";
import { distances, gantry, rostrum, walls } from "../signals.js";
import { lightPanels } from "../marshalling.js";
import { screens } from "../support.js";

// the start, the bridges and the boards of a street circuit. the names are those of the place and of our own races.
export async function signals(ctx) {
  const { label, turn } = ctx;
  const palette = [
    label("MONACO", "#b3141f", "#ffffff", 9),
    label("EXACT  RACING", "#14213c", "#fffaf3", 9),
    label("P O R T   H E R C U L E", "#0d4a63", "#f4f1e4", 9),
    label("V   E   L   A     SPORT", "#f5f4e1", "#192030", 9),
    label("M O N T E - C A R L O", "#f6f4ee", "#a5121d", 9),
  ];
  const lights = startLights();
  rostrum(ctx);
  gantry(ctx, 30, label("MONACO", "#b3141f", "#ffffff", 8), lights);
  for (const [s, i] of [[3225, 1], [2482, 4], [2010, 2]]) gantry(ctx, s, palette[i]);
  await turn();
  distances(ctx, [[176, -1, 100], [1096, 1, 100], [2076, -1, 150], [2352, 1, 100], [2684, -1, 50], [2902, 1, 100]]);
  await turn();
  walls(ctx, palette, [
    [-120, 150, 1, 0], [-140, 120, -1, 1], [214, 330, 1, 3], [420, 560, -1, 4], [600, 730, 1, 2], [760, 860, -1, 0],
    [905, 1070, -1, 3], [1000, 1080, 1, 1], [1130, 1225, 1, 4], [1262, 1330, -1, 2], [1360, 1402, -1, 0], [1880, 2060, 1, 1],
    [1890, 2050, -1, 0], [2130, 2340, 1, 4], [2130, 2330, -1, 3], [2390, 2520, 1, 2], [2400, 2520, -1, 1], [2590, 2680, -1, 0],
    [2740, 2850, 1, 3], [2740, 2850, -1, 4], [3020, 3190, 1, 2],
  ]);
  const panels = lightPanels(ctx);
  await turn();
  // the screens stand on rafts and quays, across the road from the stands and half turned to the drivers.
  const show = screens(
    ctx,
    () => 1,
    [[2455, -30], [2632, -34], [2792, 34]].map(([s, side]) => {
      const p = ctx.track.at(s);
      return [p.x + side * Math.cos(p.h), p.z + side * Math.sin(p.h), p.h + Math.sign(side) * 1.07];
    }),
  );
  return (state) => {
    lights.update(state);
    panels(state);
    show(state);
  };
}
