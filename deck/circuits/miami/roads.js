import * as T from "../../three.js";
import { panel } from "../../armco.js";
import { concrete, deep as shade, ink, plan, steel, teal, white } from "./site.js";

// the ramps of the motorway and the foot bridges. their lines, heights and widths come from the laser points, the
// turquoise girders from photographs.

// x, z and the height of the surface. a ramp stands on a bank between two walls up to `open`, and on girders after it.
const ramps = [
  {
    width: 15.4,
    open: 7,
    line: [
      [505, -38.6, 2.7], [540, -37.9, 4.2], [575, -36.6, 5.6], [610, -35.4, 7.2], [645, -34, 9.1], [680, -32.6, 10.8], [710, -31.4, 12.4], [735, -30.3, 13.6],
      [759, -29.1, 14.7], [783, -28.4, 15.9], [806.8, -27.6, 17], [830.1, -25.2, 18.1], [853.7, -20.9, 19.2], [876.4, -13, 19.9], [897.7, -2.1, 20.5],
      [917.4, 11.7, 20.8], [934.9, 28.1, 20.8], [949.9, 46.8, 20.7], [962.2, 67.4, 20.3], [971.1, 89.6, 19.6], [977.5, 112, 18.8], [981.2, 135.8, 17.7], [983, 150, 17],
    ],
  },
  {
    width: 13.2,
    open: 1.84,
    line: [
      [815, 43.5, 8.2], [838, 45.5, 9.6], [861, 45.2, 10.5], [881.3, 41.1, 10.9], [903.9, 33, 11.6], [923, 21.8, 12], [942.4, 6.7, 12.2], [958.3, -11.4, 12.1],
      [970.7, -31.3, 11.7], [979, -53.3, 11], [984.7, -76.8, 10.1], [985.8, -100.7, 8.8], [983.6, -124.6, 7.9], [980, -136, 7.4],
    ],
  },
  { width: 13.4, open: 0, deep: 1.4, line: [[812, -30.5, 6.6], [823.5, -36.4, 6.8], [836, -43.2, 6.9], [847, -49.5, 6.8], [857, -57, 6.4]] },
  { width: 13.2, open: 0, deep: 1.4, line: [[862, -69, 5.7], [874, -84, 5], [886, -102, 4.4], [896, -126, 3.6]] },
];

// blocks of pale stone in rows, as the walls of the ramps have them.
const masonry = (c) => {
  const { width, height } = c.canvas;
  c.fillStyle = "#c9c6bb";
  c.fillRect(0, 0, width, height);
  for (let row = 0; row < 4; row++)
    for (let k = -1; k < 5; k++) {
      const light = 74 + ((row * 7 + k * 5) % 6);
      c.fillStyle = `hsl(48 11% ${light}%)`;
      c.fillRect((k + (row % 2) / 2) * (width / 4) + 2, row * (height / 4) + 2, width / 4 - 4, height / 4 - 4);
    }
};

