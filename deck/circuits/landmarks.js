import * as T from "../three.js";
import { local } from "./kit.js";

const white = 0xd9d9d5,
  metal = 0x899098,
  slate = 0x454a51,
  red = 0xab1c22;

function spielberg(ctx, ground) {
  // the arch runs diagonally across the infield above the two left handers.
  const { block, beam, mesh, shadow, clear, random } = ctx;
  const p = { x: -428, z: -330, y: ground(-428, -330), h: -2.42 };
  clear(p, 52, 38);
  block(p, 0, 0, -2, 24.8, 2.12, 2.8, slate);
  block(p, 0, -0.5, -2, 7, 2.2, 14, metal);
  const at = (t) => local(p, 11.62 * Math.sin(t), -1 + 18.2 * Math.cos(t), -2.1 * Math.cos(t) ** 2);
  for (let i = 0; i < 48; i++) {
    const a = Math.PI * (i / 48 - 0.5);
    beam(at(a), at(a + Math.PI / 48), 1.12, 0xb0aea5, false, 930);
  }
  const positions = [],
    colours = [];
  const alloy = new T.Color();
  function facet(a, b, c, finish) {
    if (!finish && random() < 0.17) return;
    alloy.setHex(finish || 0x854124).multiplyScalar(0.39 + random() * 0.86);
    for (const pt of [a, b, c]) {
      positions.push(pt.x, pt.y, pt.z);
      colours.push(alloy.r, alloy.g, alloy.b);
    }
  }
  // loft a series of elliptical sections for the open metalwork.
  function form(rows, upright = false, finish = 0) {
    const n = 16;
    let previous;
    for (const [x, y, z, w, h] of rows) {
      const circle = Array.from({ length: n }, (_, i) => {
        const a = (i * 2 * Math.PI) / n,
          dx = w * Math.cos(a),
          dy = h * Math.sin(a);
        return local(p, x + dx, y + (upright ? 0 : dy), z + (upright ? dy : 0));
      });
      if (previous)
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          facet(previous[i], previous[j], circle[j], finish);
          facet(previous[i], circle[j], circle[i], finish);
        }
      previous = circle;
    }
  }
  form([
    [0, 8.7, -7.7, 0.01, 0.01],
    [0, 8.6, -6.7, 1.86, 2.02],
    [0, 8.8, -5.4, 2.1, 2.78],
    [0, 8.97, -3.14, 1.86, 2.83],
    [0, 9.17, -0.56, 2.37, 3.3],
    [0, 9.93, 1.2, 2.53, 3.63],
    [0, 10.83, 2.67, 3.13, 3.76],
    [0, 10.95, 4.37, 3.05, 3.65],
    [0, 10.2, 5.82, 2.53, 3.3],
    [0, 9.92, 7.21, 1.82, 2.67],
    [0, 9.76, 7.86, 0.2, 0.2],
  ]);
  form([
    [0, 10.65, 6.4, 1.9, 2.2],
    [0, 10.86, 7.24, 2.31, 2.06],
    [0, 10.99, 8.62, 2.03, 1.84],
    [0, 9.67, 9.32, 1.33, 1.34],
    [0, 9.18, 10.23, 1.12, 0.84],
    [0, 9.1, 10.64, 0.1, 0.12],
  ]);
  for (const dir of [-1, 1]) {
    form(
      [
        [1.6 * dir, 10.1, -5.6, 1.11, 1.36],
        [1.72 * dir, 7.1, -5.5, 1.4, 2],
        [1.62 * dir, 5.44, -5.42, 0.91, 1.32],
        [1.51 * dir, 3.46, -6.68, 0.56, 0.79],
        [1.44 * dir, 1.23, -6.16, 0.31, 0.51],
        [1.44 * dir, 0.11, -5.42, 0.52, 0.85],
      ],
      true,
    );
    form(
      [
        [2 * dir, 10.3, 3.18, 0.99, 1.52],
        [1.95 * dir, 7.65, 2.29, 1.25, 1.78],
        [1.6 * dir, 5.6, 1.73, 0.78, 1.21],
        [1.68 * dir, 4.26, 1.33, 0.56, 0.84],
        [1.6 * dir, 1.34, 2.79, 0.4, 0.44],
        [1.72 * dir, 0.13, 3.38, 0.57, 0.76],
      ],
      true,
    );
    form(
      [
        [1.39 * dir, 11.46, 8.22, 0.46, 0.64],
        [2.4 * dir, 11.35, 8.76, 0.68, 0.55],
        [3.9 * dir, 11.3, 9.32, 0.36, 0.36],
        [4.51 * dir, 11.82, 10.21, 0.23, 0.27],
        [4.31 * dir, 12.87, 10.98, 0.01, 0.01],
      ],
      false,
      0xe0b579,
    );
    beam(local(p, dir * 1.6, 10.34, 8.92), local(p, dir * 1.45, 10.49, 9.15), 0.29, 0x161b1e);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(colours, 3));
  g.computeVertexNormals();
  mesh(
    g,
    new T.MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.62,
      roughness: 0.48,
      side: T.DoubleSide,
      flatShading: true,
    }),
    950,
  );
  shadow(p, 7, 16.8, 8.3, 0.81, true);
}

