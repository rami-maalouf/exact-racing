import * as T from "../../three.js";
import { panel } from "../../armco.js";
import { anchor, local } from "../kit.js";
import { approach, pitBoxes, pitRoad } from "../paddock.js";
import { screens } from "../support.js";

const white = 0xe7e8e5,
  pale = 0xc9ccca,
  concrete = 0xaeb0ab,
  iron = 0x3a4147,
  ink = 0x1c2126;
const doors = [0xd7d9d6, 0x243a5c, 0x8f1f28, 0x2b3035, 0xd9822b, 0x1f6a63, 0xb9c0c4, 0x3b2f4a];

// the outline of the silver shell around both ends and the rear, and how far the front of the first floor stands from
// the middle of the road: metres along the lap and to the right, from the picture from the air. the steps of the front
// and all heights are an estimate from photographs.
const rim = [
  [-8, 28.4], [-12.5, 28.6], [-15.4, 32], [-16.3, 38], [-16.3, 44.7], [-13.6, 52.4], [-7.9, 57.2], [2.7, 58.2], [60, 58.2],
  [160, 58.2], [260, 58.2], [321.6, 58.2], [331, 57], [336.6, 52.4], [339.4, 44], [340, 34], [338, 29], [334, 27.8], [327, 27.8],
];
const steps = [[-8, 21, 28.4], [21, 115, 30], [115, 215, 31], [215, 297, 30], [297, 327, 28.2]];

