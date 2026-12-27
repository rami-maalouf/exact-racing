import * as T from "./three.js";

const { smoothstep: ease } = T.MathUtils;

// both cars were extruded from a flat side view. a section through the
// bonnet now runs from a crowned centre over the two raised wheel housings
// and rolls down the outer edge. every badge uses the same section.
export function raceSection(p, x, y, z, stock, axles) {
  const half = stock ? 0.99 : 0.918;
  const s = Math.min(1.04, Math.abs(x) / half);
  const a = Math.min(Math.abs(z - axles[0]), Math.abs(z - axles[1]));
  const arch = 1 - ease(a, 0.05, 0.94);
  const front = ease(z, stock ? 1.06 : 0.86, stock ? 2.52 : 2.25);
  const rear = 1 - ease(z, stock ? -2.55 : -1.95, -1.4);
  const end = Math.max(front, rear);
  const shoulder = ease(y, 0.43, stock ? 1.37 : 1.31);
  const top = ease(y, stock ? 1.28 : 1.17, stock ? 1.76 : 1.58);
  const sill = 1 - ease(y, 0.19, 0.69);
  const lower = ease(y, 0.26, 1.06);
  const wing = Math.exp(-(((s - 0.791) / 0.24) ** 2));
  const cabin = 1 - ease(Math.abs(z + 0.22), 0.76, 1.42);

  // tuck the glass inboard, pinch the lower doors and taper the overhangs.
  const width = half + (stock ? 0.031 : 0.044) + 0.028 * arch - 0.03 * sill
    - 0.025 * (1 - arch) * lower - (stock ? 0.147 : 0.073) * top * cabin
    - end * (0.041 + 0.039 * shoulder) - 0.019 * shoulder;
  const crown = (stock ? 0.061 : 0.048) * s ** 6 + top * s ** 2 * 0.058;
  const bonnet = front * (stock ? 0.206 : 0.128) * (1 - 0.23 * wing);
  const shoulderDrop = (crown + bonnet + rear * 0.039 - wing * arch * 0.044 * (1 - top)) * shoulder;
  const corner = ease(z, stock ? 1.75 : 1.43, stock ? 2.55 : 2.25) * ((stock ? 0.225 : 0.164) + 0.031 * shoulder)
    - rear * (stock ? 0.197 : 0.112);
  // leave the circular lip where it meets the tyre. give the press line
  // room to flow back into the bonnet above it.
  const gap = Math.hypot(a, Math.max(0, y - (stock ? 0.48 : 0.428)));
  const panel = ease(gap, stock ? 0.523 : 0.478, stock ? 0.969 : 0.85);
  const drop = shoulderDrop * panel * (stock ? 1 - 0.44 * s ** 3 : 1);
  const height = y - drop - (stock ? 0.089 : 0.041) * top - 0.031 * sill * (1 - arch);
  const rake = top * cabin * (0.032 - 0.09 * ease(z, -0.45, 0.44));
  const chin = stock ? ease(z, 2.24, 2.55) * (1 - ease(y, 0.12, 0.69)) * 0.09 : 0;
  const sweep = stock ? (0.65 * panel + 0.35) * s ** 3 : panel * s ** 4;
  p.set(x * width / half, height, z - corner * sweep + rake - chin);
  if (stock) {
    // roll the shoulders into the bonnet and round the corners of the
    // bluff nose. taper both changes out before they reach the wheel lips.
    const ridge = ease(y, 1.03, 1.34) * (1 - top) * Math.max(front, rear);
    const nose = ease(z, 2.28, 2.75) * ease(y, 0.17, 0.71);
    const edge = s ** 5;
    p.x -= Math.sign(x) * edge * (0.037 * ridge + 0.028 * nose);
    p.y -= 0.019 * ridge * edge;
  }
  return p;
}

// the narrow strips beside the back window can turn over when bent.
// double-sided lacquer flips its lighting on a back face. keep the winding
// aligned with the smooth panel normals without moving any window seams.
function orientPaint({ attributes: { position, normal }, index }) {
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), face = new T.Vector3();
  for (let i = 0; i < index.count; i += 3) {
    const u = index.getX(i), v = index.getX(i + 1), w = index.getX(i + 2);
    a.fromBufferAttribute(position, u);
    b.fromBufferAttribute(position, v).sub(a);
    c.fromBufferAttribute(position, w).sub(a);
    face.crossVectors(b, c);
    a.fromBufferAttribute(normal, u);
    a.add(b.fromBufferAttribute(normal, v)).add(c.fromBufferAttribute(normal, w));
    if (face.dot(a) < 0) {
      index.setX(i + 1, w);
      index.setX(i + 2, v);
    }
  }
}

