import * as T from "./three.js";

// a wheel that turns too fast for the eye. every spoke, bolt and letter spreads over its
// own ring, and only the brake behind them stands still. the rings are worked out once
// from the real wheel, so a fast wheel costs less than a slow one.
const sectors = 64, cell = 0.012, lettered = 0.315;
const shapes = new WeakMap();

// look at one part from outside. keep the nearest surface in a polar picture of rings
// and sectors: how far it stands out, and its colour.
function look(mesh, rings) {
  const near = new Float32Array(rings * sectors).fill(-Infinity), tint = new Float32Array(rings * sectors * 3);
  const { attributes, index } = mesh.geometry;
  const [a, b, c, normal] = Array.from({ length: 4 }, () => new T.Vector3());
  for (let i = 0; i < index.count; i += 3) {
    const corner = index.getX(i);
    a.fromBufferAttribute(attributes.position, corner);
    b.fromBufferAttribute(attributes.position, index.getX(i + 1));
    c.fromBufferAttribute(attributes.position, index.getX(i + 2));
    if (T.Triangle.getNormal(a, b, c, normal).x <= 0) continue;
    b.sub(a);
    c.sub(a);
    const steps = Math.ceil((1.6 * Math.max(b.length(), c.length())) / cell);
    for (let u = 0; u <= steps; u++) {
      for (let v = 0; v <= steps - u; v++) {
        const x = a.x + (b.x * u + c.x * v) / steps;
        const y = a.y + (b.y * u + c.y * v) / steps, z = a.z + (b.z * u + c.z * v) / steps;
        const ring = Math.floor(Math.sqrt(y * y + z * z) / cell);
        if (ring >= rings) continue;
        const at = ring * sectors + (Math.floor((Math.atan2(z, y) / (2 * Math.PI) + 1) * sectors) % sectors);
        if (x <= near[at]) continue;
        near[at] = x;
        for (let k = 0; k < 3; k++) tint[at * 3 + k] = attributes.color.getComponent(corner, k);
      }
    }
  }
  return { near, tint };
}

// how much of a ring of the side wall its lettering covers.
function ink(material, radius) {
  const { image } = material.map, size = image.width;
  const { data } = image.getContext("2d").getImageData(0, 0, size, size);
  return (r) => {
    let cover = 0;
    for (let i = 0; i < 360; i++) {
      const x = Math.floor(size * (0.5 + (r * Math.sin(i)) / (2 * radius)));
      const y = Math.floor(size * (0.5 + (r * Math.cos(i)) / (2 * radius)));
      cover += data[(x + y * size) * 4 + 3] / 255 / 360;
    }
    return cover;
  };
}

function shape(rim, brake, lettering, radius) {
  rim.geometry.computeBoundingBox();
  const { x: face, y: lip } = rim.geometry.boundingBox.max;
  const cover = lettering?.material.map && ink(lettering.material, radius);
  const inner = Math.round(lip / cell), rings = cover ? Math.round(lettered / cell) : inner;
  const wheel = look(rim, inner), still = look(brake ?? { geometry: new T.BufferGeometry().setIndex([]) }, inner);
  const yellow = new T.Color(0xf9cf45);
  const place = [], normal = [], colour = [], inside = [], index = [], mean = [0, 0, 0];
  for (let ring = 0; ring < rings; ring++) {
    const r = ((ring + 0.5) * cell * lip) / (inner * cell), from = ring * sectors;
    const out = ring < inner ? Math.max(face - 0.05, ...wheel.near.subarray(from, from + sectors)) : face + 0.002;
    for (let j = 0; j < sectors; j += 2) {
      let disc = 0, dark = 0;
      const angle = (j / sectors) * 2 * Math.PI;
      place.push(out, r * Math.cos(angle), r * Math.sin(angle));
      normal.push(1, 0, 0);
      if (ring < inner) {
        // what passes in front of this place, and the brake in the gaps.
        mean.fill(0);
        for (let i = from; i < from + sectors; i++) {
          const [layer, at] = wheel.near[i] > still.near[from + j] ? [wheel, i] : [still, from + j];
          const depth = face - layer.near[at];
          for (let k = 0; k < 3; k++) mean[k] += layer.tint[at * 3 + k] / sectors;
          // the disc glows, and little light comes in behind the spokes.
          if (layer === wheel && r > 0.105 && r < 0.205 && depth > 0.055 && depth < 0.085) disc += 1 / sectors;
          dark += T.MathUtils.smoothstep(depth, 0.02, 0.12) / sectors;
        }
      } else yellow.toArray(mean);
      colour.push(...mean, ring < inner ? 1 : cover(r));
      inside.push(disc, dark);
      if (!ring) continue;
      const wide = sectors / 2, here = ring * wide + j / 2, next = ring * wide + ((j / 2 + 1) % wide);
      index.push(here - wide, here, next, here - wide, next, next - wide);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(place, 3));
  geometry.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colour, 4));
  geometry.setAttribute("inside", new T.Float32BufferAttribute(inside, 2));
  geometry.setIndex(index);
  return geometry;
}

// the parts of one wheel. the result fades from the sharp wheel to its rings: it takes
// the angle in radians that the wheel turns while the eye collects one picture.
export function whirl(pivot, radius) {
  const { hub } = pivot.userData;
  const part = (group, name) => group.children.find((mesh) => mesh.name.startsWith(name));
  const rim = part(hub, "Rim"), lettering = part(hub, "Lettering");
  if (!shapes.has(rim.geometry)) shapes.set(rim.geometry, shape(rim, part(pivot, "Calliper"), lettering, radius));
  const { metalness, roughness } = rim.material;
  const material = new T.MeshStandardMaterial({ vertexColors: true, transparent: true, metalness, roughness });
  const rings = new T.Mesh(shapes.get(rim.geometry), material);
  rings.visible = false;
  pivot.add(rings);
  return (angle) => {
    const blur = T.MathUtils.smoothstep(Math.abs(angle), 0.15, 0.55);
    rings.visible = blur > 0;
    material.opacity = blur;
    rim.visible = blur < 1;
    if (lettering) lettering.visible = blur < 1;
  };
}
