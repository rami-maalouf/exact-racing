import * as T from "../../three.js";
import { wing } from "../../survey/silverstone-roofs.js";
import { local } from "../kit.js";
import { pitBoxes, team } from "../paddock.js";

// the wing and the pits before it. the survey gives the roof, and the heights of the storeys below it are an estimate.
const level = 146.5,
  place = { x: 142.8, z: -124.9, y: 0, h: 0.595 };
const white = 0xdfe2e3,
  black = 0x24292d,
  ink = 0x1d2226,
  steel = 0x5b646b;

const at = (across, height, along) => local(place, across, height, along);

// the profile of the roof between two measured ones.
function roofAt(along) {
  const i = Math.max(
    0,
    Math.min(
      wing.length - 2,
      wing.findIndex((row) => row[0] > along) - 1,
    ),
  );
  const [a, b] = [wing[i], wing[i + 1]],
    t = Math.max(0, Math.min(1, (along - a[0]) / (b[0] - a[0])));
  return a.map((v, k) => v + (b[k] - v) * t);
}

function roof(ctx) {
  const { quad } = ctx;
  const skin = new T.MeshStandardMaterial({
    color: 0xc4c9cc,
    metalness: 0.42,
    roughness: 0.46,
    envMapIntensity: 0.9,
    side: T.DoubleSide,
  });
  const below = ctx.paint(0x9ba1a5),
    edge = ctx.paint(white),
    red = ctx.paint(0xb3202a);
  const under = ({ low }, t) => low[0].clone().lerp(low[1], t).add(new T.Vector3(0, -0.06, 0));
  // the front, the ridge and the back, over a soffit that is thin at the edges.
  const section = ([along, a, ah, b, bh, c, ch]) => ({
    top: [at(a, ah, along), at(b, bh, along), at(c, ch, along)],
    low: [at(a + 0.25, ah - 0.85, along), at(b, bh - 1.7, along), at(c - 0.25, ch - 0.85, along)],
  });
  const rows = wing.map(section);
  // the first profile is the tip.
  for (let i = 1; i < rows.length; i++) {
    const p = rows[i - 1],
      q = rows[i];
    for (const k of [0, 1]) {
      quad(skin, p.top[k], q.top[k], q.top[k + 1], p.top[k + 1], 0, 0, 1, 1, 1600);
      quad(below, p.low[k + 1], q.low[k + 1], q.low[k], p.low[k], 0, 0, 1, 1, 1100);
    }
    quad(edge, p.low[0], q.low[0], q.top[0], p.top[0], 0, 0, 1, 1, 1600);
    // the red line under the front of the roof.
    quad(red, under(p, 0.01), under(q, 0.01), under(q, 0.1), under(p, 0.1), 0, 0, 1, 1, 1100);
    quad(edge, q.low[2], p.low[2], p.top[2], q.top[2], 0, 0, 1, 1, 1600);
  }
  const end = rows.at(-1);
  for (const k of [0, 1]) quad(edge, end.low[k], end.low[k + 1], end.top[k + 1], end.top[k], 0, 0, 1, 1, 1600);
}

