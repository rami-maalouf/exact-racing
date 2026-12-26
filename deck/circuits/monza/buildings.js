import * as T from "../../three.js";
import { panel } from "../../armco.js";
import { anchor, local } from "../kit.js";
import { approach, pitBoxes, pitRoad, team } from "../paddock.js";
import { hall } from "../support.js";

const white = 0xe9eae6,
  pale = 0xc7cac8,
  concrete = 0xb9b8b0,
  alloy = 0x9aa1a4,
  iron = 0x3a4147,
  ink = 0x1b2024;
// a roof from below. the light that comes up from the grass would make a white one yellow.
export const below = 0x4d5357;

// a piece of the straight as a frame of its own: s along the lap, metres to the right and up, all falling with the road.
function frame({ track, quad, solid }, from, to) {
  const middle = (from + to) / 2,
    p = anchor(track.at(middle)),
    pitch = Math.atan(p.grade);
  const at = (side, s, y) => local(p, side, y + (s - middle) * p.grade, s - middle);
  return {
    p,
    at,
    slab: (side, base, wide, high, color, a = from, b = to, range = 1500, roll = 0) =>
      solid(at(side, (a + b) / 2, base + high / 2), wide, high, b - a, color, p.h, pitch, roll, range),
    // a face that looks at the road, between two lines along it.
    pane: (material, [d, y], [e, z], a = from, b = to, repeat = 1, range = 1500) => {
      const flip = Math.sign(d || 1);
      const [u, v] = flip > 0 ? [b, a] : [a, b];
      quad(material, at(d, u, y), at(d, v, y), at(e, v, z), at(e, u, z), 0, 0, repeat, 1, range);
    },
  };
}

// glass between thin bars. one picture is four bays.
function glazing(top, low, bar) {
  const map = panel(512, 256, (c) => {
    for (let i = 0; i < 4; i++) {
      const sky = c.createLinearGradient(0, 0, 0, 256);
      sky.addColorStop(0, top);
      sky.addColorStop(1, low);
      c.fillStyle = sky;
      c.fillRect(i * 128, 0, 128, 256);
      c.fillStyle = `rgba(255,255,255,${0.04 + 0.05 * (i % 3)})`;
      c.fillRect(i * 128, 0, 128, 118);
    }
    c.fillStyle = bar;
    for (let i = 0; i <= 4; i++) c.fillRect(i * 128 - 3, 0, 6, 256);
    c.fillRect(0, 120, 512, 5);
    c.fillRect(0, 0, 512, 7);
  });
  map.wrapS = map.wrapT = T.RepeatWrapping;
  return new T.MeshStandardMaterial({ map, metalness: 0.45, roughness: 0.24, envMapIntensity: 1.1, side: T.DoubleSide });
}

