import * as T from "./three.js";
import { vectorGT } from "./vector.js";

const finish = (color, roughness = 0.35, metalness = 0.45) =>
  new T.MeshStandardMaterial({ color, roughness, metalness, envMapIntensity: 0.85 });
const carbon = finish(0x17191f, 0.38),
  steel = finish(0x747780, 0.28, 0.78);
const black = finish(0x0b0d12, 0.56, 0.1),
  white = finish(0xf4f0e9, 0.24, 0.3);
const rubber = finish(0x1a1a1c, 0.76, 0.02);
const palette = [0xff3913, 0x009cd2, 0xfac21e, 0x7938ee];
function texture(width, height, paint) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext("2d"), width, height);
  const t = new T.CanvasTexture(canvas);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const shadow = new T.MeshBasicMaterial({
  transparent: true,
  depthWrite: false,
  map: texture(256, 512, (c, w, h) => {
    c.filter = "blur(14px)";
    c.fillStyle = "#03040bf5";
    c.fillRect(38, 40, w - 76, h - 80);
  }),
});
const shadowGeometry = new T.PlaneGeometry(3.12, 6.4).rotateX(-Math.PI / 2);

function badge(text, width, height) {
  const map = texture(512, 88, (c, w, h) => {
    c.fillStyle = "#101217";
    c.fillRect(0, 0, w, h);
    c.font = "italic 900 70px Arial";
    c.textAlign = "center";
    c.fillStyle = "#f3f2eb";
    c.fillText(text, w / 2, 69, w * 0.92);
  });
  const panel = new T.Mesh(new T.PlaneGeometry(width, height), new T.MeshBasicMaterial({ map }));
  panel.rotation.y = Math.PI;
  return panel;
}

// each ring specifies longitudinal station, half width, floor and crown.
function loft(rings, squared = 0.72) {
  const vertices = [],
    triangles = [],
    count = 24;
  for (const [i, [z, w, b, t, x = 0]] of rings.entries()) {
    for (let j = 0; j < count; j++) {
      const a = (j * 2 * Math.PI) / count;
      const curve = (v) => Math.sign(v) * Math.pow(Math.abs(v), squared);
      vertices.push(x + w * curve(Math.cos(a)), (b + t + (t - b) * curve(Math.sin(a))) / 2, z);
      if (!i) continue;
      const u = (i - 1) * count + j,
        v = (i - 1) * count + ((j + 1) % count);
      triangles.push(u, v, u + count, v, v + count, u + count);
    }
  }
  const last = (rings.length - 1) * count;
  for (let j = 1; j < count - 1; j++) triangles.push(0, j + 1, j, last, last + j, last + j + 1);
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  g.setIndex(triangles);
  g.computeVertexNormals();
  return g;
}

function parts(group) {
  const batches = new Map();
  function add(mat, g, x = 0, y = 0, z = 0) {
    if (!batches.has(mat)) batches.set(mat, []);
    const geo = g.index ? g.toNonIndexed() : g;
    geo.deleteAttribute("uv");
    batches.get(mat).push(geo.translate(x, y, z));
  }
  function box(mat, x, y, z, w, h, d, angle = 0) {
    add(mat, new T.BoxGeometry(w, h, d).rotateX(angle), x, y, z);
  }
  function link(mat, start, end, r) {
    const a = new T.Vector3(...start),
      b = new T.Vector3(...end);
    const tube = new T.CylinderGeometry(r, r, a.distanceTo(b), 10);
    tube.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), b.clone().sub(a).normalize()),
    );
    add(mat, tube, ...a.lerp(b, 0.5).toArray());
  }
  function bake() {
    for (const [mat, geo] of batches) group.add(new T.Mesh(T.mergeGeometries(geo), mat));
  }
  return { add, box, link, bake };
}

const wheelCache = new Map();
function slick(rear, side, z) {
  const key = side + ":" + rear;
  if (!wheelCache.has(key)) {
    const hub = new T.Group();
    const { add, box, bake } = parts(hub);
    const w = rear ? 0.415 : 0.335;
    const cylinder = (mat, r, d, x = 0) =>
      add(mat, new T.CylinderGeometry(r, r, d, 48).rotateZ(Math.PI / 2), x);
    const ring = (mat, r, t, x) => add(mat, new T.TorusGeometry(r, t, 8, 48).rotateY(Math.PI / 2), x);
    cylinder(rubber, 0.351, w - 0.045);
    for (const s of [-1, 1]) ring(rubber, 0.324, 0.028, s * (w / 2 - 0.023));
    const x = (side * w) / 2;
    cylinder(rubber, 0.322, w);
    ring(white, 0.303, 0.004, x);
    ring(black, 0.31, 0.003, x);
    cylinder(black, 0.243, w + 0.009);
    ring(steel, 0.233, 0.008, x + side * 0.006);
    cylinder(steel, 0.166, w + 0.012);
    cylinder(carbon, 0.147, w + 0.018);
    for (let i = 0; i < 12; i++) {
      const angle = (i * Math.PI) / 6;
      add(carbon, new T.BoxGeometry(0.02, 0.17, 0.024).translate(0, 0.13, 0).rotateX(angle), x + side * 0.02);
    }
    cylinder(steel, 0.06, w + 0.05);
    box(black, x + side * 0.027, 0, 0, 0.02, 0.076, 0.076);
    bake();
    wheelCache.set(key, hub);
  }
  const wheel = new T.Group();
  wheel.position.set(side * 0.824, 0.351, z);
  wheel.userData.hub = wheelCache.get(key).clone();
  wheel.add(wheel.userData.hub);
  return wheel;
}