function storeys(ctx) {
  const { block, quad, glass, clear, random, solid, stone } = ctx;
  const base = { ...place, y: level },
    from = -166,
    to = 172,
    bay = 8.45;
  clear({ ...at(2, 0, 0), h: place.h }, 32, 392);
  const back = 12.2,
    floor = 4.7;
  const panel = ctx.paint(0xa9afb3),
    dark = ctx.paint(0x30383e);
  for (let i = 0, a = from + bay / 2; a < to; i++, a += bay) {
    const profile = roofAt(a),
      wall = profile[1] + 3.6,
      depth = back - wall,
      middle = (back + wall) / 2,
      tint = team[Math.floor(i / 4) % team.length];
    // the garages, with a terrace on top.
    block(base, middle, a, -3, depth, 3 + floor, bay, 0x8b9194, 0, 900);
    block(base, middle - 1.7, a, floor, depth + 3.4, 0.42, bay + 0.02, white, 0, 900);
    block(base, wall - 0.05, a, 0, 0.3, 3.7, bay - 0.9, ink, 0, 620);
    block(base, wall - 0.12, a, 3.72, 0.4, 0.62, bay - 0.7, tint, 0, 620);
    block(base, wall - 0.2, a - bay / 2, 0, 0.7, floor, 0.62, black, 0, 620);
    // the grey panels before the terrace, with their joints and the rail.
    block(base, wall - 3.2, a, floor - 0.2, 0.2, 2.5, bay + 0.02, 0xa3a8ab, 0, 1000);
    for (const b of [-bay / 2, 0]) block(base, wall - 3.31, a + b, floor - 0.2, 0.04, 2.5, 0.07, 0x6d7478, 0, 420);
    block(base, wall - 3.31, a, floor + 1.05, 0.04, 0.06, bay, 0x6d7478, 0, 420);
    block(base, wall - 3.2, a, floor + 2.55, 0.06, 0.07, bay, steel);
    if (i % 5 === 4) {
      // a closed door.
      block(base, wall - 0.24, a, 0, 0.12, 3.68, bay - 1, 0xb9bec0);
      for (let j = 1; j < 6; j++) block(base, wall - 0.32, a, j * 0.6, 0.06, 0.05, bay - 1, 0x82898c);
    } else {
      block(base, wall - 0.22, a, 3.3, 0.06, 0.09, bay * 0.55, 0xf2eddb);
      block(base, wall - 0.3, a + 1.4, 0, 0.6, 1.05, 1.9, tint);
      block(base, wall - 0.25, a - 2.6, 0, 0.4, 1.9, 0.8, white);
      for (let j = 0; j < 3; j++) {
        const x = wall - 0.7 - random() * 1.8,
          b = a - 1.6 + j * 0.9;
        block(base, x, b, 0.06, 0.34, 0.86, 0.4, ink);
        block(base, x, b, 0.92, 0.42, 0.62, 0.46, j === 1 ? 0x2a3038 : tint);
        solid(local(base, x, 1.72, b), 0.26, 0.3, 0.27, 0xc3957d, 0, 0, 0, 340, stone);
      }
    }
    // glass from the terrace up to the roof, on both sides, with a dark band where the upper floor lies.
    for (const [face, low, high, sill] of [
      [wall + 0.6, profile[1] + 1.4, profile[2] - 0.8, floor + 0.42],
      [back, profile[5] - 1.6, profile[6] - 0.9, 0.6],
    ]) {
      const a0 = a - bay / 2,
        a1 = a + bay / 2,
        lean = low - face,
        foot = level + sill,
        rise = high - foot,
        point = (t, b) => at(face + lean * t, foot + rise * t, b);
      quad(glass, point(0, a0), point(0, a1), point(1, a1), point(1, a0), 0, 0, 1, 1, 1000);
      const storey = Math.min(0.62, 3.6 / rise);
      const push = face < 0 ? -0.08 : 0.08;
      const band = (t, b) => point(t, b).add(at(push, 0, 0).sub(at(0, 0, 0)));
      quad(dark, band(storey, a0), band(storey, a1), band(storey + 0.8 / rise, a1), band(storey + 0.8 / rise, a0), 0, 0, 1, 1, 760);
      for (const b of [a0, a]) quad(panel, band(0, b), band(0, b + 0.16), band(1, b + 0.16), band(1, b), 0, 0, 1, 1, 620);
    }
  }
  // the two ends.
  for (const a of [from, to]) {
    const [, front, fh, , , , bh] = roofAt(a),
      wall = front + 3.6;
    // a wall as high as the garages, and glass between posts above it.
    const sill = level + floor,
      out = a === from ? -0.1 : 0.1,
      head = (x) => fh - 0.8 + ((bh - fh) * (x - wall)) / (back - wall);
    quad(panel, at(wall, level - 3, a), at(back, level - 3, a), at(back, sill, a), at(wall, sill, a), 0, 0, 1, 1, 1000);
    quad(glass, at(wall, sill, a), at(back, sill, a), at(back, bh - 0.8, a), at(wall, fh - 0.8, a), 0, 0, 1, 1, 1000);
    for (let x = wall; x <= back + 0.1; x += (back - wall) / 7) ctx.beam(at(x, sill, a + out), at(x, head(x), a + out), 0.2, white, false, 700);
    for (const y of [sill, sill + 3.7]) ctx.beam(at(wall, y, a + out), at(back, y, a + out), 0.34, white, false, 700);
    for (const x of [-4, 3, 9]) block(base, x, a + out, 0, 3.2, 3.3, 0.16, ink, 0, 620);
  }
  // a leg carries the tip.
  for (const across of [-9, -2]) ctx.beam(at(across, level - 2, -168), at(-13, 166, -172), 0.9, 0xc4c9cc, true, 900);
}

// the lane of the pits is level, while the road climbs four metres past it.
function lane(ctx) {
  const { track, quad, paint, clear } = ctx;
  // slabs of concrete before the garages, a blue line, and the dark lane beside the wall.
  const slabs = 0xa9a596;
  // the lines run along the building, and the road leaves it at an angle. so they count from the garages.
  const bands = [
    [0, slabs],
    [2, white],
    [2.15, slabs],
    [7.6, white],
    [7.75, 0x2c55b8],
    [8.95, white],
    [9.1, 0x5b5d5f],
  ];
  const cs = Math.cos(place.h),
    sn = Math.sin(place.h);
  const section = (s) => {
    const p = track.at(s),
      wall = p.right.wall + 0.34,
      edge = (d) => ({ x: p.x + d * Math.cos(p.h), z: p.z + d * Math.sin(p.h) });
    const o = edge(0),
      across = (o.x - place.x) * cs + (o.z - place.z) * sn;
    // the front of the garages.
    const far = (-7.6 - across) / Math.cos(p.h - place.h);
    const spot = (d, y = level) => {
      const { x, z } = edge(d);
      return new T.Vector3(x, y, z);
    };
    const road = p.y + p.bank * p.right.wall;
    return { spot, wall, far, road };
  };
  const from = 0,
    to = 384,
    face = paint(0xa3a5a3);
  let p = section(from);
  for (let s = from; s < to; s += 4) {
    const q = section(s + 4);
    bands.forEach(([d, colour], i) => {
      const start = (r) => Math.max(r.wall, i ? r.far - d : r.far + 5),
        next = bands[i + 1]?.[0],
        end = (r) => (next === undefined ? r.wall : Math.max(r.wall, r.far - next));
      quad(paint(colour), p.spot(end(p)), q.spot(end(q)), q.spot(start(q)), p.spot(start(p)));
    });
    // the wall holds the lane up at one end and the road at the other.
    const low = (r) => Math.min(r.road, level) - 0.6,
      high = (r) => Math.max(r.road, level) + 1.08;
    quad(face, p.spot(p.wall, low(p)), q.spot(q.wall, low(q)), q.spot(q.wall, high(q)), p.spot(p.wall, high(p)));
    if ((s - from) % 16 === 0) clear({ ...p.spot((p.wall + p.far) / 2), h: track.at(s).h }, p.far - p.wall, 20);
    p = q;
  }
}

export function pits(ctx) {
  roof(ctx);
  storeys(ctx);
  lane(ctx);
  pitBoxes(ctx, 24, 330, level + 0.02);
}