function wheel(ctx, ground) {
  const { beam, block, shadow, clear } = ctx;
  const p = { x: 286, z: -142, h: 2.25, y: ground(286, -142) };
  clear(p, 50, 17);
  shadow(p, 28, 7, 19, 0.38);
  const corner = (a, d, r) => local(p, r * Math.sin(a), 25 + r * Math.cos(a), d);
  for (const d of [-1.55, 1.55]) {
    for (const j of [-1, 1]) {
      beam(local(p, j * 10, -2, d * 3.9), local(p, 0, 25, d), 0.87, white, true, 970);
      beam(local(p, j * 10, -2, d * 3.9), local(p, -j * 7, 4, d * 3), 0.23, red, false, 710);
    }
    for (let i = 0; i < 36; i++) {
      const a = (i * Math.PI) / 18,
        b = a + Math.PI / 18;
      for (const r of [21.1, 19.21]) {
        beam(corner(a, d, r), corner(b, d, r), 0.24, white, false, 1040);
      }
      beam(corner(a, d, 21.1), corner(b, d, 19.21), 0.17, white, false, 750);
      beam(corner(a, d, 21.1), local(p, 0, 25, d), 0.097, metal, false, 710);
      if (d < 0) continue;
      beam(corner(a, -d, 21.1), corner(a, d, 21.1), 0.19, white, false, 750);
      const car = { ...corner(a, 0, 21.1), h: p.h };
      block(car, 0, 0, -1.72, 1.78, 0.65, 2.28, i % 3 ? white : red, 0, 870);
      block(car, 0, 0, -1.07, 1.55, 0.95, 2.1, 0x273e4a, 0, 810);
      block(car, 0, 0, -0.15, 1.75, 0.21, 2.21, white, 0, 870);
    }
  }
  beam(local(p, 0, 25, -2.4), local(p, 0, 25, 2.4), 4.3, red, true, 930);
}

function chalet(ctx, ground, x, z, h, width, depth, height) {
  const { block, clear, shadow, sign, glass } = ctx;
  const p = { x, z, h, y: ground(x, z) };
  clear(p, width, depth);
  block(p, 0, 0, -3, width, height + 3, depth, 0xb7ada2, 0, 830);
  for (const d of [-1, 1]) {
    block(
      p,
      (d * width) / 4,
      0,
      height + width * 0.11,
      width * 0.62,
      0.65,
      depth + 1.72,
      0x454851,
      -d * 0.48,
      840,
    );
    block(p, d * (width * 0.5 - 0.41), 0, -0.3, 0.96, height + 0.41, depth + 0.3, 0x544c40);
  }
  block(p, 0, 0, height - 0.04, width * 0.79, width * 0.135, depth, slate);
  block(p, 0, 0, height + 0.01, width * 0.42, width * 0.219, depth, slate);
  for (let a = 1.6 - width * 0.5; a < width * 0.5 - 1; a += 2.7) {
    for (let y = 1.13; y < height - 1.4; y += 3.13) {
      sign(p, a, -depth / 2 - 0.11, y, 1.63, 1.86, glass);
      block(p, a, -depth / 2 - 0.14, y - 0.18, 1.89, 0.14, 0.38, white);
    }
  }
  block(p, -width / 4, 0, height + 0.7, 1.18, width * 0.16 + 1, 1.21, 0x886556);
  shadow(p, width, depth, height, 0.6);
}

function eventVillage(ctx, ground, x, z, h, count) {
  const { block, shadow, clear, random } = ctx;
  const size = 7.5;
  const p = { x, z, y: ground(x, z), h };
  clear(p, 12, count * size);
  for (let i = 0; i < count; i++) {
    const c = { ...local(p, 0, 0, (i - (count - 1) * 0.5) * size), h };
    c.y = ground(c.x, c.z);
    const top = local(c, 0, 5.86),
      fabric = ctx.paint(i % 7 === 4 ? 0xc5d3df : 0xe5e4dd);
    block(c, 0, 0, -0.85, 6.34, 3.62, 6.86, i % 3 === 0 ? 0x63747d : 0xabaeb1);
    block(c, 0, 0, 2.78, 7.26, 0.41, 7.28, white);
    block(c, 0, 0, 0, 6.48, 1.83, 6.97, 0x47555f);
    const corner = (i) => local(c, [-1, 1, 1, -1][i] * 3.66, 3.19, [-1, -1, 1, 1][i] * 3.66);
    for (let k = 0; k < 4; k++) {
      const u = corner(k),
        v = corner((k + 1) % 4);
      ctx.quad(fabric, u, v, top, top);
    }
    shadow(c, 7.31, 7.31, 3.48, 0.4);
    if (random() < 0.7) block(c, -6, 0, -0.5, 2.46, 2.88, 6.31, random() > 0.21 ? white : slate);
  }
}

export function landmarks(ctx, ground) {
  if (ctx.spa) {
    wheel(ctx, ground);
    chalet(ctx, ground, 288, 86, 2.37, 19, 15, 7.2);
    chalet(ctx, ground, -256, -337, 0.23, 16, 12, 6.4);
    chalet(ctx, ground, -269, -362, 0.19, 12, 14, 7.1);
    chalet(ctx, ground, 502, 23, 2.9, 21, 9, 5.9);
    eventVillage(ctx, ground, 294, -48, 2.42, 12);
    eventVillage(ctx, ground, 88, -83, 2.32, 11);
    eventVillage(ctx, ground, 46, -95, 2.56, 9);
    eventVillage(ctx, ground, -143, -404, 1.81, 13);
  } else {
    spielberg(ctx, ground);
    eventVillage(ctx, ground, -498, -338, 2.48, 13);
    eventVillage(ctx, ground, -121, -53, 1.29, 30);
    eventVillage(ctx, ground, -719, -739, 1.69, 23);
    eventVillage(ctx, ground, -185, -716, 1.57, 16);
    chalet(ctx, ground, -1024, -630, 1.7, 18, 16, 7.5);
    chalet(ctx, ground, -70, -383, 0.2, 23, 18, 6.15);
  }
}
