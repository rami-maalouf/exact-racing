import * as T from "./three.js";

const { smoothstep, lerp } = T.MathUtils;
const alloy = 0xd1d8de, black = 0x101722;
const line = (points, radius) =>
  new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))), points.length + 3, radius, 6);

// loft the measured sections as one indexed panel per surface. the paint
// sample on this import is constant, its markings are individual meshes.
function panel(cols, rows, at, flip = false) {
  const vertices = [], uv = [], faces = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const k = vertices.length / 3;
      vertices.push(...at(i / cols, j / rows, i, j));
      uv.push(i / cols, j / rows);
      if (i === cols || j === rows) continue;
      const l = k + cols + 1;
      if (flip) faces.push(k, l, k + 1, l, l + 1, k + 1);
      else faces.push(k, k + 1, l, l, k + 1, l + 1);
    }
  }
  const mesh = new T.BufferGeometry().setIndex(faces);
  mesh.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  mesh.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  mesh.computeVertexNormals();
  return mesh;
}

const end = (x, z) => z - Math.sign(z) * 0.185 * (x / 0.78) ** 4 * smoothstep(Math.abs(z), 1.7, 2.5);
const width = (z) => 0.818 + 0.058 * smoothstep(Math.abs(z), 0.25, 1.69)
  - 0.099 * smoothstep(Math.abs(z), 2.03, 2.49);

// from the hood centre over the rolled shoulder down to the wheel opening.
// the rear skirt covers the upper half of the whitewall.
function section(z, axles) {
  const w = width(z), near = end(w, z);
  const back = smoothstep(-z, 1.1, 2.56), nose = smoothstep(z, 1.18, 2.49);
  const hood = 1.064 - 0.255 * back - 0.121 * nose;
  const shoulder = 0.985 - 0.22 * back + 0.03 * nose - 0.114 * smoothstep(z, 2.17, 2.54);
  const diff = (near - axles[Number(z > 0)]) / 0.395;
  const low = 0.235 + 0.048 * nose + 0.089 * back;
  const rise = Math.max(0, 1 - diff * diff);
  const sill = low + (z < 0 ? 0.098 * rise : 0.439 * Math.sqrt(rise));
  const points = [
    [0, hood], [0.13, hood - 0.004], [0.28, hood - 0.014], [0.39, hood - 0.033],
    [0.45, hood - 0.056], [0.485, hood - 0.064], [0.52, lerp(hood - 0.064, shoulder, 0.61)],
    [0.589, shoulder - 0.009], [0.67, shoulder], [w - 0.077, shoulder - 0.016],
    [w - 0.032, shoulder - 0.052], [w - 0.008, shoulder - 0.109], [w, shoulder - 0.167],
    [w, lerp(shoulder - 0.167, sill, 0.52)], [w - 0.009, sill + 0.04],
    [w - 0.019, sill + 0.012], [w - 0.037, sill], [0.41, sill],
  ];
  // the roll at the ends is shared by both the deck and the vertical panel.
  const roll = Math.sign(z) * 0.048 * smoothstep(Math.abs(z), 2.32, 2.5);
  const half = points.map(([x, y], i) => [x, y, end(x, z) - roll * (1 - smoothstep(i, 12, 16))]);
  return [...half.slice(1).reverse().map(([x, y, z]) => [-x, y, z]), ...half];
}

// the swept windscreen runs into the chrome pillars. the rear window
// follows the much longer slope of the fastback.
const pane = (v) => 0.748 - 0.145 * v;
const cowl = (s, v) => [s * pane(v), 0.973 + v * 0.42, 1.055 - 0.316 * v - 0.115 * s * s];
const tail = (s, v) => [s * pane(v), 0.973 + v * 0.42, -1.584 + 0.688 * v + 0.211 * v ** 2 + 0.223 * s * s];
function side(sign, u, v) {
  return [sign * (pane(v) + 0.02 * Math.sin(v * Math.PI)), 0.973 + v * 0.42,
    lerp(cowl(sign, v)[2], tail(sign, v)[2], u)];
}

