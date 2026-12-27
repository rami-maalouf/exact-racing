import * as T from "./three.js";

// only relax vertices touching a folded triangle. smoothing the rest of
// the side sheet distorts painted lettering. a closed fan has one neighbour
// per face, so the lip and uv boundaries stay fixed.
export function relaxArch({ index, attributes: { position, normal, uv } }) {
  const rings = new Map();
  for (let i = 0; i < index.count; i++) {
    const v = index.getX(i);
    if (Math.abs(normal.getX(v)) < 0.8) continue;
    const ring = rings.get(v) ?? { faces: 0, adjacent: new Set() };
    const start = i - i % 3;
    ring.faces++;
    ring.adjacent.add(index.getX(start + (i + 1) % 3));
    ring.adjacent.add(index.getX(start + (i + 2) % 3));
    rings.set(v, ring);
  }
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), n = new T.Vector3();
  for (let pass = 0; pass < 8; pass++) {
    const folded = new Set();
    for (let i = 0; i < index.count; i += 3) {
      const u = index.getX(i), v = index.getX(i + 1), w = index.getX(i + 2);
      if (Math.abs(normal.getX(u)) < 0.8) continue;
      a.fromBufferAttribute(position, u);
      b.fromBufferAttribute(position, v).sub(a);
      c.fromBufferAttribute(position, w).sub(a);
      if (b.cross(c).dot(n.fromBufferAttribute(normal, u)) < 0) folded.add(u).add(v).add(w);
    }
    if (!folded.size) break;
    for (const v of [...folded]) {
      for (const j of rings.get(v)?.adjacent ?? []) folded.add(j);
    }
    for (const v of folded) {
      const ring = rings.get(v);
      if (!ring || ring.adjacent.size !== ring.faces) continue;
      const { adjacent } = ring;
      a.set(0, 0, 0);
      let u = 0, t = 0;
      for (const j of adjacent) {
        a.add(b.fromBufferAttribute(position, j));
        u += uv.getX(j);
        t += uv.getY(j);
      }
      a.divideScalar(adjacent.size);
      position.setXYZ(v, a.x, a.y, a.z);
      uv.setXY(v, u / adjacent.size, t / adjacent.size);
    }
  }
}

// the shared cut edges of the side sheets and inner wells in the original
// mesh, ordered from back to front (longitudinal position, height).
const openings = [
  [
    [-1.6912, 0.3718], [-1.7033, 0.6641], [-1.6873, 0.7723], [-1.5992, 0.9366],
    [-1.3709, 1.0527], [-1.1345, 1.0527], [-0.8982, 0.9045], [-0.8142, 0.6402], [-0.8021, 0.2637],
  ],
  [
    [1.1072, 0.3649], [1.1132, 0.5913], [1.1437, 0.7809], [1.2477, 0.94], [1.4619, 1.044],
    [1.7187, 1.0503], [1.8841, 0.9585], [2.0064, 0.7931], [2.0432, 0.5607], [2.0124, 0.3649],
  ],
];

// project the existing cut onto a round lip, keeping the order of vertices
// along each ray. taper the correction out into the surrounding sheet.
export function fitArch(p, y, z, { axles, radius }) {
  const axle = z > 0 ? 1 : 0;
  const centre = axles[axle];
  const up = Math.max(0, y - radius), along = z - centre;
  const distance = Math.hypot(up, along);
  if (distance < 0.35 || distance > 0.96) return;
  const edge = openings[axle];
  const cross = ([s, h]) => (s - centre) * up - (h - radius) * along;
  let a = cross(edge[0]);
  for (let i = 1; i < edge.length; i++) {
    const b = cross(edge[i]);
    if (a <= 0 && b >= 0) {
      const t = -a / (b - a);
      const s = T.MathUtils.lerp(edge[i - 1][0], edge[i][0], t);
      const h = T.MathUtils.lerp(edge[i - 1][1], edge[i][1], t);
      const gap = distance - Math.hypot(s - centre, h - radius);
      const weight = 1 - T.MathUtils.smoothstep(Math.abs(gap), 0, 0.3);
      const scale = (radius + 0.042 + gap) / distance;
      p.z = T.MathUtils.lerp(p.z, centre + along * scale, weight);
      if (up) p.y = T.MathUtils.lerp(p.y, radius + up * scale, weight);
      return;
    }
    a = b;
  }
}