// garages, over them a floor of glass that leans out over the lane, and on its roof open rows of seats below a white
// frame of steel. the picture of 2024 gives the plan, the laser its two heights: 9.4 m for the seats and 12.9 m for the roof.
function pitHouse(ctx, people) {
  const { block, beam, clear, random, label, paint } = ctx;
  const from = 0,
    to = 248,
    f = frame(ctx, from, to),
    { p, at, slab, pane } = f;
  clear({ ...local(p, 36), h: p.h }, 34, to - from + 14);
  const glass = glazing("#7f9c96", "#2c4744", "#d9dcd8"),
    shut = paint(0xd9dbd8);
  // the body, the slab over the garages and the terrace.
  slab(39.5, -1, 21, 9, 0x6c7274);
  slab(37.5, 3.9, 26, 0.5, white);
  slab(37.6, 7.9, 28, 0.5, white);
  pane(glass, [25.4, 4.4], [22.9, 7.9], from, to, 17);
  slab(23.4, 7.5, 0.5, 1.25, white);
  slab(23.3, 9.55, 0.07, 0.07, alloy);
  pane(glass, [50.2, 0.6], [50.2, 7.8], from, to, 17);
  // names on the edge of the terrace.
  const names = [
    label("MONZA", "#1b2534", "#f9f8f6", 9, true),
    label("EXACT  RACING", "#ab1b21", "#fffaf3", 9),
    label("B  R  I  A  N  Z  A", "#0f5134", "#f6f3e4", 9),
    label("V E L A   SPORT", "#f5f4e1", "#192030", 9),
  ];
  for (let s = 8, i = 0; s + 10 < to; s += 14.5, i++) pane(names[i % 4], [23.12, 7.55], [23.12, 8.7], s, s + 10.4);
  // garages.
  const count = 40,
    bay = (to - from - 10) / count;
  for (let i = 0; i < count; i++) {
    const s = from + 5 + (i + 0.5) * bay,
      tint = team[(i >> 2) % team.length],
      open = i % 6 !== 4;
    slab(27.2, -0.3, 0.3, 4.2, open ? ink : 0xc9ccca, s - bay / 2 + 0.3, s + bay / 2 - 0.3, 700);
    slab(26.2, 3.05, 0.35, 0.85, tint, s - bay / 2 + 0.25, s + bay / 2 - 0.25, 900);
    slab(26.4, -0.4, 0.9, 4.4, white, s - bay / 2 - 0.25, s - bay / 2 + 0.25, 900);
    if (!open) continue;
    slab(26.8, 0, 0.5, 1.05, tint, s - 0.6, s + 1.4, 420);
    slab(26.9, 2.9, 0.1, 0.08, 0xf6f2e2, s - 2, s + 2, 420);
    for (let k = 0; k < 2; k++) {
      const q = at(25.6 - random() * 1.6, s - 1.6 + k * 1.3, 0);
      people.wait({ x: q.x, z: q.z, h: p.h + Math.PI }, q.y - 0.05);
    }
  }
  // seats on the terrace, in blocks between the stairs.
  const turned = { ...p, h: p.h + Math.PI },
    middle = (from + to) / 2;
  for (let row = 0; row < 9; row++) {
    const side = 25.4 + row * 1.0,
      y = 8.4 + row * 0.3;
    slab(side + 0.5, y - 0.4, 1, 0.4, row % 2 ? 0xa9adad : 0xb7baba, 12, 238, 900);
    slab(side + 0.62, y, 0.34, 0.36, 0x9aa2a6, 12, 238, 500);
    for (let s = 13; s < 237; s += 0.64) if (s % 24 > 1.5 && random() < 0.7) people.seat(turned, -(side + 0.5), middle - s, p.y + y + 0.02 + (s - middle) * p.grade, 0, 0.55);
  }
  slab(44, 8.4, 12, 2.9, 0x7f8686, 12, 238);
  // the roof of white bars, with sheets between them.
  const lid = paint(0xd6d8d4),
    ceiling = paint(below);
  for (let s = 11.5, k = 0; s < 238; s += 11.35, k++) {
    const end = s + 11.35;
    for (const [d, y, e, z] of [[24.4, 12.2, 36, 13], [36, 13, 50, 12.1]]) {
      ctx.quad(lid, at(d, s, y), at(d, end, y), at(e, end, z), at(e, s, z), 0, 0, 1, 1, 1500);
      ctx.quad(ceiling, at(d, s, y - 0.06), at(d, end, y - 0.06), at(e, end, z - 0.06), at(e, s, z - 0.06), 0, 0, 1, 1, 900);
      beam(at(d, s, y + 0.35), at(e, s, z + 0.35), 0.2, white, false, 1300);
      beam(at(d, s, y - 0.25), at(e, s, z - 0.25), 0.14, white, false, 700);
      for (let i = 0; i < 6; i++) {
        const v = (t, up) => at(d + (e - d) * t, s, y + (z - y) * t + up);
        beam(v(i / 6, i % 2 ? 0.35 : -0.25), v((i + 1) / 6, i % 2 ? -0.25 : 0.35), 0.09, white, false, 420);
      }
    }
    for (const d of [27.4, 36, 49]) beam(at(d, s, 8.2), at(d, s, d === 36 ? 12.9 : 12.2), 0.24, white, true, 1000);
    beam(at(27.4, s, 10.6), at(24.4, s, 12.1), 0.12, white, true, 700);
  }
  for (const [d, y] of [[24.4, 12.4], [36, 13.3], [50, 12.4]]) slab(d, y, 0.2, 0.2, white, 11.5, 238.5, 1300);
  // a round stair tower stands at both ends.
  for (const s of [2.2, 246]) {
    const foot = at(36, s, -1);
    ctx.mesh(new T.CylinderGeometry(5, 5, 13.4, 28, 1, true).translate(foot.x, foot.y + 6.7, foot.z), glass, 1500);
    for (const y of [0.6, 4.6, 8.6, 12.6]) ctx.mesh(new T.CylinderGeometry(5.35, 5.35, 0.7, 28).translate(foot.x, foot.y + y, foot.z), shut, 1500);
    ctx.mesh(new T.TorusGeometry(4.2, 0.5, 8, 28).rotateX(Math.PI / 2).translate(foot.x, foot.y + 13.3, foot.z), shut, 1500);
  }
}

