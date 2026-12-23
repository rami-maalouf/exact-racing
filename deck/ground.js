import { position } from "./track.js";

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// resolve the plane under the tyres in the direction the driver is facing.
export function slope(p, h) {
  const a = h - p.h;
  const grade = p.grade / Math.sqrt(1 - p.grade * p.grade);
  return [grade * Math.cos(a) + p.bank * Math.sin(a), p.bank * Math.cos(a) - grade * Math.sin(a)];
}

// a lane on the inside of a banked bend has a different grade and
// curvature from the centreline. fit the road beneath the wheelbase in
// the local tangent frame so the shadow follows the crest or compression.
export function roadContact(track, s, offset) {
  const p = position(track, s, offset);
  if (track.key === "aurelia") return p;
  const sn = Math.sin(p.h), cs = Math.cos(p.h);
  const sample = (distance) => {
    const other = position(track, s + distance, offset);
    const dx = other.x - p.x, dz = other.z - p.z;
    const along = dx * sn - dz * cs;
    const rise = other.y - p.y - p.bank * (dx * cs + dz * sn);
    return { along, slope: rise / along };
  };
  const span = 2.5 / clamp(1 - offset * p.bend, 0.55, 1.5);
  const front = sample(span), rear = sample(-span);
  if (front.along > 1 && rear.along < -1) {
    const curve = (front.slope - rear.slope) / (front.along - rear.along);
    const tangent = front.slope - curve * front.along;
    p.grade = tangent / Math.hypot(1, tangent);
    p.curve = clamp(curve, -0.016, 0.016);
  }
  return p;
}
