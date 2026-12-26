import { startLights } from "../circuit.js";
import { local, onRoad, anchor } from "./kit.js";
import { lightPanels } from "./marshalling.js";

const dark = 0x202835,
  alloy = 0x858e91,
  white = 0xd7d8d6;

// distances in metres along each approach. the reference is the end of the
// straight, ahead of the apex. the boards stay outside the collision rail.
export function distances(ctx, own) {
  const { track, block, sign, label } = ctx;
  const approaches = own ?? (ctx.signs ?? signs[track.key]).approaches;
  for (const [reference, side, first] of approaches) {
    for (let distance = first; distance > 0; distance -= 50) {
      const r = track.at(reference - distance);
      const wall = side * (side < 0 ? r.left : r.right).wall;
      const p = anchor(r, wall),
        y = 1.64;
      const plate = label(String(distance), "#f5f4ea", "#1e232b", 1.56);
      block(p, side * 0.38, 0, 0, 0.105, y + 1.63, 0.12, alloy);
      block(p, -side * 0.65, -0.04, y - 0.05, 2.34, 1.56, 0.14, dark);
      sign(p, -side * 0.65, -0.124, y, 2.24, 1.46, plate);
    }
  }
}

// what the signs of each circuit say, and where they stand.
const signs = {
  spa: {
    text: "SPA-FRANCORCHAMPS",
    place: "A R D E N N E S",
    region: "W A L L O N I E",
    colours: ["#12473e", "#e9c872", "#142f54"],
    start: 149,
    // distance boards before a corner: where the straight ends, side, and the first board.
    approaches: [
      [363, -1, 150], [1041, 1, 100], [2411, -1, 200], [3035, -1, 150], [3292, 1, 50], [3801, 1, 150], [4501, -1, 150],
      [4937, -1, 100], [6171, 1, 100], [6732, -1, 200],
    ],
    // gantries over the road, then boards on the barrier: from, to, side. the last number is one of the five signs.
    bridges: [[819, 0], [1518, 2], [2230, 3], [2862, 1], [4256, 4], [4822, 0], [5724, 2], [6482, 3]],
    panels: [
      [-50, 280, 1, 0],
      [24, 166, -1, 1],
      [342, 440, -1, 4],
      [563, 1002, 1, 1],
      [827, 1060, -1, 2],
      [1424, 1560, 1, 0],
      [2160, 2410, -1, 3],
      [2444, 2582, 1, 1],
      [2940, 3142, -1, 4],
      [3692, 3892, 1, 0],
      [4350, 4470, -1, 2],
      [4550, 4744, 1, 2],
      [5110, 5300, -1, 3],
      [5442, 5680, -1, 0],
      [6116, 6330, 1, 2],
      [6472, 6640, -1, 1],
      [6710, 6852, -1, 4],
    ],
  },
  spielberg: {
    text: "RED BULL RING",
    place: "S P I E L B E R G",
    region: "S T E I E R M A R K",
    colours: ["#172447", "#fefffa", "#18523d"],
    start: 148,
    // distance boards before a corner: where the straight ends, side, and the first board.
    approaches: [
      [437, -1, 150], [1371, -1, 200], [2164, -1, 200], [2698, 1, 150], [3036, 1, 100], [3752, -1, 150], [3981, -1, 100],
    ],
    // gantries over the road, then boards on the barrier: from, to, side. the last number is one of the five signs.
    bridges: [[793, 2], [1128, 3], [1546, 1], [2104, 4], [2504, 2], [3492, 3], [3758, 0]],
    panels: [
      [-106, 282, 1, 1],
      [-128, 278, -1, 0],
      [339, 466, -1, 2],
      [524, 750, -1, 1],
      [933, 1060, 1, 4],
      [1202, 1416, -1, 1],
      [1416, 1630, -1, 3],
      [1990, 2178, -1, 2],
      [2208, 2386, -1, 3],
      [2634, 2822, 1, 1],
      [3064, 3190, 1, 2],
      [3348, 3428, -1, 4],
      [3572, 3696, 1, 0],
      [3802, 3890, -1, 2],
      [3932, 4110, -1, 1],
    ],
  },
  silverstone: {
    text: "SILVERSTONE",
    place: "N O R T H A N T S",
    region: "E N G L A N D",
    colours: ["#14365c", "#f4f3ea", "#8c1c24"],
    start: 152,
    // distance boards before a corner: where the straight ends, side, and the first board.
    approaches: [
      [420, -1, 150], [880, -1, 150], [1995, 1, 200], [3095, -1, 200], [5045, -1, 200], [5505, 1, 150],
    ],
    // gantries over the road, then boards on the barrier: from, to, side. the last number is one of the five signs.
    bridges: [[2866, 4], [3515, 0], [5372, 2]],
    panels: [
      [-52, 372, 1, 0],
      [120, 330, -1, 1],
      [540, 700, -1, 2],
      [1330, 1480, -1, 3],
      [1680, 1900, -1, 4],
      [2060, 2250, 1, 1],
      [2650, 2840, 1, 0],
      [2880, 3020, -1, 3],
      [3160, 3320, -1, 2],
      [3620, 3760, 1, 4],
      [4340, 4500, -1, 1],
      [4540, 4700, 1, 3],
      [4760, 4930, -1, 0],
      [5290, 5440, 1, 2],
      [5600, 5800, -1, 4],
    ],
  },
};