function ramp(ctx, ground, stone, { width, open, line, deep = 2.3 }) {
  const { quad, paint, block, track, clear } = ctx;
  const spots = line.map(([x, z, y]) => new T.Vector3(x, y, z)),
    curve = new T.CatmullRomCurve3(spots),
    count = Math.round(curve.getLength() / 6);
  // where the bank ends, as a part of the way.
  const lengths = curve.getLengths(200);
  const edge = open ? lengths[Math.round((open / (line.length - 1)) * 200)] / lengths.at(-1) : 0;
  const rows = Array.from({ length: count + 1 }, (_, i) => {
    const t = i / count,
      way = curve.getTangentAt(t);
    return { t, m: curve.getPointAt(t), side: new T.Vector3(-way.z, 0, way.x).normalize(), h: Math.atan2(way.x, -way.z) };
  });
  // a bank stands beside the lap for 250 m, and its wall may not come in front of the barrier.
  const beside = (v) => {
    for (const p of track.points) {
      const dx = v.x - p.x, dz = v.z - p.z;
      if (dx * dx + dz * dz > 900 || Math.abs(dx * Math.sin(p.h) - dz * Math.cos(p.h)) > 1.1) continue;
      const side = dx * Math.cos(p.h) + dz * Math.sin(p.h),
        past = side > 0 ? p.right.wall + 0.45 - side : -p.left.wall - 0.45 - side;
      if (side > 0 ? past > 0 : past < 0) v.set(v.x + past * Math.cos(p.h), v.y, v.z + past * Math.sin(p.h));
    }
    return v;
  };
  const at = ({ m, side, t }, out, up) => {
    const v = m.clone().addScaledVector(side, out).setY(m.y + up);
    return t <= edge + 1e-6 && Math.abs(out) > width / 4 ? beside(v) : v;
  };
  const half = width / 2,
    far = 1400;
  rows.slice(1).forEach((q, i) => {
    const p = rows[i],
      strip = (color, a, b, up, down = up, range = far) => quad(typeof color === "number" ? paint(color) : color, at(p, a, up), at(q, a, up), at(q, b, down), at(p, b, down), 0, 0, 1, 1, range);
    strip(0x8d8c86, -half, half, 0);
    for (const s of [-1, 1]) {
      // the parapet, and the edge of the slab below it.
      strip(0xd9d7ce, s * half, s * half, 1.05, -0.75);
      strip(0xcfcdc4, s * (half - 0.35), s * (half - 0.35), 1.05, 0);
      strip(0xe0ded6, s * half, s * (half - 0.35), 1.05);
    }
    if (q.t <= edge + 1e-6) {
      if (i % 3 === 0) clear({ x: p.m.x, z: p.m.z, h: p.h }, width, 20);
      for (const s of [-1, 1]) {
        const [a, b] = [at(p, s * (half - 0.15), -0.7), at(q, s * (half - 0.15), -0.7)],
          foot = ({ x, z }) => new T.Vector3(x, -1, z);
        quad(stone, foot(a), foot(b), b, a, i * 0.75, 0, 0.75, Math.max(a.y, b.y) / 6, far);
      }
      return;
    }
    // girders: the outer ones carry the colour of the town, and the light hardly reaches the ones between them.
    for (const s of [-1, 1]) {
      strip(teal, s * (half - 1.1), s * (half - 1.1), -0.75, -deep);
      strip(shade, s * (half - 1.1), s * (half - 1.7), -deep);
      strip(0x9b9a92, s * half, s * (half - 1.1), -0.75);
    }
    strip(0x5f625f, -half + 1.1, half - 1.1, -0.8);
    for (const s of [-0.36, 0, 0.36]) strip(0x0a4d57, s * (half - 1.1), s * (half - 1.1), -0.8, 0.1 - deep, 500);
  });
  // the end of the bank below the first girder.
  const first = rows.findLast(({ t }) => t <= edge + 1e-6);
  if (open) {
    const [a, b] = [-half, half].map((s) => beside(at(first, s, 0)));
    quad(stone, a.clone().setY(-1), b.clone().setY(-1), b.setY(first.m.y - 0.8), a.setY(first.m.y - 0.8), 0, 0, width / 8, first.m.y / 6, far);
  }
  // a pier every thirty metres, but never on the road or in front of its walls.
  for (let k = 5; k < rows.length - 1; k += 5) {
    const row = rows[k];
    if (row.t < edge + 0.02) continue;
    const clearing = (out) => {
      const spot = at(row, out, 0);
      return track.points.every((p) => {
        const dx = spot.x - p.x, dz = spot.z - p.z;
        if (dx * dx + dz * dz > 900) return true;
        const side = dx * Math.cos(p.h) + dz * Math.sin(p.h);
        return Math.abs(dx * Math.sin(p.h) - dz * Math.cos(p.h)) > 3 || side > p.right.wall + 2 || side < -p.left.wall - 2;
      });
    };
    if (![-4, 0, 4].every(clearing)) continue;
    const p = { x: row.m.x, z: row.m.z, y: 0, h: row.h },
      top = row.m.y - deep,
      low = Math.min(ground(p.x, p.z), top) - 1;
    if (top - low < 2.5) continue;
    block(p, 0, 0, top - 1.5, width - 1.6, 1.5, 1.7, concrete, 0, 1100);
    for (const s of [-3.4, 3.4]) block(p, s, 0, low, 1.5, top - 1.5 - low, 1.5, 0xb9b8af, 0, 1100);
  }
}

// a bridge for the people: both ends as x and z, the way its stairs turn at both ends, and its width.
const crossings = [
  [240.5, 131, 223, 166, 3.6], [237, 373, 289, 392, 5.4], [44, 414, 13, 470, 4.4], [-481, 247, -487, 291, 4.2], [-526, 391, -526, 422, 4.6],
  [306, 481, 308.5, 514, 5.4], [690, 327, 716, 361, 4.6], [835, 118, 835, 160, 3.6], [-101.5, -84, -106.5, 3, 6.6],
];

// steel with a net of dark green behind it.
const lattice = (c) => {
  const { width, height } = c.canvas;
  c.fillStyle = "rgba(24,44,40,.86)";
  c.fillRect(0, 0, width, height);
  c.strokeStyle = "#a9b0b2";
  c.lineWidth = 9;
  c.strokeRect(0, 0, width, height);
  c.lineWidth = 5;
  c.beginPath();
  c.moveTo(0, height);
  c.lineTo(width, 0);
  c.moveTo(0, height / 2);
  c.lineTo(width, height / 2);
  c.stroke();
};