// the importer designated a door number as the paint. combine the actual
// coloured sheets into one enamel shell, retaining the original artwork.
function stockPaint(body) {
  const paint = body.getObjectByName("Paint");
  const colors = {
    "[Color_E01]": 0xffd21b, "[Color_D02]": 0xffcf28, Paint: 0xffcf28,
    "[Color_009]": 0x20242c, Color_009: 0x20242c,
    "[Color_000]": 0xfff9ea, Color_001: 0xf9f7ee, Trim: 0xe9ecf0,
  };
  const panels = [], decals = new Map();
  for (const mesh of [...body.children]) {
    const { material, geometry } = mesh;
    if (["Geom3D022", "Geom3D_52004"].includes(mesh.name)) {
      // the flat grille photo and lamp sticker sit behind the new trim.
      mesh.removeFromParent();
      continue;
    }
    const tint = colors[material.name];
    if (tint !== undefined) {
      const color = new T.Color(tint);
      const pos = geometry.attributes.position;
      const colors = new T.Uint16BufferAttribute(pos.count * 3, 3, true);
      const floor = new T.Color(0x1e242b);
      for (let i = 0; i < pos.count; i++) {
        const low = (pos.getZ(i) < -1.46 && pos.getY(i) < 0.6)
          || (material.name === "Trim" && pos.getY(i) < 1.05);
        const { r, g, b } = low ? floor : color;
        colors.setXYZ(i, r, g, b);
      }
      geometry.setAttribute("color", colors);
      geometry.deleteAttribute("uv");
      panels.push(geometry);
      if (mesh !== paint) mesh.removeFromParent();
    } else if (mesh.name.startsWith("Mesh_")) {
      const key = material.map.source;
      if (!decals.has(key)) decals.set(key, []);
      decals.get(key).push(mesh);
    }
  }
  paint.geometry = T.mergeGeometries(panels);
  orientPaint(paint.geometry);
  paint.geometry.computeBoundingBox();
  paint.material = new T.MeshPhysicalMaterial({ name: "Paint", clearcoat: 1, side: T.DoubleSide, vertexColors: true });
  paint.material.userData.enamel = true;
  for (const group of decals.values()) {
    const [first, ...rest] = group;
    if (rest.length) {
      first.geometry = T.mergeGeometries(group.map((m) => m.geometry));
      body.remove(...rest);
    }
    first.material.roughness = 0.64;
    first.material.polygonOffset = true;
    first.material.polygonOffsetFactor = -1;
    first.material.polygonOffsetUnits = -2;
  }
}

const black = 0x10151e, graphite = 0x303944, alloy = 0xb6c1ce;
const box = (w, h, d) => new T.BoxGeometry(w, h, d);
const oval = (w, h, d) => new T.SphereGeometry(1, 12, 6).scale(w, h, d);

// a rounded return on a splitter, cooling duct or light housing. the
// closed rings give even thin brightwork a readable edge in profile.
function mould(w, h, d, sweep = 0, lift = 0) {
  const geo = new T.RoundedBoxGeometry(w, h, d, 1, Math.min(w, h, d) * 0.44);
  const { position } = geo.attributes;
  for (let i = 0; i < position.count; i++) {
    const t = position.getX(i) * 2 / w;
    position.setZ(i, position.getZ(i) - sweep * t ** 4);
    position.setY(i, position.getY(i) + lift * t ** 2);
  }
  return geo.setIndex(Array.from({ length: position.count }, (_, i) => i));
}