export function gantry(ctx, s, banner, start) {
  const { track, block, beam, sign } = ctx;
  const p = track.at(s);
  const lo = -p.left.wall - 0.89,
    hi = p.right.wall + 0.97;
  const centre = (lo + hi) / 2,
    width = hi - lo;
  const floor = start ? 6.28 : 5.95;
  const height = start ? 2.93 : 2.58,
    top = floor + height;
  for (const d of [lo, hi]) {
    const base = anchor(p, d);
    block(base, 0, 0, -3, 1.24, 4.63, 2.18, alloy);
    for (const a of [-0.63, 0.63]) {
      block(base, 0, a, 1.41, 0.43, top - 1.68 - p.bank * d, 0.44, dark, 0, 930);
      block(base, 0.25, a, 1.56, 0.12, top - 1.83 - p.bank * d, 0.1, alloy);
    }
    for (let k = 0; k < 6; k++)
      beam(local(base, 0, 1.4 + k * 0.95, 0.61), local(base, 0, 2.35 + k * 0.95, -0.61), 0.11, alloy);
  }
  block(p, centre, 0, floor, width + 1.14, height, 1.47, dark, 0, 910);
  block(p, centre, 0, floor - 0.11, width + 1.22, 0.11, 1.5, white);
  block(p, centre, 0, top - 0.05, width + 1.2, 0.12, 1.57, alloy);
  block(p, centre, 1.14, floor, 0.97 + width, 0.12, 0.96, alloy);
  block(p, centre, 1.59, top + 0.91, 0.95 + width, 0.071, 0.07, alloy);
  const count = Math.ceil(width / 2.4);
  for (let i = 0; i <= count; i++) {
    const x = lo + (i * width) / count;
    block(p, x, 1.59, floor, 0.085, height + 1, 0.08, alloy);
    if (i < count) beam(local(p, x, floor, 0.84), local(p, x + width / count, top, 0.84), 0.13, alloy);
    block(p, x, -0.94, top, 0.16, 0.11, 0.65, alloy);
    block(p, x, -1.23, top - 0.11, 0.27, 0.19, 0.15, dark);
  }
  const span = width + 0.96;
  sign(p, centre, -0.749, floor + 0.06, span, height - 0.12, banner);
  if (!start) return;
  block(p, 0, -0.33, floor - 1.19, 5.4, 1.23, 0.59, 0x11151a);
  block(p, 0, -0.62, floor - 0.12, 5.49, 0.11, 0.64, 0x1c2024);
  sign(p, 0, -0.64, floor - 1.1, 5.21, 1.02, start.material);
}

