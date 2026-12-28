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

// average the ink over each revolution in linear light. the axle geometry stays
// shared, only the colours change with the team. mirroring has the same average.
function painted(base, image, radius) {
  const size = image.width;
  const { data } = image.getContext("2d").getImageData(0, 0, size, size);
  const geometry = new T.BufferGeometry().setIndex(base.index);
  for (const [name, attribute] of Object.entries(base.attributes)) {
    geometry.setAttribute(name, name === "color" ? attribute.clone() : attribute);
  }
  const { position, color } = geometry.attributes;
  const wide = sectors / 2;
  const tint = new T.Color(), sample = new T.Color();
  for (let row = 0; row < position.count; row += wide) {
    const r = position.getY(row) / (2 * radius);
    tint.setScalar(0);
    let cover = 0;
    for (let i = 0; i < 360; i++) {
      const angle = (i * Math.PI) / 180;
      const x = Math.floor(size * (0.5 + r * Math.sin(angle)));
      const y = Math.floor(size * (0.5 + r * Math.cos(angle)));
      const at = (x + y * size) * 4;
      const alpha = data[at + 3] / 255 / 360;
      if (!alpha) continue;
      sample.setRGB(data[at] / 255, data[at + 1] / 255, data[at + 2] / 255, T.SRGBColorSpace);
      tint.add(sample.multiplyScalar(alpha));
      cover += alpha;
    }
    if (!cover) continue;
    for (let i = row; i < row + wide; i++) {
      const behind = (1 - cover) * color.getW(i);
      const opacity = behind + cover;
      sample.fromBufferAttribute(color, i).multiplyScalar(behind).add(tint).multiplyScalar(1 / opacity);
      color.setXYZW(i, sample.r, sample.g, sample.b, opacity);
    }
  }
  return geometry;
}

// where a calliper lies around its axle: the middle and half of its height, and the middle and half of its angle. the
// disc behind it has the same scale: 0.617 to 1.158 times that middle.
export function span({ attributes: { position } }) {
  const r = [], turn = [];
  for (let i = 0; i < position.count; i++) {
    r.push(Math.hypot(position.getY(i), position.getZ(i)));
    turn.push(Math.atan2(position.getY(i), Math.abs(position.getZ(i))));
  }
  const [low, high] = [Math.min(...r), Math.max(...r)], [first, last] = [Math.min(...turn), Math.max(...turn)];
  return new T.Vector4((low + high) / 2, (high - low) / 2, (first + last) / 2, (last - first) / 2);
}

