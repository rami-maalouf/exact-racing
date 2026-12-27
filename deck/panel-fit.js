import * as T from "./three.js";
import { fitArch, relaxArch } from "./arch-fit.js";
import { coachGlass, coachLamps } from "./coach-lamps.js";
import { camperTrim, liftTrim } from "./utility-trim.js";
import { raceSection, raceTrim } from "./race-panels.js";
import { fitClassic } from "./classic-fit.js";
import { fitUtility, fieldTrim, coachTrim } from "./utility-fit.js";
import { fitVan } from "./van-fit.js";

// the older imports were extruded from a side elevation. their doors,
// windows and even the roof can span a whole car in two triangles. split
// long edges before rounding, keeping uv seams and hard edges intact.
function refine(geometry, step) {
  const { position, normal, uv } = geometry.attributes;
  const xyz = Array.from(position.array), normals = Array.from(normal.array);
  const texture = uv && Array.from(uv.array);
  const edges = new Map(), faces = [];
  function length(a, b) {
    const i = a * 3, j = b * 3;
    return (xyz[i] - xyz[j]) ** 2 + (xyz[i + 1] - xyz[j + 1]) ** 2 + (xyz[i + 2] - xyz[j + 2]) ** 2;
  }
  function split(a, b, c) {
    const ab = length(a, b), bc = length(b, c), ca = length(c, a);
    if (Math.max(ab, bc, ca) <= step * step) {
      faces.push(a, b, c);
      return;
    }
    if (bc > ab && bc >= ca) [a, b, c] = [b, c, a];
    else if (ca > ab && ca > bc) [a, b, c] = [c, a, b];
    const key = Math.min(a, b) + ":" + Math.max(a, b);
    let m = edges.get(key);
    if (m === undefined) {
      m = xyz.length / 3;
      edges.set(key, m);
      for (const field of [xyz, normals]) {
        for (let i = 0; i < 3; i++) field.push((field[a * 3 + i] + field[b * 3 + i]) / 2);
      }
      if (uv) texture.push((texture[2 * a] + texture[2 * b]) / 2, (texture[2 * a + 1] + texture[2 * b + 1]) / 2);
    }
    split(a, m, c);
    split(m, b, c);
  }
  const index = geometry.index.array;
  for (let i = 0; i < index.length; i += 3) split(index[i], index[i + 1], index[i + 2]);
  const result = new T.BufferGeometry().setIndex(faces);
  result.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  result.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
  if (uv) result.setAttribute("uv", new T.Float32BufferAttribute(texture, 2));
  return result;
}

// transform normals with the local slope so reflections continue over
// the old triangle edges. the same bend applies to glass and brake masks.
function bendPanel(geometry, bend, offset = 0) {
  const p = new T.Vector3(), n = new T.Vector3(), matrix = new T.Matrix3();
  const dx = new T.Vector3(), dy = new T.Vector3(), dz = new T.Vector3();
  const { position, normal } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) + offset, y = position.getY(i), z = position.getZ(i);
    bend(p, x, y, z);
    bend(dx, x + 0.001, y, z).sub(p);
    bend(dy, x, y + 0.001, z).sub(p);
    bend(dz, x, y, z + 0.001).sub(p);
    matrix.set(dx.x, dy.x, dz.x, dx.y, dy.y, dz.y, dx.z, dy.z, dz.z).invert().transpose();
    n.fromBufferAttribute(normal, i).applyNormalMatrix(matrix);
    position.setXYZ(i, p.x - offset, p.y, p.z);
    normal.setXYZ(i, n.x, n.y, n.z);
  }
}

// width of the original sheet, half length, belt line, roof, shoulder
// width gain, and how far the corners of each bumper sweep back.
const sections = {
  sally: [0.634, 2.215, 1.07, 1.64, 0.202, 0.255],
  "doc-hudson": [0.74, 2.57, 1.04, 1.52, 0.09, 0.22],
  "rpm-64": [0.845, 2.55, 1.17, 1.70, 0.065, 0.19],
};