export function fitClassic(body, add) {
  const get = (name) => body.getObjectByName(name);
  const { axles } = body.userData;
  const paint = get("Paint");
  const shell = [], windows = [];
  // replace only the single-sided sheet metal and the old flat strips.
  for (const name of ["Geom3D001", "Geom3D003", "Geom3D005", "Geom3D009", "Geom3D_004", "Geom3D_005"]) {
    get(name).removeFromParent();
  }
  const stations = Array.from({ length: 97 }, (_, i) => section(lerp(2.496, -2.52, i / 96), axles));
  const cols = stations[0].length - 1;
  shell.push(panel(cols, 96, (_, __, i, j) => stations[j][i]));
  for (const j of [0, 96]) {
    const rim = stations[j].slice(4, -4);
    shell.push(panel(rim.length - 1, 6, (u, v, i) => {
      const [x, y, z] = rim[i];
      return [x, lerp(j ? 0.33 : 0.28, y, v), lerp(end(x, j ? -2.52 : 2.496), z, v ** 6)];
    }, j > 0));
  }
  // roll the roof down into the gutters and form the trunk under the rear glass.
  shell.push(panel(22, 20, (u, v) => {
    const s = 2 * u - 1;
    return [s * pane(1), 1.393 + 0.089 * Math.sqrt(1 - s ** 4) * Math.sin(Math.PI * v) ** 0.45,
      lerp(cowl(s, 1)[2], tail(s, 1)[2], v)];
  }));
  shell.push(panel(22, 14, (u, v) => tail(2 * u - 1, 1.27 * v - 0.27), true));
  shell.push(panel(22, 4, (u, v) => cowl(2 * u - 1, v)));
  // the original eyes and windscreen are separate, almost coplanar faces.
  // bend all three in the same local frame so the iris stays on the glass.
  for (const name of ["Geom3D006", "Geom3D007", "Geom3D008"]) {
    const part = get(name), p = part.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i);
      const height = y + 0.056 * (x / 0.74) ** 4;
      const t = (height - 1.058) / 0.305;
      const v = 0.14 + 0.78 * t;
      const s = (x - 0.009) / (0.788 - 0.14 * t);
      const [a, b, c] = cowl(s, v);
      p.setXYZ(i, a, b, c + (name === "Geom3D006" ? 0.009 : 0.016));
    }
    part.geometry.computeVertexNormals();
    part.geometry.computeBoundingBox();
  }
  get("Geom3D006").material.color.setHex(0xf9f7ee);
  get("Geom3D007").material.color.setHex(0x101822);
  get("Geom3D008").material.color.setHex(0x569fbc);
  for (const sign of [-1, 1]) {
    shell.push(panel(18, 7, (u, v) => side(sign, u, 1.27 * v - 0.27), sign < 0));
    windows.push(panel(16, 6, (u, v) => {
      const [x, y, z] = side(sign, 0.04 + u * 0.903, 0.147 + 0.744 * v);
      return [x + sign * 0.009, y, z];
    }, sign < 0));
  }
  windows.push(panel(16, 8, (u, v) => {
    const [x, y, z] = tail((2 * u - 1) * 0.826, 0.236 + v * 0.662);
    return [x, y, z - 0.014];
  }, true));
  get("SideGlass").geometry = T.mergeGeometries(windows);
  paint.geometry = T.mergeGeometries(shell);
  paint.geometry.computeBoundingBox();
  const grille = (s, v) => {
    const x = s * 0.687;
    const height = 0.371 * Math.sqrt(1 - 0.965 * s * s);
    return [x, 0.439 + v * height, end(x, 2.507)];
  };
  get("Geom3D002").geometry = panel(32, 4, (u, v) => grille(2 * u - 1, v));
  get("Geom3D002").material.color.setHex(0x080e18);
  get("Geom3D004").position.set(0.074, -0.022, 0.057);
  // the brake shader and its glow must use the same surface as the lenses.
  const lenses = [-1, 1].map((sign) => new T.SphereGeometry(1, 16, 8).scale(0.068, 0.096, 0.038)
    .rotateY(-sign * 0.49).translate(sign * 0.625, 0.596, -2.445));
  get("Geom3D_007").geometry = lenses[0];
  get("Geom3D_006").geometry = lenses[1];
  const brakes = get("Brakelight");
  brakes.geometry = T.mergeGeometries(lenses);
  brakes.geometry.computeBoundingBox();
  brightwork(add, axles, grille);
}