// the round stage of the winners hangs over the wall of the pits, and a bridge leads to it from the terrace.
function podium(ctx) {
  const { track, beam, quad, label, paint, block } = ctx,
    s = 36,
    p = anchor(track.at(s)),
    centre = local(p, 14.2, 0),
    r = 4.9,
    floor = 5.6;
  const ring = (a, y, k = 1) => new T.Vector3(centre.x + r * k * Math.cos(p.h + a), centre.y + y, centre.z + r * k * Math.sin(p.h + a));
  const disc = (y, high, k, color) => ctx.mesh(new T.CylinderGeometry(r * k, r * k * 0.94, high, 40).translate(centre.x, centre.y + y + high / 2, centre.z), paint(color), 1500);
  disc(floor - 0.75, 0.75, 1, white);
  disc(floor, 0.06, 0.95, 0x3b3f42);
  disc(-0.5, floor, 0.16, pale);
  // the rail runs around the side of the road, the wall with the name around the side of the pits.
  const name = label("EXACT  RACING", "#f4f2ea", "#ab1b21", 3.6),
    blank = paint(0x2a3036);
  for (let i = 0; i < 32; i++) {
    const [a, b] = [(i / 32) * 2 * Math.PI, ((i + 1) / 32) * 2 * Math.PI],
      back = Math.cos((a + b) / 2) > 0.35;
    if (back) {
      const u = (a > Math.PI ? a - 2 * Math.PI : a) / 2.42 + 0.5;
      quad(name, ring(a, floor, 0.93), ring(b, floor, 0.93), ring(b, floor + 3, 0.93), ring(a, floor + 3, 0.93), u, 0, 0.0811, 1, 1000);
      quad(blank, ring(a, floor, 0.97), ring(b, floor, 0.97), ring(b, floor + 3.1, 0.97), ring(a, floor + 3.1, 0.97), 0, 0, 1, 1, 1000);
    } else {
      for (const y of [0.45, 0.8, 1.15]) beam(ring(a, floor + y), ring(b, floor + y), 0.07, white, true, 700);
      beam(ring(a, floor), ring(a, floor + 1.15), 0.06, white, true, 500);
    }
  }
  // three steps, and a half roof on two posts.
  for (const [along, high] of [[-1.6, 0.35], [0, 0.6], [1.6, 0.25]]) block({ ...centre, h: p.h }, 1.4, along, floor, 1.2, high, 1.5, white, 0, 500);
  disc(floor + 3.6, 0.3, 0.98, white);
  disc(floor + 3.56, 0.03, 0.93, below);
  for (const a of [-1.15, 1.15]) beam(ring(a, floor, 0.95), ring(a, floor + 3.7, 0.95), 0.2, white, true, 900);
  for (const along of [-1, 1]) {
    beam(local(p, 18.6, floor + 0.2, along), local(p, 23.6, 8.1, along), 0.22, white, false, 900);
    beam(local(p, 18.6, floor + 1.3, along), local(p, 23.6, 9.2, along), 0.08, white, false, 600);
  }
  quad(paint(0x8b9194), local(p, 18.6, floor + 0.15, -1), local(p, 18.6, floor + 0.15, 1), local(p, 23.6, 8, 1), local(p, 23.6, 8, -1), 0, 0, 1, 1, 900);
}