// just before the line somebody stands over the pit wall and waves the winner home.
export function rostrum(ctx) {
  const { track, block, solid, stone } = ctx;
  const line = track.at(-14),
    left = track.pits < 0,
    p = anchor(line, left ? -line.left.wall - 0.95 : line.right.wall + 0.95),
    floor = 2.1;
  // from here +x is the way to the road.
  if (!left) p.h += Math.PI;
  for (const x of [-0.66, 0.66]) {
    for (const a of [-0.9, 0.9]) block(p, x, a, -0.5, 0.07, floor + 1.56, 0.07, alloy);
    block(p, x, 0, floor + 1, 0.06, 0.06, 1.86, alloy);
  }
  block(p, 0, 0, floor - 0.09, 1.5, 0.09, 1.95, alloy);
  block(p, 0.68, 0, floor + 0.05, 0.04, 0.62, 1.86, white);
  block(p, 0.24, 0.1, floor, 0.3, 0.87, 0.37, dark);
  block(p, 0.24, 0.1, floor + 0.85, 0.4, 0.67, 0.47, 0xe74a0f);
  solid(local(p, 0.24, floor + 1.64, 0.1), 0.26, 0.32, 0.26, 0xd39878, 0, 0, 0, 340, stone);
  block(p, 0.24, 0.1, floor + 1.74, 0.26, 0.11, 0.27, white);
  ctx.flags.hold(p, 0.72, floor + 1.38, -0.06);
}

export function walls(ctx, sponsors, own) {
  const { track, quad } = ctx;
  // a street circuit brings its boards along and has no list of signs.
  const { panels = [], fit, followWall } = ctx.signs ?? signs[track.key] ?? {};
  // far from the road the wall has a corner at each station. a circuit can ask for boards that have theirs at the same places.
  const pace = fit ? track.step : 2;
  for (const [from, to, side, idx, tall] of own ?? panels) {
    const corner = (r, y) => onRoad(r, side * ((side < 0 ? r.left : r.right).wall - 0.051), y);
    const first = fit ? Math.round(from / pace) * pace : from;
    let way = (s) => s - from;
    // outside a tight bend a wall is up to 2.5 times as long as the lap beside it. there its letters follow the wall.
    if (followWall) {
      const ways = [0];
      for (let s = first; s < to; s += pace) ways.push(ways.at(-1) + corner(track.at(s), 0).distanceTo(corner(track.at(s + pace), 0)));
      way = (s) => ways[Math.round((s - first) / pace)];
    }
    const count = Math.round(way(to) / 9);
    const u = (s) => (way(s) / way(to)) * count * -side;
    for (let s = first; s < to; s += pace) {
      const p = track.at(s),
        q = track.at(s + pace);
      const height = tall ?? (side > 0 && s < 281 ? 1.13 : 0.94);
      quad(
        sponsors[idx],
        corner(p, 0.073),
        corner(q, 0.073),
        corner(q, height),
        corner(p, height),
        u(s),
        0,
        u(s + pace) - u(s),
        1,
      );
    }
  }
}

export async function signals(ctx) {
  const { track, label, turn } = ctx;
  // a circuit with its own scenery can bring its signs along.
  const { text, place, region, colours, start, bridges, banner = ["#182338", "#f6f6f1"], palette: make } = ctx.signs ?? signs[track.key];
  const palette = make?.(label) ?? [
    label(text, "#1b2534", "#f9f8f6", 10, true),
    label("EXACT  RACING", "#ab1b21", "#fffaf3", 9),
    label(place, colours[0], colours[1], 9),
    label("V   E   L   A     SPORT", "#f5f4e1", "#192030", 9),
    label(region, colours[2], "#faf6df", 9),
  ];
  await turn();
  const lights = startLights();
  rostrum(ctx);
  gantry(ctx, start, label(text, ...banner, 8, true), lights);
  for (const [s, i] of bridges) gantry(ctx, s, palette[i]);
  await turn();
  distances(ctx);
  await turn();
  walls(ctx, palette);
  const panels = lightPanels(ctx);
  return (state) => {
    lights.update(state);
    panels(state);
  };
}