function brightwork(add, axles, grille) {
  const rail = (path, radius, color = alloy) => add(line(path, radius), color, 0, 0, 0);
  const curve = (f, radius, color) => rail(Array.from({ length: 13 }, (_, i) => f(i / 12)), radius, color);
  for (const z of axles) {
    const well = new T.CylinderGeometry(0.45, 0.45, 0.944, 24, 1, false, 0, Math.PI);
    add(well.rotateZ(Math.PI / 2), black, 0, 0.32, z);
  }
  add(new T.BoxGeometry(0.987, 0.142, 4.788), black, 0, 0.294, 0);
  for (const sign of [-1, 1]) {
    const bucket = new T.SphereGeometry(1, 16, 8).scale(0.117, 0.096, 0.122);
    add(bucket.rotateY(0.51 * sign), 0x17255e, 0.612 * sign, 0.827, 2.27);
    const ring = new T.TorusGeometry(0.107, 0.016, 6, 24).scale(1, 0.76, 1).rotateY(0.68 * sign);
    add(ring, alloy, 0.666 * sign, 0.83, 2.377);
    const tailring = new T.TorusGeometry(0.102, 0.013, 6, 20).scale(0.71, 1, 1).rotateY(-0.49 * sign);
    add(tailring, alloy, 0.625 * sign, 0.596, -2.445);
    add(new T.SphereGeometry(1, 14, 8).scale(0.036, 0.025, 0.046), 0xe98731, 0.676 * sign, 0.644, 2.388);
    for (const v of [0.141, 0.9]) curve((u) => side(sign, u, v), 0.017);
    for (const u of [0.035, 0.565, 0.945]) curve((v) => side(sign, u, 0.14 + 0.76 * v), 0.017);
    curve((u) => {
      const z = 1.49 - 3.56 * u;
      return [sign * width(z), 0.614 - 0.134 * u * u, end(width(z), z)];
    }, 0.021);
    for (const z of [1.242, 1.352]) {
      rail([-1, 0, 1].map((k) => [sign * width(z + k * 0.058), 0.614 - 0.053 * k, z + k * 0.058]), 0.015);
    }
    rail([[sign * 0.858, 0.247, 1.5], [sign * 0.813, 0.241, 0.59], [sign * 0.807, 0.24, 0],
      [sign * 0.834, 0.245, -0.894], [sign * 0.85, 0.258, -1.391]], 0.016);
    add(new T.SphereGeometry(1, 12, 6).scale(0.026, 0.023, 0.098), alloy, sign * 0.824, 0.89, -0.079);
  }
  for (const v of [0.236, 0.905]) curve((u) => tail((u * 2 - 1) * 0.83, v), 0.015);
  for (const sign of [-1, 1]) curve((v) => tail(sign * 0.83, 0.236 + v * 0.669), 0.015);
  curve((u) => cowl((u * 2 - 1) * 0.98, 0.924), 0.018);
  curve((u) => cowl((u * 2 - 1) * 0.98, 0.23 - 0.09 * (2 * u - 1) ** 2), 0.017);
  curve((v) => cowl(0, 0.14 + 0.784 * v), 0.02);
  curve((u) => grille(u * 2 - 1, 1), 0.024);
  curve((u) => grille((u * 2 - 1) * 0.969, 0.428), 0.018);
  add(new T.SphereGeometry(1, 16, 8).scale(0.119, 0.067, 0.041), alloy, 0, 0.784, 2.515);
  curve((u) => {
    const z = lerp(0.99, 2.446, u);
    return [0, 1.066 - 0.121 * smoothstep(z, 1.18, 2.49), z];
  }, 0.011);
  curve((u) => {
    const x = 0.795 * (u - 0.5);
    return [x, 0.626, end(x, -2.519)];
  }, 0.02);
  add(new T.SphereGeometry(1, 18, 8).scale(0.074, 0.064, 0.029), alloy, 0, 0.625, -2.531);
  add(new T.SphereGeometry(1, 18, 8).scale(0.056, 0.048, 0.017), 0xa2182a, 0, 0.625, -2.553);
  for (const z of [2.513, -2.51]) {
    for (const sign of [-1, 1]) {
      const overrider = new T.SphereGeometry(1, 12, 8).scale(0.043, 0.125, 0.073);
      add(overrider, alloy, sign * 0.487, 0.392, end(0.487, z) + Math.sign(z) * 0.04);
    }
    curve((u) => {
      const x = (u * 2 - 1) * 0.789;
      return [x, 0.379, end(x, z)];
    }, 0.072);
  }
}
