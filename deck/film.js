import * as T from "./three.js";
import { fitLiners } from "./arch-liners.js";
import { fitPanels } from "./panel-fit.js";
import { wheel } from "./road-wheel.js";

// the imported wheels range from paper-thin photographs to solid black
// cylinders. keep the detailed original set on mcqueen. the others get a
// rounded tyre, inset barrel, machined lip, spokes and a hub on each axle.
// dimensions in metres: half track, tread width, finish, spoke count.
const wheels = {
  "jackson-storm": [0.97, 0.41, 0x405269, 10],
  "cruz-ramirez": [0.84, 0.31, 0x325cac, 5],
  "snot-rod": [0.91, 0.65, 0xbcc5cc, 5],
  dj: [0.846, 0.36, 0x6399c8, 7],
  "shu-todoroki": [0.91, 0.29, 0x888d99, 10],
  "bobby-swift": [0.96, 0.39, 0x574685, 8],
  "tow-mater": [0.81, 0.41, 0x966246, 6],
  "doc-hudson": [0.62, 0.27, 0xa89e94, 0],
  sally: [0.691, 0.253, 0xcbd3e3, 5],
  sarge: [0.63, 0.28, 0x636849, 6],
  fillmore: [0.82, 0.32, 0xc8c9ba, 0],
  guido: [0.24, 0.1, 0x5187b4, 0],
  "larry-rv": [0.81, 0.35, 0xc5c1b8, 8],
  "leak-less-52": [0.87, 0.29, 0x484b55, 8],
  "rpm-64": [0.69, 0.33, 0x585263, 8],
};

// these imports include stationary copies of the tyres in the body as
// well as the rolling parts. remove only the named copies before rigging.
const fixed = {
  "larry-rv": [1, 2, 5, 6, 9, 10, 13, 14],
  fillmore: [28, 33, 38, 43],
  "leak-less-52": [0, 2, 3, 5, 6, 8, 9, 11],
  sarge: [3, 7, 11, 15],
};
const radii = { "larry-rv": 0.428, fillmore: 0.37, "leak-less-52": 0.48, "doc-hudson": 0.32, dj: 0.47 };

// front tyre radius and width where they differ from the rear.
const steeringTyres = {
  "larry-rv": [0.49, 0.35],
  "snot-rod": [0.378, 0.31],
  "tow-mater": [0.475, 0.32],
  dj: [0.43, 0.36],
};

// the importer put the bonnet, arches and rear quarter panels under the
// wheel pivots. their vertices are still in body space, with the inverse
// pivot translation on the node. restore them before retiring the wheels.
function restorePanels(source, body) {
  const paint = body.getObjectByName("Paint");
  const panels = ["FrontL_w002", "FrontR_w002", "RearL_w", "RearR_w"];
  paint.geometry = T.mergeGeometries([paint.geometry, ...panels.map((name) => source.getObjectByName(name).geometry)]);
  paint.material.side = T.DoubleSide;
  // the separate hub caps would stick through a steered wheel.
  for (const n of [25, 28, 31, 34]) body.getObjectByName("Object_370" + n).removeFromParent();
  // these loose fragments all use chassis coordinates. batch by the two
  // opaque atlases, leaving the glass and the brake mask independent.
  for (const name of ["material_0", "material_3"]) {
    const parts = body.children.filter((mesh) => mesh.material.name === name);
    parts[0].geometry = T.mergeGeometries(parts.map((part) => part.geometry));
    body.remove(...parts.slice(1));
  }
  body.userData.axles = [-0.79, 1.095];
}

function levelTruck(body) {
  // undo the roll baked into the parked truck around its chassis centre.
  // bake the same correction into the brake mask used to project light.
  const level = new T.Matrix4().makeTranslation(0, 0.93, 0)
    .multiply(new T.Matrix4().makeRotationZ(-0.11))
    .multiply(new T.Matrix4().makeTranslation(-0.06, -0.9, 0));
  const done = new Set();
  body.traverse(({ geometry }) => {
    if (!geometry || done.has(geometry)) return;
    geometry.applyMatrix4(level);
    done.add(geometry);
  });
  body.userData.axles = [-0.95, 1.52];
}