// a narrow house of glass over the fence, with a stair at its foot. the laser gives its height, and how far the roof reaches.
function tower(ctx, s, side, tall, round) {
  const { track, block, beam, clear, paint, mesh } = ctx,
    p = anchor(track.at(s), side, 0),
    glass = glazing("#8fb4c4", "#27414f", "#e6e8e4"),
    low = round ? 6.2 : 4.6;
  clear(p, 8, 8);
  if (round) {
    const at = (r, y, high, material) => mesh(new T.CylinderGeometry(r, r, high, 24, 1, high > 1 && material === glass).translate(p.x, p.y + y + high / 2, p.z), material, 2200);
    at(1.25, -1, low + 1, paint(white));
    at(3.1, low, tall - low, glass);
    for (let y = low - 0.2; y <= tall; y += (tall - low) / 5) at(3.25, y, y > tall - 1 ? 0.7 : 0.55, paint(white));
    block(p, 3.1, 0, low, 0.9, tall - low + 0.5, 2.2, white, 0, 2200);
  } else {
    block(p, 0, 0, low - 0.4, 4.6, 0.6, 5.6, white, 0, 2200);
    for (const [x, z] of [[-2, -2.4], [2, -2.4], [-2, 2.4], [2, 2.4]]) block(p, x, z, -1, 0.5, tall + 1, 0.5, white, 0, 2200);
    block(p, -1.4, 0, -1, 1.5, tall, 2, pale, 0, 1600);
    const floors = 3,
      high = (tall - low) / floors;
    for (let i = 0; i < floors; i++) {
      const y = low + i * high;
      for (const k of [0, 1, 2, 3]) {
        const q = { ...p, h: p.h + (k * Math.PI) / 2 },
          [d, long] = k % 2 ? [2.6, 4.4] : [2.1, 5.2];
        ctx.facade(q, d, 0, y + 0.3, long, high - 0.3, glass, 0, 1);
      }
      block(p, 0, 0, y, 4.5, 0.3, 5.5, white, 0, 1600);
    }
    // a wide deck lies on top, and its roof reaches out over the verge.
    block(p, 0, 0, tall, 5.2, 0.4, 6.2, white, 0, 2200);
    block(p, 0, 0, tall + 0.4, 4, 2.1, 5, 0x2b3942, 0, 1600);
    block(p, 1.7, 0, tall + 2.5, 8.2, 0.35, 5.8, white, 0, 2200);
    for (const z of [-2.4, 2.4]) beam(local(p, 2.2, tall + 0.6, z), local(p, 5.4, tall + 2.4, z), 0.2, white, false, 900);
  }
  // the stair leads away from the road.
  const way = Math.sign(side);
  for (const along of [-0.7, 0.7]) {
    beam(local(p, way * 2.4, low, along), local(p, way * 11, 0, along), 0.22, white, false, 900);
    beam(local(p, way * 2.4, low + 1.05, along), local(p, way * 11, 1.05, along), 0.08, white, false, 600);
  }
  for (let i = 0; i < 18; i++) block(p, way * (2.6 + i * 0.47), 0, low - 0.25 - i * 0.345, 0.42, 0.07, 1.4, alloy, 0, 420);
}

// the tall white hall after the pits: two long vaults, and terraces with glass that look at the straight.
function whiteHall(ctx) {
  const { clear, quad, paint } = ctx,
    from = 254.5,
    to = 345,
    f = frame(ctx, from, to),
    { p, at, slab, pane } = f,
    glass = glazing("#a9bfc6", "#38525c", "#eceeea");
  clear({ ...local(p, 37), h: p.h }, 34, to - from + 8);
  slab(37.6, -1, 29.6, 16, 0xd5d7d2);
  for (const y of [0.4, 4.8, 9.2]) {
    pane(glass, [22.6, y + 0.4], [22.6, y + 3.9], from + 1, to - 1, 7);
    slab(21.9, y + 3.9, 2.2, 0.5, white);
    slab(20.9, y + 5.35, 0.07, 0.07, alloy, from, to, 700);
    for (let s = from + 1; s <= to; s += 5.9) slab(21.1, y - 0.2, 0.3, 4.4, white, s - 0.15, s + 0.15, 1100);
  }
  const lid = paint(0xeceeea),
    shade = paint(0xc9ccc8);
  for (const d of [22.2, 37.6]) {
    const rib = (t) => [d + 15.2 * t, 15.2 + 3.4 * Math.sin(Math.PI * t)];
    for (let i = 0; i < 8; i++) {
      const [u, y] = rib(i / 8),
        [v, z] = rib((i + 1) / 8);
      quad(lid, at(u, from, y), at(u, to, y), at(v, to, z), at(v, from, z), 0, 0, 1, 1, 1600);
      for (const s of [from, to]) quad(shade, at(u, s, 14.8), at(v, s, 14.8), at(v, s, z), at(u, s, y), 0, 0, 1, 1, 1600);
    }
  }
}