function shape(rim, brake, lettering, radius) {
  rim.geometry.computeBoundingBox();
  const { x: face, y: lip } = rim.geometry.boundingBox.max;
  const inner = Math.round(lip / cell), rings = lettering ? Math.round(lettered / cell) : inner;
  const wheel = look(rim, inner), still = look(brake ?? { geometry: new T.BufferGeometry().setIndex([]) }, inner);
  const size = brake ? span(brake.geometry).x : 0;
  const place = [], normal = [], colour = [], inside = [], index = [], mean = [0, 0, 0];
  for (let ring = 0; ring < rings; ring++) {
    const r = ((ring + 0.5) * cell * lip) / (inner * cell), from = ring * sectors;
    const out = ring < inner ? Math.max(face - 0.05, ...wheel.near.subarray(from, from + sectors)) : face + 0.002;
    // the first ring closes the middle, and the last one ends at the lip. its corners stand a little further out, so
    // that its straight sides leave no gap at the tyre.
    const reach = ring ? (ring === inner - 1 ? 1.006 * lip : r) : 0;
    // the spokes keep the sun from what is behind them.
    const shade = ring < inner ? wheel.near.subarray(from, from + sectors).reduce((sum, near) => sum + (face - near < 0.045), 0) / sectors : 0;
    for (let j = 0; j < sectors; j += 2) {
      let disc = 0, dark = 0, seen = 0;
      const angle = (j / sectors) * 2 * Math.PI;
      place.push(out, reach * Math.cos(angle), reach * Math.sin(angle));
      normal.push(1, 0, 0);
      if (ring < inner) {
        // all that passes in front of this place. a calliper stands still behind it and shows in the gaps, so only what
        // passes in front of the calliper counts there. where nothing stands, the gap is dark.
        mean.fill(0);
        const back = still.near[from + j];
        for (let i = from; i < from + sectors; i++) {
          if (back > -Infinity && wheel.near[i] <= back) continue;
          const depth = face - wheel.near[i];
          seen += 1 / sectors;
          for (let k = 0; k < 3; k++) mean[k] += (wheel.tint[i * 3 + k] * (depth < 0.045 ? 1 : 1 - 0.8 * shade)) / sectors;
          // the disc glows, and little light comes in behind the spokes.
          if (r > 0.605 * size && r < 1.18 * size && depth > 0.055 && depth < 0.085) disc += 1 / sectors;
          dark += T.MathUtils.smoothstep(depth, 0.02, 0.12) / sectors;
        }
        for (let k = 0; k < 3; k++) mean[k] /= seen || 1;
      } else mean.fill(0);
      colour.push(...mean, seen);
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

// the front of a wheel as a small picture: white where a spoke, the nut or the lip stands, black where the eye falls
// through to the brake. the light of the car finds the shade of the spokes and the round of their edges in it.
const fronts = new WeakMap(), fine = 512;
export function front({ geometry }) {
  if (fronts.has(geometry)) return fronts.get(geometry);
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const { attributes: { position }, index, boundingBox } = geometry;
  const { x: face, y: lip } = boundingBox.max, data = new Uint8Array(fine * fine);
  const place = (v) => ((v / lip + 1) * fine) / 2 - 0.5;
  for (let i = 0; i < index.count; i += 3) {
    const corners = [0, 1, 2].map((k) => index.getX(i + k));
    if (corners.some((k) => position.getX(k) < face - 0.045)) continue;
    const [ay, by, cy] = corners.map((k) => place(position.getY(k))), [az, bz, cz] = corners.map((k) => place(position.getZ(k)));
    // what looks away from the eye does not count.
    if ((by - ay) * (cz - az) <= (bz - az) * (cy - ay)) continue;
    const sides = [ay, az, by, bz, cy, cz, ay, az], last = Math.min(fine - 1, Math.max(az, bz, cz));
    for (let z = Math.max(0, Math.ceil(Math.min(az, bz, cz))); z <= last; z++) {
      let low = fine, high = -1;
      for (let k = 0; k < 6; k += 2) {
        const y0 = sides[k], z0 = sides[k + 1], y1 = sides[k + 2], z1 = sides[k + 3];
        if (z0 === z1 || (z - z0) * (z - z1) > 0) continue;
        const y = y0 + ((y1 - y0) * (z - z0)) / (z1 - z0);
        low = Math.min(low, y);
        high = Math.max(high, y);
      }
      if (low <= high) data.fill(255, Math.max(0, Math.ceil(low)) + z * fine, Math.min(fine - 1, Math.floor(high)) + 1 + z * fine);
    }
  }
  const picture = new T.DataTexture(data, fine, fine, T.RedFormat);
  picture.generateMipmaps = true;
  picture.minFilter = T.LinearMipmapLinearFilter;
  picture.magFilter = T.LinearFilter;
  picture.anisotropy = 4;
  picture.needsUpdate = true;
  fronts.set(geometry, picture);
  return picture;
}

// the parts of one wheel. the result fades from the sharp wheel to its rings: it takes
// the angle in radians that the wheel turns while the eye collects one picture.
export function whirl(pivot, radius, sides) {
  const { hub } = pivot.userData;
  const part = (group, name) => group.children.find((mesh) => mesh.name.startsWith(name));
  const rim = part(hub, "Rim"), lettering = part(hub, "Lettering");
  if (!rim?.geometry.attributes.color) return () => {};
  if (!shapes.has(rim.geometry)) {
    shapes.set(rim.geometry, { base: shape(rim, part(pivot, "Calliper"), lettering, radius), colours: new WeakMap() });
  }
  const { base, colours } = shapes.get(rim.geometry);
  const { metalness, roughness } = rim.material;
  const material = new T.MeshStandardMaterial({ vertexColors: true, transparent: true, metalness, roughness });
  const rings = new T.Mesh(base, material);
  if (lettering?.material.map) {
    pivot.userData.setSide = (pair) => {
      lettering.material.map = pair[pivot.position.x > 0 ? 1 : 0].map;
      const key = pair[0].map;
      if (!colours.has(key)) colours.set(key, painted(base, key.image, radius));
      rings.geometry = colours.get(key);
    };
    pivot.userData.setSide(sides);
  }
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
