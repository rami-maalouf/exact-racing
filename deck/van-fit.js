import * as T from "./three.js";

// the original shell turns slightly behind the front door and leans onto
// the right suspension. straighten both sections around their factory seam.
function straighten(body) {
  const done = new Set();
  for (const { geometry } of body.children) {
    const { position, normal } = geometry.attributes;
    // side glass and the front screen share these buffers.
    if (done.has(position)) continue;
    done.add(position);
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i), z = position.getZ(i);
      const yaw = 0.033 + 0.057 * T.MathUtils.smoothstep(-z, 0.12, 0.34);
      const x = position.getX(i) + 0.04 + z * 0.033 - Math.max(-z - 0.2, 0) * 0.057 - (y - 1) * 0.038;
      const length = z - x * yaw;
      let height = y + x * 0.038;
      // the rear opening had a flat roof through the tyre. lift its crown
      // around the real hub, fading back to the intact artwork above it.
      const dz = length - body.userData.axles[0];
      const crown = 0.128 * (1 - T.MathUtils.smoothstep(Math.abs(dz), 0.18, 0.303));
      height += crown * (1 - T.MathUtils.smoothstep(Math.abs(height - 0.645), 0, 0.31));
      // rounded shoulders, a pinched waist below the windows and rolled sills.
      const skirt = T.MathUtils.smoothstep(height, 0.32, 0.84);
      const belt = T.MathUtils.smoothstep(height, 1.02, 1.55);
      const width = 0.976 + skirt * 0.066 - belt * 0.07;
      position.setXYZ(i, x * width, Math.min(height, 1.91), length);
      const nx = normal.getX(i), ny = normal.getY(i), nz = normal.getZ(i);
      normal.setXYZ(i, nx + nz * yaw - ny * 0.038, ny + nx * 0.038, nz - nx * yaw);
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  }
}

// the side artwork is cut into the body itself with one mesh per ink.
// keep its exact contours, but batch the opaque colours in a single pass.
function batchPaint(body) {
  const pieces = [];
  for (const part of [...body.children]) {
    const { material, geometry } = part;
    if (!part.name.startsWith("Geom3D") || material.map || material.transparent) continue;
    const color = material.color.clone();
    if (color.r !== color.b || color.g !== color.b) color.offsetHSL(0, 0.1, -0.07);
    const colors = new T.Uint16BufferAttribute(geometry.attributes.position.count * 3, 3, true);
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, color.r, color.g, color.b);
    geometry.setAttribute("color", colors);
    geometry.deleteAttribute("uv");
    pieces.push(geometry);
    part.removeFromParent();
  }
  const livery = new T.Mesh(T.mergeGeometries(pieces), new T.MeshStandardMaterial({
    vertexColors: true, metalness: 0, roughness: 0.74, side: T.DoubleSide,
  }));
  livery.name = "Livery";
  body.add(livery);
  body.userData.finish = 0xa7eed5;
}

// the roof has a folded lip, a continuous drip rail, and a broad crown.
// each horizontal section uses four quarter ellipses joined at the flats.
function roof(add) {
  const points = [], faces = [];
  const steps = 6, ring = (steps + 1) * 4;
  function band(h, w, back, front, r) {
    for (let corner = 0; corner < 4; corner++) {
      for (let k = 0; k <= steps; k++) {
        const a = (corner + k / steps) * Math.PI / 2;
        const x = (corner === 0 || corner === 3 ? 1 : -1) * (w - r);
        const z = corner < 2 ? front - r : back + r;
        const i = points.length / 3, j = i % ring === ring - 1 ? i - ring + 1 : i + 1;
        points.push(x + r * Math.cos(a), h, z + r * Math.sin(a));
        if (i >= ring) faces.push(i - ring, i, j, j, j - ring, i - ring);
      }
    }
  }
  band(1.838, 0.763, -1.998, 1.809, 0.29);
  band(1.853, 0.815, -2.025, 1.858, 0.286);
  band(1.876, 0.823, -2.037, 1.877, 0.28);
  band(1.892, 0.811, -2.027, 1.864, 0.28);
  band(1.938, 0.769, -1.987, 1.807, 0.31);
  band(1.993, 0.702, -1.924, 1.727, 0.35);
  band(2.041, 0.59, -1.797, 1.587, 0.39);
  band(2.074, 0.413, -1.548, 1.347, 0.36);
  band(2.092, 0.188, -1.15, 0.985, 0.175);
  const end = points.length / 3;
  points.push(0, 2.098, -0.1);
  for (let i = end - ring; i < end; i++) faces.push(i, end, i === end - 1 ? end - ring : i + 1);
  const shell = new T.BufferGeometry().setIndex(faces);
  shell.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  shell.setAttribute("uv", new T.Float32BufferAttribute(new Float32Array(points.length / 3 * 2), 2));
  shell.computeVertexNormals();
  add(shell, 0xd9e8d3, 0, 0, 0);
}