// eight white tents with sharp tops in one row.
function tents(ctx) {
  const { quad, paint, beam, clear } = ctx,
    f = frame(ctx, 367, 439),
    { p, at } = f,
    cloth = paint(0xf0f0ea);
  clear({ ...local(p, 27), h: p.h }, 16, 74);
  for (let i = 0; i < 8; i++) {
    const [a, b] = [367 + i * 9, 376 + i * 9],
      [near, away] = [20.4, 31.6],
      top = at(26, a + 4.5, 7.4),
      mid = (u, v) => u.clone().lerp(v, 0.5);
    const c = [at(near, a, 3.2), at(near, b, 3.2), at(away, b, 3.2), at(away, a, 3.2)];
    c.forEach((v, k) => {
      const w = c[(k + 1) % 4],
        // the cloth hangs in a hollow between its rim and its top.
        [vv, ww] = [mid(v, top), mid(w, top)].map((q) => q.setY(q.y - 0.75));
      quad(cloth, v, w, ww, vv, 0, 0, 1, 1, 900);
      quad(cloth, vv, ww, top, top, 0, 0, 1, 1, 900);
      beam(v.clone().setY(v.y - 3.6), v, 0.12, alloy, true, 500);
    });
    beam(top, top.clone().setY(top.y + 0.8), 0.1, alloy, true, 500);
  }
}

// the yellow house of the club opposite the end of the pits, with a round bay in its middle.
function club(ctx, ground) {
  const { block, mesh, paint, clear } = ctx,
    f = frame(ctx, 276, 344),
    { p, slab, pane, at } = f,
    glass = glazing("#7d929a", "#33454c", "#ecd06a"),
    yellow = 0xe2bb3c;
  clear({ ...local(p, -40), h: p.h }, 18, 72);
  slab(-41, -1, 13, 16.2, 0xe4dfcd);
  for (let i = 0; i < 4; i++) {
    pane(glass, [-34.3, 1.2 + i * 3.7], [-34.3, 3.7 + i * 3.7], 277, 343, 5);
    slab(-34.1, 3.7 + i * 3.7, 0.9, 0.95, yellow);
  }
  slab(-41, 15.2, 14.2, 0.45, 0x8a7d6c);
  const mid = at(-33.6, 310, -1);
  mesh(new T.CylinderGeometry(4, 4, 18.5, 24).translate(mid.x, mid.y + 9.2, mid.z), paint(yellow), 1300);
  for (let i = 0; i < 4; i++) mesh(new T.CylinderGeometry(4.05, 4.05, 2.2, 24, 1, true).translate(mid.x, mid.y + 3.4 + i * 3.7, mid.z), glass, 1300);
  block({ ...p, ...{ x: mid.x, z: mid.z, y: mid.y } }, 0, 0, 18.4, 7, 0.4, 7, white, 0, 1300);
}

// two foot bridges cross the last straight on thin steel, and people walk over them.
function footbridges(ctx) {
  const { track, beam, block, clear, paint, quad, label } = ctx;
  for (const [s, from, to, wide, name] of [[4437.5, -20, 24, 5.4, "MONZA"], [4730, -20.5, 23, 5, "EXACT  RACING"]]) {
    const p = anchor(track.at(s)),
      low = 5.7;
    block(p, (from + to) / 2, 0, low, to - from, 0.35, wide, 0x7b8184, 0, 1300);
    for (const along of [-wide / 2, wide / 2]) {
      for (const y of [low, low + 1.95]) beam(local(p, from, y, along), local(p, to, y, along), 0.26, 0x68737a, false, 1300);
      const n = 18;
      for (let i = 0; i < n; i++) {
        const [a, b] = [from + ((to - from) * i) / n, from + ((to - from) * (i + 1)) / n];
        beam(local(p, a, i % 2 ? low + 1.95 : low, along), local(p, b, i % 2 ? low : low + 1.95, along), 0.14, 0x68737a, false, 700);
        beam(local(p, a, low, along), local(p, a, low + 1.95, along), 0.1, 0x68737a, false, 600);
      }
      for (const d of [-13, 13]) block(p, d, along, -1.5, 0.4, low + 1.5, 0.4, 0x68737a, 0, 1000);
      // the name looks at the drivers who come.
      const sign = label(name, "#ab1b21", "#fffaf3", 9),
        out = along + Math.sign(along) * 0.2;
      const at = (d, y) => local(p, d * Math.sign(along), y, out);
      quad(sign, at(7.5, low - 0.1), at(-7.5, low - 0.1), at(-7.5, low + 1.6), at(7.5, low + 1.6), 0, 0, 1, 1, 1300);
    }
    // stairs at both ends, along the road.
    for (const d of [from, to]) {
      for (let i = 0; i < 16; i++) block(p, d, wide / 2 + i * 0.55, low - (i + 1) * 0.36, 2, 0.09, 0.5, alloy, 0, 420);
      for (const e of [d - 1, d + 1]) {
        beam(local(p, e, low - 0.15, wide / 2 - 0.3), local(p, e, low - 6, wide / 2 + 8.7), 0.24, 0x68737a, false, 700);
        beam(local(p, e, low + 0.95, wide / 2 - 0.3), local(p, e, low - 4.9, wide / 2 + 8.7), 0.08, 0x68737a, false, 500);
      }
    }
    clear({ ...local(p, from), h: p.h }, 5, 22);
    clear({ ...local(p, to), h: p.h }, 5, 22);
  }
}