function contour(body, id, [half, length, belt, roof, flare, sweep] = []) {
  const { smoothstep } = T.MathUtils;
  const { axles } = body.userData;
  const coupe = id === "sally";
  const stock = id === "leak-less-52", sport = id === "cruz-ramirez";
  function bend(p, x, y, z) {
    if (stock || sport) {
      p.set(x, y, z);
      if (sport) fitArch(p, y, z, body.userData);
      return raceSection(p, p.x, p.y, p.z, stock, axles);
    }
    const side = Math.min(1.1, Math.abs(x) / half);
    const end = smoothstep(Math.abs(z), length * 0.66, length);
    const high = smoothstep(y, belt - 0.13, roof);
    const arch = 1 - smoothstep(Math.min(Math.abs(z - axles[0]), Math.abs(z - axles[1])), 0.12, 0.95);
    const waist = 1 - Math.min(1, ((y - belt * 0.68) / belt) ** 2);
    const width = half + flare * (0.72 + 0.28 * arch) + 0.08 * (waist - 0.86)
      - high * (flare * 0.5 + 0.09) - end * (coupe ? 0.115 : 0.065);
    const crown = smoothstep(y, 0.48, belt) * (1 - high);
    const shoulder = coupe && z > 0 ? 0.045 * arch * side ** 3 * crown : 0;
    p.set(
      x * width / half,
      y - (coupe ? 0.11 * smoothstep(y, 0.4, 1.65) : high * 0.055) - 0.055 * side ** 4 * (crown + high) + shoulder,
      z - Math.sign(z) * end * sweep * side ** 4,
    );
    return p;
  }
  for (const mesh of body.children) {
    if (!mesh.isMesh) continue;
    // only the badge and windscreen survive the classic's panel rebuild.
    if (id === "doc-hudson" && !/^Geom3D00[4678]$/.test(mesh.name)) continue;
    if (sport && ["Object_11", "Object_13", "Object_15", "Object_17", "Object_19"].includes(mesh.name)) {
      mesh.position.y -= 0.062;
      continue;
    }
    const fenders = sport && mesh.name === "Paint";
    const step = fenders ? 0.119 : sport ? 0.25 : 0.235;
    const geometry = refine(mesh.geometry, step);
    bendPanel(geometry, bend);
    if (fenders) relaxArch(geometry);
    geometry.computeBoundingBox();
    mesh.geometry = geometry;
  }
  if (stock || sport) raceTrim(body, stock, fittings, bend);
}

export function fitPanels(body, id) {
  if (sections[id] || id === "leak-less-52" || id === "cruz-ramirez") contour(body, id, sections[id]);
  if (id === "tow-mater") {
    const paint = body.getObjectByName("Paint").material;
    paint.clearcoat = 0;
    paint.userData.oxidized = true;
  }
  if (id === "sarge") fittings(body, (add) => {
    utilityTrim(add);
    fieldTrim(add);
  });
  if (id === "larry-rv") {
    body.getObjectByName("Geom3D018").material.color.setHex(0x3a414a);
    fittings(body, (add) => {
      camperTrim(add);
      coachTrim(add);
    });
  }
  if (id === "sarge" || id === "larry-rv") fitUtility(body, id, refine, bendPanel);
  if (id === "shu-todoroki") {
    // the two textured quads sit behind the opaque outer windshield.
    const driver = body.getObjectByName("Driver");
    driver.children.find((m) => m.material.name === "eye_brown").position.z += 0.026;
    for (const part of [...body.children]) {
      if (part.material?.name === "Shu_wheel") part.removeFromParent();
    }
  }
  if (id === "guido") {
    fittings(body, liftTrim);
    // half the cab and engine cover were wound inside out.
    body.getObjectByName("Paint").material.side = T.DoubleSide;
    const glass = body.getObjectByName("Geom3D003").material;
    glass.color.setHex(0x243b55);
    glass.roughness = 0.18;
    glass.metalness = 0.35;
  }
  if (id === "larry-rv" || id === "leak-less-52") {
    for (const { material } of body.children) {
      if (material.name === "[Translucent_Glass_Gray]") {
        material.transparent = false;
        material.opacity = 1;
        material.depthWrite = true;
        material.color.setHex(0x28384b);
        material.metalness = 0.34;
        material.roughness = 0.19;
      }
    }
  }
  if (id === "doc-hudson" || id === "fillmore") {
    const van = id === "fillmore";
    coachGlass(body, van);
    fittings(body, (add) => {
      coachLamps(add, van);
      if (!van) {
        classicTrim(add);
        fitClassic(body, add);
      }
    });
    if (van) fitVan(body, fittings);
  }
  if (id === "snot-rod") {
    // this map is one circular decal. the old renderer repeated the
    // texture over the entire windscreen, including its square backing.
    const glass = body.getObjectByName("Object_2001_1")?.material;
    if (!glass?.map) return;
    glass.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `
        vec2 point = vec2(abs(vMapUv.x - .5) - 1.15, .55 - vMapUv.y) * .75;
        vec3 decal = texture2D(map, point + .5).rgb;
        diffuseColor.rgb *= mix(decal, vec3(.94), smoothstep(.45, .47, length(point)));
      `);
    };
  }
  if (id === "sally") {
    const paint = body.getObjectByName("Paint");
    paint.material = new T.MeshPhysicalMaterial({ name: "Paint", clearcoat: 1, side: T.DoubleSide });
    body.userData.finish = 0x4794c1;
    fittings(body, coupeTrim);

    for (const part of body.children) {
      if (["<Gray6>", "[Translucent_Glass_Gray]1", "[Color_002]"].includes(part.material.name)) {
        part.material.color.setHex(0x192a3d);
        part.material.roughness = 0.16;
        part.material.metalness = 0.36;
      }
    }
  }
}