const rubber = 0x16242a, steel = 0xc5cfd2;

// a recessed window has a soft rubber return up to the painted surface.
function gasket(add, map, w, h) {
  const path = [];
  for (let i = 0; i < 4; i++) {
    for (let k = 0; k < 4; k++) {
      const a = (i + k / 3) * Math.PI / 2;
      const u = (i === 0 || i === 3 ? 1 : -1) * (w - 0.054);
      const v = (i < 2 ? 1 : -1) * (h - 0.054);
      path.push(map(u + Math.cos(a) * 0.054, v + Math.sin(a) * 0.054));
    }
  }
  add(new T.TubeGeometry(new T.CatmullRomCurve3(path, true, "catmullrom", 0.055), 28, 0.016, 4, true), rubber, 0, 0, 0);
}

function vanTrim(add, axles) {
  const oval = (x, y, z) => new T.SphereGeometry(1, 12, 6).scale(x, y, z);
  for (const sign of [-1, 1]) {
    for (const z of [-0.582, 0.083, 0.658]) {
      gasket(add, (u, v) => new T.Vector3(sign * (0.806 - 0.176 * v), 1.617 + v, z + u), 0.257, 0.197);
    }
    // swept divider and lower chrome rail follow the two flat front panes.
    const rail = new T.CylinderGeometry(0.012, 0.012, 0.738, 8).rotateZ(Math.PI / 2).rotateY(sign * 0.294);
    add(rail, steel, sign * 0.377, 1.407, 2.039);
    add(new T.CylinderGeometry(0.018, 0.018, 0.432, 8).rotateZ(sign * 0.19), steel, sign * 0.82, 1.61, 1.234);
    add(new T.BoxGeometry(0.018, 0.023, 2.53).rotateZ(sign * 0.18), steel, sign * 0.862, 1.386, 0.226);
    // a separate mirror arm enters the door pillar below the quarter light.
    add(new T.CylinderGeometry(0.017, 0.017, 0.203, 8).rotateZ(-sign * 1.02), steel, sign * 0.922, 1.449, 1.5);
    add(oval(0.093, 0.12, 0.039).rotateY(sign * 0.32), rubber, sign * 1.025, 1.577, 1.5);
    add(oval(0.083, 0.107, 0.029).rotateY(sign * 0.32), steel, sign * 1.032, 1.577, 1.517);
    add(oval(0.077, 0.099, 0.016).rotateY(sign * 0.32), 0x7999ac, sign * 1.015, 1.577, 1.47);
    add(oval(0.032, 0.022, 0.094), steel, sign * 0.902, 1.26, 1.1);
    for (const z of axles) {
      const arc = Array.from({ length: 13 }, (_, i) => {
        const angle = Math.PI * i / 12;
        const y = 0.37 + Math.sin(angle) * 0.406;
        const x = 0.838 + 0.119 * T.MathUtils.smoothstep(y, 0.34, 0.765);
        return new T.Vector3(sign * x, y, z + Math.cos(angle) * 0.402);
      });
      add(new T.TubeGeometry(new T.CatmullRomCurve3(arc), 20, 0.025, 5), 0x3b9780, 0, 0, 0);
    }
  }
  gasket(add, (u, v) => new T.Vector3(u, 1.59 + v, -2.087 + v * 0.315), 0.481, 0.172);
  add(new T.CylinderGeometry(0.014, 0.014, 0.526, 8).rotateX(-0.663), steel, 0, 1.61, 1.997);
  add(new T.BoxGeometry(1.523, 0.025, 0.025), steel, 0, 1.382, -2.157);
  add(new T.BoxGeometry(0.182, 0.046, 0.026), steel, 0, 1.302, -2.171);
  add(new T.CylinderGeometry(0.116, 0.116, 0.912, 16).rotateZ(Math.PI / 2), 0x494f51, -0.059, 0.274, -1.862);
  add(new T.CylinderGeometry(0.041, 0.041, 0.361, 12, 1, true).rotateX(Math.PI / 2), steel, -0.469, 0.27, -2.04);
}

export function fitVan(body, fittings) {
  // replace the high density hidden silencer with a simple tube below.
  body.getObjectByName("Geom3D048").removeFromParent();
  straighten(body);
  batchPaint(body);
  const lamps = body.getObjectByName("Fittings");
  const trim = fittings(body, (add) => {
    roof(add);
    vanTrim(add, body.userData.axles);
  });
  lamps.geometry = T.mergeGeometries([lamps.geometry, trim.geometry]);
  trim.removeFromParent();
}