function fitWheels(source, id) {
  if (!wheels[id]) return;
  const [track, width, finish, spokes] = wheels[id];
  const body = source.getObjectByName("Chassis");
  for (const index of fixed[id] ?? []) {
    const name = "Geom3D" + (index ? String(index).padStart(3, "0") : "");
    body.getObjectByName(name)?.removeFromParent();
  }
  if (id === "dj") restorePanels(source, body);
  if (id === "tow-mater") levelTruck(body);
  if (id === "sally" || id === "snot-rod") {
    // even the individual sidewall facets were separate stationary objects.
    for (const mesh of [...body.children]) {
      const remove = id === "sally"
        ? ["[Color_009]", "SALLY1"].includes(mesh.material?.name) || mesh.name.startsWith("Geom3D_Porsche_Wheel")
        : mesh.material?.name === "Tires";
      if (remove) mesh.removeFromParent();
    }
  }
  // the rv was centred on its flag, half a metre beyond the mirror.
  if (id === "larry-rv") {
    for (const part of body.children) part.position.x -= 0.46;
    body.userData.axles = [-1.345, 2.14];
  }
  if (id === "guido") {
    const base = new T.BoxGeometry(0.43, 0.15, 0.83).translate(0, 0.16, -0.29);
    body.add(new T.Mesh(base, new T.MeshStandardMaterial({ color: 0x196bb0, roughness: 0.4 })));
  }
  const data = body.userData;
  data.radius = radii[id] ?? data.radius;
  data.track = [track, track];
  data.widths = [width, width];
  const rear = wheel(data.radius, width, finish, spokes);
  const [frontRadius, frontWidth] = steeringTyres[id] ?? [data.radius, width];
  data.radii = [data.radius, frontRadius];
  data.widths[1] = frontWidth;
  const front = steeringTyres[id] ? wheel(frontRadius, frontWidth, finish, spokes) : rear;
  for (const name of ["RearR", "RearL", "FrontR", "FrontL"]) {
    const pivot = source.getObjectByName(name);
    const steering = name.startsWith("Front");
    const radius = steering ? frontRadius : data.radius;
    pivot.userData.radius = radius;
    pivot.position.set(Math.sign(pivot.position.x) * track, radius, data.axles[steering ? 1 : 0]);
    pivot.clear().add(...(steering ? front : rear).map((mesh) => mesh.clone()));
  }
}

// two bodies have no tail lamps. join the two lenses in local coordinates
// so the normal brake shader and its projected glow follow the same shape.
function rearLights(body, van) {
  const [x, y, z, w, h] = van ? [0.8, 1.02, -3.06, 0.18, 0.27] : [0.16, 0.17, -0.71, 0.075, 0.044];
  const pair = (width, height, depth, at) => T.mergeGeometries([-x, x].map((side) =>
    new T.BoxGeometry(width, height, depth).translate(side, y, at)));
  const trim = new T.MeshStandardMaterial({ color: 0x26292e, roughness: 0.42 });
  body.add(new T.Mesh(pair(w * 1.22, h * 1.22, w * 0.65, z + w * 0.2), trim));
  const glass = pair(w, h, w * 0.2, z - w * 0.16);
  glass.computeBoundingBox();
  const lamps = new T.Mesh(glass, new T.MeshStandardMaterial({ name: "Brakelight" }));
  lamps.name = "Brakelight";
  body.add(lamps);
  if (van) {
    const bumper = new T.BoxGeometry(1.93, 0.16, 0.56).translate(0, 0.8, -2.83);
    const stripe = new T.BoxGeometry(1.92, 0.065, 0.04).translate(0, 1.32, -3.05);
    const vents = Array.from({ length: 4 }, (_, i) =>
      new T.BoxGeometry(0.52, 0.025, 0.04).translate(0.49, 1.55 + i * 0.07, -3.05));
    body.add(new T.Mesh(T.mergeGeometries([bumper, stripe, ...vents]), trim));
  }
}

// measure once, in metres, before the grid shares this geometry. frame the
// whole silhouette, including roof accessories, when the driver rotates it.
export function prepareFilm(source, id) {
  fitWheels(source, id);
  const body = source.getObjectByName("Chassis");
  fitLiners(body, id);
  if (id === "larry-rv" || id === "guido") rearLights(body, id === "larry-rv");
  fitPanels(body, id);
  const bounds = new T.Box3().setFromObject(body, true);
  const size = bounds.getSize(new T.Vector3());
  body.userData.preview = {
    height: bounds.max.y,
    length: size.z,
    centre: bounds.max.y * 0.39,
    scale: Math.max(size.z / 4.45, bounds.max.y / 1.84),
  };
  const seen = new Set();
  const decals = ["leak-less-52", "cruz-ramirez", "sarge", "larry-rv", "fillmore"].includes(id);
  body.traverse(({ material }) => {
    if (!material || seen.has(material)) return;
    seen.add(material);
    if (material.map) material.map.anisotropy = 8;
    if (decals && material.map?.image.width > 64) material.map.userData.livery = true;
    // a soft bounce in the colour of the livery keeps the face and the
    // shadow side readable against the sun without whitening the paint.
    if (material.name === "Paint" && material.map) {
      material.emissiveMap = material.map;
      material.emissive.setScalar(0.14);
    }
  });
}
