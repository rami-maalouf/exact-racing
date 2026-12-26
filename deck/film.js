import * as T from "./three.js";

// the imported wheels range from paper-thin photographs to solid black
// cylinders. keep the detailed original set on mcqueen. the others get a
// rounded tyre, inset barrel, machined lip, spokes and a hub on each axle.
// dimensions in metres: half track, tread width, finish, spoke count.
const wheels = {
  "jackson-storm": [0.97, 0.41, 0x405269, 10],
  "cruz-ramirez": [0.84, 0.31, 0x325cac, 5],
  "snot-rod": [0.91, 0.65, 0xbcc5cc, 5],
  dj: [0.89, 0.36, 0x6399c8, 7],
  "shu-todoroki": [0.91, 0.29, 0x888d99, 10],
  "bobby-swift": [0.96, 0.39, 0x574685, 8],
  "tow-mater": [0.81, 0.41, 0x966246, 6],
  "doc-hudson": [0.62, 0.27, 0xa89e94, 0],
  sally: [0.65, 0.26, 0xcbd3e3, 5],
  sarge: [0.63, 0.28, 0x636849, 6],
  fillmore: [0.82, 0.32, 0xc8c9ba, 0],
  guido: [0.24, 0.1, 0x5187b4, 0],
  "larry-rv": [0.81, 0.35, 0xc5c1b8, 8],
  "leak-less-52": [0.87, 0.29, 0x484b55, 8],
  "rpm-64": [0.69, 0.33, 0x585263, 8],
};

function wheel(radius, width, finish, spokes) {
  const face = width / 2;
  const lathe = (profile) => new T.LatheGeometry(profile.map(([r, x]) => new T.Vector2(r * radius, x * face)), 40)
    .rotateZ(-Math.PI / 2);
  const rubber = new T.MeshStandardMaterial({ name: "Rubber", roughness: 0.81 });
  const tread = lathe([
    [0.59, -0.96], [0.81, -1], [0.94, -0.94], [0.99, -0.8], [1, -0.65],
    [1, 0.65], [0.99, 0.8], [0.94, 0.94], [0.82, 1], [0.68, 1], [0.59, 0.96],
  ]);
  const pieces = [];
  function add(geometry, hex) {
    const color = new T.Color(hex);
    const count = geometry.attributes.position.count;
    const colors = new Float32Array(3 * count);
    for (let i = 0; i < count; i++) color.toArray(colors, 3 * i);
    geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
    pieces.push(geometry);
  }
  add(lathe([[0, -0.94], [0.61, -0.94], [0.61, 0.97], [0.55, 0.97], [0.55, 0.58], [0, 0.58]]), 0x292a30);
  add(lathe([[0.64, 0.98], [0.61, 1.01], [0.57, 1], [0.55, 0.92]]), 0xc4c7ce);
  if (spokes) {
    for (let i = 0; i < spokes; i++) {
      add(new T.BoxGeometry(0.075 * radius, 0.48 * radius, (spokes > 7 ? 0.08 : 0.13) * radius)
        .rotateX(0.15).translate(0.83 * face, 0.36 * radius, 0).rotateX(i * 2 * Math.PI / spokes), finish);
    }
    add(lathe([[0.22, 0.6], [0.22, 0.9], [0.17, 0.96], [0, 0.96]]), finish);
  } else {
    add(lathe([[0.55, 0.75], [0.5, 0.95], [0.42, 1.03], [0.25, 1.09], [0, 1.1]]), finish);
    add(lathe([[0.88, 0.98], [0.82, 1.01], [0.67, 1.01]]), 0xe3dcc7);
  }
  add(lathe([[0.105, 0.96], [0.1, 1.13], [0, 1.13]]), 0xa5acba);
  const alloy = new T.MeshStandardMaterial({ name: "Alloy", vertexColors: true, metalness: 0.62, roughness: 0.32 });
  return [new T.Mesh(tread, rubber), new T.Mesh(T.mergeGeometries(pieces), alloy)];
}

// these imports include stationary copies of the tyres in the body as
// well as the rolling parts. remove only the named copies before rigging.
const fixed = {
  "larry-rv": [1, 2, 5, 6, 9, 10, 13, 14],
  fillmore: [28, 33, 38, 43],
  "leak-less-52": [0, 2, 3, 5, 6, 8, 9, 11],
  sarge: [3, 7, 11, 15],
};
const radii = { "larry-rv": 0.47, fillmore: 0.37, "leak-less-52": 0.48, "doc-hudson": 0.32, dj: 0.48 };

function fitWheels(source, id) {
  if (!wheels[id]) return;
  const [track, width, finish, spokes] = wheels[id];
  const body = source.getObjectByName("Chassis");
  for (const index of fixed[id] ?? []) {
    const name = "Geom3D" + (index ? String(index).padStart(3, "0") : "");
    body.getObjectByName(name)?.removeFromParent();
  }
  // the rv was centred on its flag, half a metre beyond the mirror.
  if (id === "larry-rv") for (const part of body.children) part.position.x -= 0.46;
  if (id === "guido") {
    const base = new T.BoxGeometry(0.43, 0.15, 0.83).translate(0, 0.16, -0.29);
    body.add(new T.Mesh(base, new T.MeshStandardMaterial({ color: 0x196bb0, roughness: 0.4 })));
  }
  const data = body.userData;
  data.radius = radii[id] ?? data.radius;
  data.track = [track, track];
  data.widths = [width, width];
  const rear = wheel(data.radius, width, finish, spokes);
  // the dragster runs a much smaller pair on the front axle.
  const drag = id === "snot-rod";
  const front = drag ? wheel(0.37, 0.31, finish, spokes) : rear;
  if (drag) data.widths[1] = 0.31;
  for (const name of ["RearR", "RearL", "FrontR", "FrontL"]) {
    const pivot = source.getObjectByName(name);
    const steering = name.startsWith("Front");
    const radius = steering && drag ? 0.37 : data.radius;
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
  if (id === "larry-rv" || id === "guido") rearLights(body, id === "larry-rv");
  const bounds = new T.Box3().setFromObject(body, true);
  const size = bounds.getSize(new T.Vector3());
  body.userData.preview = {
    height: bounds.max.y,
    length: size.z,
    centre: bounds.max.y * 0.39,
    scale: Math.max(size.z / 4.45, bounds.max.y / 1.84),
  };
  const seen = new Set();
  body.traverse(({ material }) => {
    if (!material || seen.has(material)) return;
    seen.add(material);
    if (material.map) material.map.anisotropy = 8;
    // a soft bounce in the colour of the livery keeps the face and the
    // shadow side readable against the sun without whitening the paint.
    if (material.name === "Paint" && material.map) {
      material.emissiveMap = material.map;
      material.emissive.setScalar(0.14);
    }
  });
}