// the roof of the garden inside the last turns is one sheet that hangs between four corners.
function canopy(ctx, ground) {
  const { track, quad, paint, beam, clear } = ctx,
    p = track.at(4388),
    q = { ...local(p, 58), h: p.h },
    cloth = paint(0xb9bcb8);
  q.y = ground(q.x, q.z);
  clear(q, 36, 54);
  const at = (d, a) => local(q, 17 * d * (1 - Math.abs(a)), 5.4 + 2.2 * (a * a) - 1.4 * d * d, 27 * a);
  const n = 10;
  for (let i = -n; i < n; i++)
    for (const [d, e] of [[-1, -0.33], [-0.33, 0.33], [0.33, 1]]) quad(cloth, at(d, i / n), at(e, i / n), at(e, (i + 1) / n), at(d, (i + 1) / n), 0, 0, 1, 1, 800);
  for (const [d, a] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) beam(at(d, a).setY(q.y - 1), at(d, a), 0.4, white, true, 600);
}

// tall poles with lamps and horns behind the fence of the straight. four of their shades lie in the picture, and the others
// stand at the same distance.
function poles(ctx, ground) {
  const { track, beam, solid } = ctx,
    horn = new T.CylinderGeometry(0.4, 0.14, 1, 10);
  for (const [from, to, side] of [[-150, 560, -17], [4460, 5120, -13.5], [4460, 4700, 16]])
    for (let s = from; s < to; s += 49) {
      const p = track.at(s),
        q = { ...local(p, side), h: p.h };
      // the run-off after the last turn is wider than the poles are far.
      if (ctx.built(q.x, q.z) || Math.abs(side) < (side < 0 ? p.left : p.right).wall + 0.6) continue;
      q.y = ground(q.x, q.z);
      beam(local(q, 0, -1), local(q, 0, 11), 0.22, 0x8f9695, true, 900);
      for (let i = 0; i < 6; i++) solid(local(q, i % 2 ? 0.45 : -0.45, 9.4 + 0.6 * Math.floor(i / 2), 0), 0.8, 0.5, 0.8, 0xd9dad5, q.h, 0, i % 2 ? 1.3 : -1.3, 500, horn);
    }
}

export function buildings(ctx, people, ground) {
  const { track, block } = ctx;
  approach(ctx, -97, -60, true);
  pitRoad(ctx, -60, 347, 20.3);
  pitBoxes(ctx, 14, 240);
  // the ground before the garages.
  const f = frame(ctx, 0, 347);
  f.slab(24, -1.2, 7.6, 1.13, 0x9c9d98);
  pitHouse(ctx, people);
  podium(ctx);
  tower(ctx, 1.4, -11.9, 13.1, false);
  tower(ctx, 586, -13, 16, true);
  whiteHall(ctx);
  tents(ctx);
  club(ctx, ground);
  footbridges(ctx);
  canopy(ctx, ground);
  poles(ctx, ground);
  // the hall behind the stands of the last straight.
  const p = track.at(4468),
    q = local(p, 73);
  hall(ctx, ground, q.x, q.z, p.h, 52, 36, 6);
}