function crossing(ctx, ground, net, [ax, az, bx, bz, width]) {
  const { track, quad, paint, block, beam, clear, label } = ctx;
  const long = Math.hypot(bx - ax, bz - az);
  let level = 0;
  for (const p of track.points) {
    const t = ((p.x - ax) * (bx - ax) + (p.z - az) * (bz - az)) / long ** 2;
    if (t > 0 && t < 1 && Math.abs((p.x - ax) * (bz - az) - (p.z - az) * (bx - ax)) / long < 4) level = Math.max(level, p.y);
  }
  // people walk 5.1 m above the road, behind boards of 2.8 m.
  const here = plan((ax + bx) / 2, (az + bz) / 2, level, Math.atan2(bz - az, bx - ax) / (Math.PI / 180)),
    { at, p } = here,
    half = long / 2,
    w = width / 2;
  const deck = 5.1, high = 7.9;
  const banner = label("MIAMI", "#0f8f98", "#fdfcf8", 6);
  quad(paint(0x747b7c), at(-half, -w, deck), at(half, -w, deck), at(half, w, deck), at(-half, w, deck), 0, 0, 1, 1, 900);
  quad(paint(0x59605f), at(-half, -w, deck - 0.7), at(half, -w, deck - 0.7), at(half, w, deck - 0.7), at(-half, w, deck - 0.7), 0, 0, 1, 1, 900);
  const signs = Math.max(1, Math.round(long / 17));
  for (const s of [-1, 1]) {
    // the letters read from the left to the right on both sides.
    const face = (u, up, out = 0.06) => at(u * s, s * (w + out), up);
    quad(paint(teal), face(-half, deck - 0.7, 0), face(half, deck - 0.7, 0), face(half, high, 0), face(-half, high, 0), 0, 0, 1, 1, 1100);
    for (let k = 0; k < signs; k++) {
      const u = ((k + 0.5) / signs - 0.5) * long;
      quad(banner, face(u - 6, deck + 0.2), face(u + 6, deck + 0.2), face(u + 6, deck + 2.2), face(u - 6, deck + 2.2), 0, 0, 1, 1, 700);
    }
    for (const up of [deck - 0.7, high]) beam(at(-half, s * w, up), at(half, s * w, up), 0.2, white, false, 800);
    for (let u = -half; u <= half; u += long / Math.round(long / 6)) beam(at(u, s * w, deck - 0.7), at(u, s * w, high), 0.14, steel, false, 420);
  }
  // a tower with stairs at each end.
  for (const s of [-1, 1]) {
    const spot = at(s * (half + 3.2), 0, 0),
      foot = ground(spot.x, spot.z) - level - 0.3,
      far = [half, half + 6.4].map((u) => u * s);
    clear({ ...p, x: spot.x, z: spot.z }, 6, width + 3);
    for (const side of [-1, 1]) {
      const v = side * (w + 0.9);
      quad(net, at(far[0], v, foot), at(far[1], v, foot), at(far[1], v, high), at(far[0], v, high), 0, 0, 3, 4, 700);
      for (const u of far) beam(at(u, v, foot), at(u, v, high + 0.2), 0.24, steel, false, 700);
    }
    for (const u of far) quad(net, at(u, -w - 0.9, foot), at(u, w + 0.9, foot), at(u, w + 0.9, u === far[0] ? deck - 0.8 : high), at(u, -w - 0.9, u === far[0] ? deck - 0.8 : high), 0, 0, 3, 4, 700);
    block({ ...p, y: level }, s * (half + 3.2), 0, deck - 0.25, 6.4, 0.25, width + 1.8, 0x747b7c, 0, 700);
    block({ ...p, y: level }, s * (half + 3.2), 0, foot, 7, 0.9, width + 2.4, ink, 0, 500);
  }
}

export async function bridges(ctx, ground) {
  const cloth = (draw, w, h) => {
    const map = panel(w, h, draw);
    map.wrapS = map.wrapT = T.RepeatWrapping;
    return new T.MeshLambertMaterial({ map, side: T.DoubleSide, transparent: draw === lattice, alphaTest: draw === lattice ? 0.01 : 0 });
  };
  const stone = cloth(masonry, 512, 256),
    net = cloth(lattice, 128, 128);
  for (const row of ramps) {
    ramp(ctx, ground, stone, row);
    await ctx.turn();
  }
  for (const row of crossings) crossing(ctx, ground, net, row);
  await ctx.turn();
}