// garages, a floor of glass behind a balcony, an open terrace with seats, and a floor set back below one thin roof.
// the straight falls three metres in a hundred, and the building falls with it.
function building(ctx, people) {
  const { track, solid, block, quad, label, paint, clear, mesh } = ctx;
  const from = -8,
    to = 327,
    middle = (from + to) / 2,
    span = to - from,
    front = 28.4,
    back = 51.5;
  const p = anchor(track.at(middle));
  const pitch = Math.atan(p.grade);
  const at = (side, s, y) => local(p, side, y + (s - middle) * p.grade, s - middle);
  const slab = (side, base, wide, high, color, a = from, b = to) =>
    solid(at(side, (a + b) / 2, base + high / 2), wide, high, b - a, color, p.h, pitch, 0, 1500);
  const post = (side, s, base, wide, high, long, color, range = 900) =>
    block(p, side, s - middle, base + (s - middle) * p.grade, wide, high, long, color, 0, range);
  const pane = (material, side, low, high, a, b) =>
    quad(material, at(side, b, low), at(side, a, low), at(side, a, high), at(side, b, high), 0, 0, 1, 1, 1500);
  clear({ ...local(p, 43), h: p.h }, 34, span + 26);

  // the body behind it all, dark where nobody looks into it.
  slab(43.4, -4, 16, 15.4, 0x59626a);
  slab(45.4, 11, 11, 8.6, 0x4a5157, 6, 313);
  for (const [s, end] of [[from, -1], [to, 1]]) post(41.5, s + end * 0.2, -4, 20, 8.4, 0.5, pale, 1200);

  const smoke = new T.MeshStandardMaterial({ color: 0x1f272b, metalness: 0.3, roughness: 0.28, envMapIntensity: 0.55, side: T.DoubleSide });
  const names = [
    label("SUZUKA", "#e9eae7", "#1b2534", 9),
    label("EXACT  RACING", "#ab1b21", "#f4f2ea", 9),
    label("V E L A   SPORT", "#e9eae7", "#192030", 9),
    label("M I E", "#12473e", "#f2ead2", 9),
    label("I S E   B A Y", "#1a3f66", "#faf6df", 9),
    label("SUZUKA", "#1b2126", "#eef0ee", 9),
  ];
  const board = (material, side, s, low, wide, high) =>
    quad(material, at(side, s + wide / 2, low), at(side, s - wide / 2, low), at(side, s - wide / 2, low + high), at(side, s + wide / 2, low + high), 0, 0, 1, 1, 1000);
  for (const [k, [a, b, edge]] of steps.entries()) {
    // a floor with a white band in front, and a second band around the terrace above it.
    const deep = 35.6 - edge;
    slab(edge + deep / 2, 4.4, deep, 0.5, concrete, a, b);
    slab(edge + 0.2, 4.5, 0.4, 2.4, white, a, b);
    slab(edge + 1.4 + (deep - 1.4) / 2, 9.7, deep - 1.4, 0.4, concrete, a, b);
    slab(edge + 1.5, 9.7, 0.35, 2.2, white, a, b);
    slab(edge + 1.4, 11.95, 0.07, 0.07, iron, a, b);
    slab(edge + deep / 2, 4.32, deep, 0.06, 0x596168, a, b);
    slab(edge + deep / 2, 9.62, deep - 1.4, 0.06, 0x596168, a, b);
    pane(smoke, edge + 3, 4.9, 9.7, a, b);
    for (const s of [a, b]) post(edge + 2.4, s, 4.4, 4.6, 7.4, 0.3, white);
    for (let s = a + 3.6; s < b - 1; s += 3.6) post(edge + 2.9, s, 4.9, 0.16, 4.8, 0.14, pale, 700);
    // names hang on both bands, with gaps between them.
    for (let s = a + 10, i = k; s + 9 < b; s += 19.5, i++) {
      board(names[k === 0 || k === 4 ? 5 : i % 5], edge - 0.02, s, 4.65, 18, 2);
      if (i % 3 !== 1) board(names[(i + 2) % 5], edge + 1.3, s + 2, 10, 13, 1.45);
    }
    // people stand on the balcony and sit on the steps of the terrace.
    const turned = { ...p, h: p.h + Math.PI };
    const guest = (side, s, y, sky) => people.seat(turned, -side, middle - s, p.y + y + (s - middle) * p.grade, 0, sky);
    for (let row = 0; row < 4; row++) {
      const side = edge + 2.6 + row * 1.35,
        y = 10.5 + row * 0.48;
      slab(side + 0.55, y - 0.5, 1.35, 0.5, row % 2 ? 0x7d8285 : 0x8a8f91, a, b);
      for (let s = a + 0.8; s < b - 0.6; s += 0.62) if (ctx.random() < (s > 215 || s < 60 ? 0.62 : 0.4) && (s - a) % 15 > 1.4) guest(side + 0.4, s, y, 0.55);
    }
    for (let s = a + 1; s < b; s += 1.1) if (ctx.random() < 0.3) guest(edge + 1, s, 5.5, 0.6);
  }

  // the floor below the roof is set back. it has dark glass between pale posts, and red panels.
  pane(smoke, 39.6, 12, 19.4, 6, 313);
  for (const s of [6, 313]) post(45, s, 11, 11, 8.6, 0.4, pale);
  for (let s = 6; s <= 313; s += 3.5) post(39.4, s, 12, 0.24, 7.6, 0.2, pale, 800);
  for (const s of [24, 101, 171, 241, 304]) board(names[1], 39.2, s, 13.2, 11, 4.2);

  // one thin roof rises to the front. slender columns carry it, and lamps hang below it.
  const rise = 0.055,
    ridge = 40;
  const top = (side) => 19.6 + (ridge - side) * rise;
  const roofs = [paint(0xdfe1df), paint(0x9aa1a5), paint(0xf0f1ee)];
  // its ends are cut in a soft bend: metres to the right, then its first and its last metre along the lap.
  const cut = [[28.2, -9.5, 330], [34, -10.8, 329.5], [40, -10.6, 328], [46, -8.6, 326], [51.5, -6, 324]];
  for (let i = 0; i + 1 < cut.length; i++) {
    const [[q, a, b], [r, c, d]] = [cut[i], cut[i + 1]],
      [y, z] = [top(q), top(r)];
    for (let k = 0; k < 6; k++) {
      const mix = (u, v, t) => u + ((v - u) * t) / 6;
      const [e, f, g, h] = [mix(a, b, k), mix(a, b, k + 1), mix(c, d, k), mix(c, d, k + 1)];
      quad(roofs[0], at(q, e, y), at(q, f, y), at(r, h, z), at(r, g, z), 0, 0, 1, 1, 1500);
      quad(roofs[1], at(q, e, y - 0.5), at(r, g, z - 0.5), at(r, h, z - 0.5), at(q, f, y - 0.5), 0, 0, 1, 1, 1500);
    }
    for (const [u, v] of [[a, c], [b, d]]) quad(roofs[2], at(q, u, y - 0.5), at(r, v, z - 0.5), at(r, v, z), at(q, u, y), 0, 0, 1, 1, 1500);
  }
  for (const [side, a, b] of [[28.2, -9.5, 330], [51.5, -6, 324]]) quad(roofs[2], at(side, b, top(side) - 0.5), at(side, a, top(side) - 0.5), at(side, a, top(side)), at(side, b, top(side)), 0, 0, 1, 1, 1500);
  for (let s = -4; s <= 324; s += 12.6) {
    post(35.8, s, 10.4, 0.34, top(35.8) - 10.9, 0.34, white);
    post(31.4, s + 5, top(31.4) - 0.8, 0.5, 0.26, 0.5, 0xe9e6d8, 500);
  }
  for (const s of [13, 120, 210, 300]) solid(at(41, s, top(41) + 0.3), 24, 0.6, 7, 0x59626a, p.h, pitch, -rise, 1500);

  // garages lie in the shade below the first floor. one is open and dark, or its door is down.
  for (let i = 0; i < 48; i++) {
    const bay = span / 48,
      s = from + (i + 0.5) * bay,
      side = 34.6,
      open = i % 5 !== 3,
      team = doors[(i >> 2) % doors.length];
    post(side + (open ? 1 : 0), s, -0.6, 0.2, 5, bay - 0.7, open ? ink : pale);
    post(side, s, 3.5, 0.3, 0.8, bay - 0.7, team);
    post(side - 0.2, s - bay / 2, -1, 0.9, 5.4, 0.55, white);
    if (!open) continue;
    post(side + 0.6, s - 2.2, -0.2, 0.2, 3.3, 0.5, white, 500);
    post(side + 0.5, s + 1.2, -0.1, 0.5, 0.9, 1.7, team, 500);
    post(side + 0.7, s, 3.2, 0.12, 0.09, bay * 0.6, 0xf6f2e2, 500);
  }

  // the shell has a flat foot, a round belly and a long back, with fine seams between its panels. at both front corners
  // it is cut away, and a white house with large windows looks out.
  const curve = new T.CatmullRomCurve3(rim.map(([s, side]) => new T.Vector3(side, 0, s)), false, "centripetal");
  const long = curve.getLength(),
    ring = 16,
    belly = 7;
  const section = Array.from({ length: ring + 1 }, (_, j) => {
    const v = (j / ring - 0.28) * (Math.PI / 2) / 0.72;
    if (v < 0) return [2.6 * (1 - Math.cos(v * 2.5)), belly + 2.6 * Math.sin(v * 2.5)];
    return [6.2 * (1 - Math.cos(v)), belly + 5 * Math.sin(v)];
  });
  const skin = (first, last, count, material) => {
    const pos = [],
      uv = [],
      idx = [];
    for (let j = 0; j <= ring; j++) {
      const [deep, high] = section[j],
        [a, b] = [first(j / ring), last(j / ring)];
      for (let i = 0; i <= count; i++) {
        const along = Math.min(long, Math.max(0, a + ((b - a) * i) / count)),
          { x, z } = curve.getPointAt(along / long),
          way = curve.getTangentAt(along / long);
        const q = at(x - way.z * deep, z + way.x * deep, high);
        pos.push(q.x, q.y, q.z);
        uv.push(along / 3.2, (j / ring) * 4);
        if (i < count && j < ring) {
          const k = j * (count + 1) + i;
          idx.push(k, k + 1, k + count + 2, k, k + count + 2, k + count + 1);
        }
      }
    }
    const shape = new T.BufferGeometry();
    shape.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    shape.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    shape.setIndex(idx);
    shape.computeVertexNormals();
    mesh(shape, material, 1500);
  };
  const seams = panel(128, 128, (c) => {
    c.fillStyle = "#fff";
    c.fillRect(0, 0, 128, 128);
    c.fillStyle = "#8f979b";
    c.fillRect(0, 0, 128, 2);
    c.fillRect(0, 0, 2, 128);
  });
  seams.wrapS = seams.wrapT = T.RepeatWrapping;
  const silver = new T.MeshStandardMaterial({ map: seams, color: 0xc9cdcf, metalness: 0.3, roughness: 0.46, side: T.DoubleSide });
  const open = (t) => 3 + 16 * t ** 1.3;
  skin(open, () => 62, 30, silver);
  skin(() => 62, () => long - 62, 8, silver);
  skin(() => long - 62, (t) => long - open(t), 30, silver);
  const sides = paint(white);
  for (const house of [[[-6, 28.4], [-10.6, 29.4], [-13.2, 34], [-13, 47]], [[325, 28.2], [334, 28.8], [337, 34], [336, 47]]])
    for (let i = 0; i < 3; i++) {
      const [[a, q], [b, r]] = [house[i], house[i + 1]];
      const wall = (material, low, high) => quad(material, at(q, a, low), at(r, b, low), at(r, b, high), at(q, a, high), 0, 0, 1, 1, 1200);
      wall(sides, 4.4, 5.9);
      wall(i < 2 ? smoke : sides, 5.9, 9.9);
      wall(sides, 9.9, 12.2);
    }

  // the screens stand on the roof in tall black boxes, on frames of steel.
  return [72, 165, 255].map((s) => {
    for (const side of [36.4, 41.6]) for (const end of [-6.4, 0, 6.4]) post(side, s + end, 19, 0.35, 3.4, 0.35, 0xb9bdbf, 1200);
    slab(39, 22.1, 6.4, 0.4, 0xb9bdbf, s - 7, s + 7);
    slab(39.4, 22.5, 5, 12.6, 0x2a2f34, s - 6.2, s + 6.2);
    board(names[5], 36.86, s, 32.9, 11.4, 1.6);
    const { x, y, z } = at(37.22, s, 21.6);
    return [x, z, p.h + Math.PI / 2, y, 0.76];
  });
}