function singleSeater(index) {
  const body = new T.Group();
  const { add, box, link, bake } = parts(body);
  const paint = finish(palette[index], 0.22, 0.46);
  const lights = new T.MeshBasicMaterial({ color: 0xfc2305 });
  const wheels = [];
  // survival cell, intake and tapering nose
  add(
    paint,
    loft([
      [-2.07, 0.17, 0.17, 0.46],
      [-1.46, 0.29, 0.1, 0.53],
      [-0.95, 0.36, 0.11, 0.64],
      [-0.54, 0.42, 0.12, 0.73],
      [0.42, 0.416, 0.15, 0.68],
      [0.85, 0.34, 0.17, 0.64],
      [1.3, 0.255, 0.205, 0.58],
      [1.77, 0.19, 0.27, 0.52],
      [2.25, 0.14, 0.22, 0.385],
      [2.59, 0.11, 0.17, 0.26],
      [2.66, 0.066, 0.177, 0.23],
    ]),
  );
  add(
    paint,
    loft([
      [-1.91, 0.032, 0.36, 0.59],
      [-1.34, 0.12, 0.36, 0.81],
      [-0.55, 0.22, 0.59, 1.035],
      [-0.38, 0.19, 0.64, 1.066],
      [-0.32, 0.112, 0.8, 1.05],
    ]),
  );
  add(black, new T.SphereGeometry(0.13, 16, 12).scale(0.76, 0.65, 0.52), 0, 0.946, -0.328);
  add(black, new T.SphereGeometry(1, 30, 16).scale(0.34, 0.157, 0.56), 0, 0.625, 0.002);
  add(white, new T.SphereGeometry(0.162, 32, 20), 0, 0.808, -0.05);
  add(carbon, new T.SphereGeometry(0.165, 32, 16).scale(1.01, 0.62, 1.03), 0, 0.802, -0.034);
  link(carbon, [0, 0.63, 0.59], [0, 0.92, 0.43], 0.024);
  box(carbon, 0, 0.112, -0.33, 1.82, 0.074, 2.39);
  box(carbon, 0, 0.13, -1.72, 1.21, 0.116, 1.01, -0.1);
  for (let i = -3; i <= 3; i++) box(carbon, i * 0.165, 0.154, -2.006, 0.026, 0.176, 0.525, 0.06);
  box(lights, 0, 0.323, -2.185, 0.115, 0.096, 0.07);
  add(steel, new T.CylinderGeometry(0.083, 0.083, 0.304, 24).rotateX(Math.PI / 2), 0, 0.467, -2.02);
  add(black, new T.CylinderGeometry(0.071, 0.071, 0.31, 24).rotateX(Math.PI / 2), 0, 0.467, -2.02);
  for (const side of [-1, 1]) {
    const x = side;
    add(
      paint,
      loft([
        [-1.446, 0.094, 0.18, 0.33, x * 0.35],
        [-1.1, 0.177, 0.145, 0.43, x * 0.48],
        [-0.51, 0.303, 0.18, 0.56, x * 0.558],
        [0.29, 0.297, 0.23, 0.627, x * 0.592],
        [0.48, 0.256, 0.28, 0.584, x * 0.594],
        [0.54, 0.21, 0.33, 0.531, x * 0.59],
      ]),
    );
    box(black, x * 0.59, 0.42, 0.537, 0.363, 0.16, 0.016);
    box(white, x * 0.878, 0.439, 0.173, 0.024, 0.073, 0.377, -0.08);
    link(carbon, [x * 0.336, 0.59, 0.39], [x * 0.595, 0.69, 0.465], 0.018);
    add(paint, new T.RoundedBoxGeometry(0.179, 0.084, 0.108, 2, 0.032), x * 0.636, 0.709, 0.465);
    const halo = new T.CatmullRomCurve3([
      new T.Vector3(x * 0.34, 0.69, -0.372),
      new T.Vector3(x * 0.34, 0.91, -0.16),
      new T.Vector3(x * 0.28, 0.923, 0.29),
      new T.Vector3(0, 0.92, 0.43),
    ]);
    add(carbon, new T.TubeGeometry(halo, 22, 0.023, 8, false));
    for (const z of [-1.59, 1.61]) {
      wheels.push(slick(z < 0, x, z));
      for (const level of [0.235, 0.453]) {
        for (const dz of [-0.32, 0.32])
          link(carbon, [x * 0.154, level, z + dz], [x * 0.772, level - 0.032, z], 0.022);
      }
      link(steel, [x * 0.17, 0.523, z - 0.075], [x * 0.705, 0.221, z], 0.019);
    }
    box(paint, x * 0.963, 0.196, 2.309, 0.037, 0.228, 0.59, -0.12);
    box(carbon, x * 0.163, 0.64, -1.898, 0.047, 0.74, 0.098, -0.24);
    box(paint, x * 0.543, 0.822, -2.018, 0.046, 0.407, 0.501, -0.06);
  }
  for (let j = 0; j < 4; j++)
    box(j === 2 ? paint : carbon, 0, 0.097 + j * 0.051, 2.52 - j * 0.139, 1.925, 0.035, 0.179, 0.17);
  box(carbon, 0, 0.739, -2.001, 1.11, 0.063, 0.444, 0.22);
  box(carbon, 0, 0.944, -2.125, 1.088, 0.132, 0.117, 0.21);
  // upright wing endplates and identification numbers on both sides.
  const number = texture(192, 128, (ctx, w, h) => {
    ctx.fillStyle = "#091019";
    ctx.beginPath();
    ctx.moveTo(w * 0.16, 0);
    ctx.lineTo(w, 0);
    ctx.lineTo(w * 0.84, h);
    ctx.lineTo(0, h);
    ctx.fill();
    ctx.font = "italic 900 102px Arial";
    ctx.textAlign = "center";
    ctx.fillStyle = "#fffaf2";
    ctx.fillText(["07", "21", "36", "12"][index], w / 2, h * 0.8);
  });
  const plate = new T.MeshBasicMaterial({ map: number, transparent: true, depthWrite: false });
  for (const side of [-1, 1]) {
    const panel = new T.Mesh(new T.PlaneGeometry(0.405, 0.27), plate);
    panel.position.set(side * 0.568, 0.823, -2.018);
    panel.rotation.set(-0.06, (side * Math.PI) / 2, 0, "XYZ");
    body.add(panel);
    const mark = badge("E X A C T", 0.47, 0.107);
    mark.rotation.y = (side * Math.PI) / 2;
    mark.position.set(side * 0.983, 0.189, 2.29);
    body.add(mark);
    // narrow pinstripes follow the upper edge of the sidepods.
    const rail = new T.CatmullRomCurve3([
      new T.Vector3(side * 0.57, 0.315, -1.12),
      new T.Vector3(side * 0.77, 0.473, -0.5),
      new T.Vector3(side * 0.837, 0.535, 0.19),
      new T.Vector3(side * 0.74, 0.56, 0.495),
    ]);
    add(carbon, new T.TubeGeometry(rail, 24, 0.018, 6, false));
  }
  const decal = badge("E X A C T", 1.027, 0.121);
  decal.position.set(0, 0.947, -2.197);
  body.add(decal);
  bake();
  return { body, wheels, lights, radius: 0.351 };
}