function stockFront(add, bend) {
  // wrap the frames, slats and buckets around the original grille plane.
  function wrap(g, color, x, y, z) {
    const p = g.attributes.position;
    const v = new T.Vector3();
    for (let i = 0; i < p.count; i++) {
      bend(v, x + p.getX(i), y + p.getY(i), z + p.getZ(i));
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    add(g, color, 0, 0, 0);
  }
  const grille = (g, color, y, depth) =>
    wrap(g.rotateX(-0.328), color, 0, y, 2.804 - 0.341 * y + depth);
  grille(mould(1.036, 0.243, 0.043), graphite, 1.062, 0.011);
  grille(mould(0.973, 0.196, 0.034), black, 1.062, 0.029);
  for (let i = -2; i <= 2; i++) {
    grille(new T.BoxGeometry(0.943, 0.012, 0.018, 10), 0x596675, 1.06 + i * 0.037, 0.048);
  }
  // preserve the outline on the original front panel.
  const edge = [[-0.384, 0.355], [-0.417, 0.45], [-0.38, 0.535], [-0.211, 0.58],
    [-0.09, 0.56], [0.057, 0.517], [0.247, 0.562], [0.39, 0.516], [0.493, 0.355],
    [0.25, 0.355], [0, 0.355], [-0.25, 0.355]].map(([x, y]) => bend(new T.Vector3(), x, y, 2.561));
  add(new T.TubeGeometry(new T.CatmullRomCurve3(edge, true), 44, 0.012, 5, true), 0x44261d, 0, 0, 0);
  for (const side of [-1, 1]) {
    const at = side * 0.805;
    function light(w, h, d, tint, y, offset, dx = 0) {
      const shape = new T.BoxGeometry(w, h, d, 6, 2).rotateX(-0.328);
      wrap(shape, tint, at + side * dx, y, 2.804 - 0.341 * y + offset);
    }
    light(0.362, 0.253, 0.039, black, 1.074, 0.011);
    light(0.323, 0.206, 0.022, 0x607386, 1.074, 0.032);
    for (const offset of [-0.083, 0.037]) {
      light(0.107, 0.143, 0.017, alloy, 1.076, 0.044, offset);
      light(0.077, 0.078, 0.014, 0xe9f5ff, 1.09, 0.052, offset);
    }
    light(0.041, 0.15, 0.016, 0xec9027, 1.074, 0.047, 0.129);
    wrap(mould(0.244, 0.151, 0.051), graphite, side * 0.722, 0.424, 2.55);
    wrap(mould(0.208, 0.117, 0.044), black, side * 0.722, 0.424, 2.565);
    for (const y of [0.403, 0.445]) wrap(box(0.186, 0.012, 0.022), 0x4c5660, side * 0.722, y, 2.589);
  }
  wrap(new T.BoxGeometry(1.656, 0.064, 0.152, 24), black, 0, 0.226, 2.563);
}

function sportFront(add) {
  for (const side of [-1, 1]) {
    const lamp = (g, tint, offset) => add(g.rotateZ(0.15 * side).rotateX(-0.54).rotateY(side * 0.455), tint,
      side * (0.694 + 0.38 * offset), 0.903 + 0.51 * offset, 2.103 + 0.77 * offset);
    lamp(oval(0.204, 0.066, 0.036), black, 0);
    lamp(oval(0.193, 0.054, 0.027), alloy, 0.014);
    lamp(oval(0.185, 0.048, 0.024), 0x354656, 0.022);
    lamp(oval(0.14, 0.016, 0.008).translate(-0.015 * side, 0.009, 0), 0xe5f3ff, 0.042);
    lamp(oval(0.038, 0.023, 0.009).translate(side * 0.121, 0, 0), 0xff9727, 0.035);
    add(oval(0.113, 0.046, 0.04).rotateX(0.44).rotateY(side * 0.23), graphite, 0.657 * side, 0.453, 2.115);
  }
  add(mould(1.65, 0.061, 0.294, 0.066, 0.023), black, 0, 0.319, 1.991);
  add(oval(0.417, 0.045, 0.049).rotateX(0.62), black, 0, 0.395, 2.1);
}

export function raceTrim(body, stock, fittings, bend) {
  if (stock) stockPaint(body);
  fittings(body, (add) => {
    if (stock) stockFront(add, bend);
    else sportFront(add);
    const back = stock ? -2.358 : -1.78, base = stock ? 0.511 : 0.368;
    add(mould(1.694, 0.128, 0.302, -0.109, 0.041), graphite, 0, base, back);
    for (let i = -3; i <= 3; i++) {
      add(box(0.023, 0.132, 0.32).rotateX(0.19), black, 0.156 * i, base - 0.049, back);
    }
    for (const side of [-1, 1]) {
      if (stock) {
        // roll a narrow bead around the existing high-cut wheel openings.
        for (const z of body.userData.axles) {
          const curve = Array.from({ length: 19 }, (_, i) => {
            const t = i * Math.PI / 18;
            const x = side > 0 ? 0.995 : -0.984;
            return bend(new T.Vector3(), x, 0.453 + Math.sin(t) * 0.571, z + Math.cos(t) * 0.573);
          });
          add(new T.TubeGeometry(new T.CatmullRomCurve3(curve), 22, 0.018, 6), graphite, 0, 0, 0);
        }
      }
      const z = stock ? 0.338 : 0.134;
      add(mould(stock ? 0.166 : 0.138, 0.074, stock ? 1.857 : 1.891),
        graphite, (stock ? 0.96 : 0.89) * side, stock ? 0.185 : 0.249, z);
      for (const offset of [0.557, 0.669]) {
        add(new T.CylinderGeometry(0.052, 0.052, 0.14, 16).rotateX(Math.PI / 2), alloy, offset * side, base, back - 0.108);
        add(oval(0.044, 0.044, 0.011), black, offset * side, base, back - 0.177);
      }
    }
  });
}