// keep the smaller fittings in one draw and share their geometry across the grid.
function fittings(body, build) {
  const pieces = [];
  function add(shape, colour, x, y, z) {
    shape.translate(x, y, z);
    const tint = new T.Color(colour);
    const colors = new Float32Array(shape.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    shape.setAttribute("color", new T.BufferAttribute(colors, 3));
    pieces.push(shape);
  }
  build(add);
  const trim = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.47, roughness: 0.225 });
  const part = new T.Mesh(T.mergeGeometries(pieces), trim);
  part.name = "Fittings";
  body.add(part);
  return part;
}

const oval = (w, h, d) => new T.SphereGeometry(1, 16, 8).scale(w, h, d);

function coupeTrim(add) {
  const black = 0x111b27, alloy = 0xb9c6d2;
  for (const side of [-1, 1]) {
    // the headlamp bucket follows both the slope and sweep of the bonnet.
    const tilt = (g) => g.rotateX(-0.9).rotateY(side * 0.59);
    const lamp = (geometry, color, offset) =>
      add(tilt(geometry), color, side * (0.539 + offset * 0.35), 0.798 + offset * 0.78, 1.925 + offset * 0.52);
    lamp(oval(0.151, 0.195, 0.066), black, -0.015);
    lamp(new T.TorusGeometry(0.124, 0.009, 6, 32).scale(1.07, 1.42, 1), alloy, 0.02);
    lamp(oval(0.124, 0.162, 0.026), 0x506478, 0.025);
    lamp(oval(0.093, 0.112, 0.02), 0xd6e1eb, 0.042);
    lamp(oval(0.056, 0.065, 0.016), 0x728ba5, 0.059);
    lamp(oval(0.029, 0.032, 0.012), 0xe5efff, 0.071);
    add(oval(0.069, 0.022, 0.02).rotateY(side * 0.62), 0xe79b3e, side * 0.552, 0.653, 2.064);

    add(oval(0.132, 0.035, 0.05).rotateZ(side * 0.24), black, side * 0.755, 1.023, 0.542);
    add(oval(0.125, 0.065, 0.093), 0x428ac0, side * 0.866, 1.065, 0.544);
    add(oval(0.104, 0.048, 0.022), 0x7892a3, side * 0.866, 1.066, 0.485);
    add(oval(0.025, 0.021, 0.098), alloy, side * 0.783, 0.854, -0.363);
    add(oval(0.086, 0.065, 0.838), 0x20466a, side * 0.715, 0.17, 0.048);

    const pipe = new T.CylinderGeometry(0.05, 0.05, 0.18, 20, 1, true).rotateX(Math.PI / 2);
    add(pipe, alloy, side * 0.399, 0.264, -1.946);
    add(oval(0.046, 0.046, 0.012), black, side * 0.399, 0.264, -2.027);
  }
  for (const side of [-1, 0, 1]) {
    const vent = oval(side ? 0.12 : 0.275, 0.053, 0.032).rotateY(side * 0.36).rotateX(0.66);
    add(vent, black, side * 0.455, 0.386, side ? 2.035 : 2.082);
  }
}

function utilityTrim(add) {
  // recessed vertical louvres, two buckets and marker lamps.
  for (let i = -3; i <= 3; i++) {
    add(oval(0.036, 0.206, 0.015), 0x131812, i * 0.112 - 0.026, 1.286, 1.936);
  }
  for (const side of [-1, 1]) {
    const x = side * 0.523 - 0.026;
    add(oval(0.135, 0.135, 0.052), 0x24291e, x, 1.394, 1.93);
    add(oval(0.108, 0.108, 0.033), 0xddd8c2, x, 1.394, 1.962);
    add(oval(0.052, 0.052, 0.025), 0xd48235, x, 1.145, 1.936);
  }
}

function classicTrim(add) {
  // the arched grille follows the swept nose.
  for (let i = -9; i <= 9; i++) {
    const x = 0.068 * i, height = 0.17 * Math.sqrt(1 - (x / 0.67) ** 2);
    const bar = new T.SphereGeometry(1, 8, 5).scale(0.012, height, 0.018);
    add(bar, 0xd5dce2, x + 0.02, 0.48 + height, 2.51 - 0.219 * (x / 0.74) ** 4);
  }
}