let gt;
export async function loadGT() {
  gt = (await new T.GLTFLoader().loadAsync(new URL("vector-gt.glb", import.meta.url).href)).scene;
}

export function vehicle(formula, index) {
  const root = new T.Group();
  const rig = formula ? singleSeater(index) : vectorGT(gt, badge("EXACT", 0.52, 0.134));
  if (!formula) {
    rig.paint.color.setHex(palette[index]);
    rig.paint.roughness = 0.265;
    rig.paint.metalness = 0.36;
    root.add(rig.tyres);
  }
  const contact = new T.Mesh(
    T.mergeGeometries(
      rig.wheels.map(({ position: p }) =>
        new T.PlaneGeometry(0.76, 1.13).rotateX(-Math.PI / 2).translate(p.x, 0.03, p.z),
      ),
    ),
    shadow,
  );
  root.add(contact);
  const ground = new T.Mesh(shadowGeometry, shadow);
  ground.position.y = 0.027;
  root.add(ground, rig.body, ...rig.wheels);
  let spin = 0;
  function update(car, dt, distance) {
    rig.distance?.(distance);
    spin = (spin + (car.speed * dt) / rig.radius) % (2 * Math.PI);
    for (const wheel of rig.wheels) {
      wheel.rotation.y = wheel.position.z > 0 ? (-0.35 * car.steer) / (1 + car.speed ** 2 * 0.002) : 0;
      wheel.userData.hub.rotation.x = spin;
    }
    rig.body.rotation.x = T.MathUtils.damp(
      rig.body.rotation.x,
      car.brake * 0.019 - car.throttle * 0.009,
      12,
      dt,
    );
    rig.body.rotation.z = T.MathUtils.damp(
      rig.body.rotation.z,
      car.steer * Math.min(1, car.speed * 0.05) * 0.022,
      10,
      dt,
    );
    if (formula) rig.lights.color.setHex(car.brake > 0.05 ? 0xff4a1a : 0x610d0b);
    else rig.lights.emissiveIntensity = car.brake > 0.05 ? 3 : 0.4;
  }
  return { root, update };
}