// the tower of numbers at the exit of the pits: black lattice, rows of amber lamps and a black head with a white panel.
function tower(ctx) {
  const { track, block, beam, label, sign } = ctx;
  const p = anchor(track.at(373), 11, -0.2);
  const w = 1.25;
  for (let i = 0; i < 9; i++)
    for (const [a, b] of [[[-w, -w], [w, -w]], [[w, -w], [w, w]], [[w, w], [-w, w]], [[-w, w], [-w, -w]]]) {
      const y = i * 1.35;
      beam(local(p, a[0], y, a[1]), local(p, b[0], y + 1.35, b[1]), 0.09, ink, false, 700);
      beam(local(p, a[0], y, a[1]), local(p, b[0], y, b[1]), 0.09, ink, false, 700);
    }
  for (const x of [-w, w]) for (const z of [-w, w]) block(p, x, z, 0, 0.2, 30, 0.2, ink, 0, 1400);
  block(p, 0, 0, 12.2, 2.9, 17.2, 2.9, 0x14181c, 0, 1400);
  for (let i = 0; i < 12; i++)
    for (const face of [-1, 1]) {
      block(p, -0.75, face * 1.5, 12.9 + i * 1.36, 0.6, 0.86, 0.06, 0xffb02e, 0, 700);
      block(p, 0.45, face * 1.5, 13 + i * 1.36, 1.1, 0.62, 0.06, i % 3 ? 0xe79a22 : 0xffc65a, 0, 700);
    }
  block(p, 0, 0, 27.6, 3.9, 6, 3.9, 0x14181c, 0, 1400);
  for (const h of [0, 1, 2, 3]) sign({ ...p, h: p.h + (h * Math.PI) / 2 }, 0, -1.98, 30.1, 3.3, 3, label("SUZUKA", "#f0f1ee", "#ab1b21", 1.1));
  for (const face of [-1, 1]) block(p, 0, face * 1.98, 28.5, 2.9, 0.7, 0.06, 0xe79a22, 0, 700);
}

export function pits(ctx, people, ground) {
  const { track, block } = ctx;
  approach(ctx, -150, -60, true);
  pitRoad(ctx, -60, 344, 27.6);
  pitBoxes(ctx, 4, 300);
  const houses = building(ctx, people);
  tower(ctx);
  // the cabin of the starter hangs at the right leg of the gantry.
  const start = track.at(322);
  block(start, 11.4, 0.2, 5.2, 3.2, 3.5, 2.9, ink, 0, 900);
  block(start, 11.4, 0.2, 6.6, 3.3, 1.35, 3, 0x6d8791, 0, 900);
  // the screens on the roof look at the stands.
  return screens(ctx, ground, houses);
}
