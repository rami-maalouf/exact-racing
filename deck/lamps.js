import * as T from "./three.js";
import { brush } from "./brush.js";

// the loose parts that stand in a headlamp get a one in the first number of inside. a part that leaves the box of the
// lamp, as the line of the bonnet does, is no part of it.
export function glaze(geometry, [middle, size]) {
  const { attributes: { position }, index } = geometry;
  const at = position.array, inside = new Float32Array(2 * position.count), up = new Map(), places = new Map(), leaves = new Set();
  const root = (i) => {
    while (up.get(i) !== i) i = up.get(i);
    return i;
  };
  for (let i = 0; i < position.count; i++) {
    const x = Math.abs(at[3 * i]) - middle[0], y = at[3 * i + 1] - middle[1], z = at[3 * i + 2] - middle[2];
    if (Math.abs(x) > 1.1 * size[0] || Math.abs(y) > 1.1 * size[1] || Math.abs(z) > 1.1 * size[2]) continue;
    const key = [at[3 * i], y, z].map((v) => Math.round(v * 1e4)).join();
    if (!places.has(key)) places.set(key, i);
    up.set(i, places.get(key));
  }
  for (let t = 0; t < index.count; t += 3) {
    const corners = [index.array[t], index.array[t + 1], index.array[t + 2]], here = corners.filter((i) => up.has(i)).map(root);
    for (const i of here) up.set(root(i), root(here[0]));
    if (here.length % 3) leaves.add(here[0]);
  }
  const gone = new Set([...leaves].map(root));
  for (const i of up.keys()) inside[2 * i] = gone.has(root(i)) ? 0 : 1;
  geometry.setAttribute("inside", new T.BufferAttribute(inside, 2));
}

const templates = new WeakMap();

export function leds(material) {
  const lights = material.clone();
  lights.color.setHex(0x720602);
  lights.emissive.setRGB(1, 0.017, 0.005);
  return lights;
}

// the lens is a copy of the skin's own faces. its texels set how hot each
// spot burns, so the ribs and bulbs painted into the glass are what glows.
// `red` is how bright that glass is painted: near-black lenses still light
// up. anything black in the outline is housing and stays unlit.
export function lens({ map, color }, red) {
  const glass = new T.MeshBasicMaterial({
    map,
    color: color.clone().multiplyScalar(1 / red),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    toneMapped: false,
  });
  glass.customProgramCacheKey = () => "brake-lens";
  glass.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <color_fragment>",
      `#include <color_fragment>
      float glow = min(diffuseColor.r, 1.3);
      float core = glow * glow * glow;
      diffuseColor = vec4(.2 + .8*glow, .006 + .05*core, .003 + .018*core,
        diffuseColor.a * smoothstep(.03, .3, glow));`,
    );
  };
  return glass;
}

// project the actual led triangles into a small, soft additive mask.
// the source image stays just outside the canvas. only its shadow lands on it.
function spill(source, painted) {
  const lamps = source.getObjectByName("Brakelight").geometry;
  const { min, max } = lamps.boundingBox;
  const scale = 192,
    pad = 0.12;
  const w = max.x - min.x + pad * 2,
    h = max.y - min.y + pad * 2;
  const mask = document.createElement("canvas");
  mask.width = Math.ceil(w * scale);
  mask.height = Math.ceil(h * scale);
  const pen = brush(mask);
  const p = lamps.attributes.position;
  for (let i = 0; i < lamps.index.count; i += 3) {
    pen.beginPath();
    for (let j = i; j < i + 3; j++) {
      const v = lamps.index.getX(j);
      pen.lineTo((max.x + pad - p.getX(v)) * scale, (max.y + pad - p.getY(v)) * scale);
    }
    pen.fill();
  }
  const canvas = mask.cloneNode();
  const ctx = brush(canvas);
  ctx.shadowOffsetX = canvas.width;
  ctx.shadowColor = "#ff1303";
  for (const [radius, alpha] of [
    [8, 0.72],
    [23, 0.61],
  ]) {
    ctx.shadowBlur = radius;
    ctx.globalAlpha = alpha;
    ctx.drawImage(mask, -canvas.width, 0);
  }
  // a painted lens lights itself. fade the halo out over it so its detail
  // shows, softly enough that the gap between the two never reads.
  if (painted) {
    ctx.shadowColor = "#000";
    ctx.shadowBlur = 7;
    ctx.globalAlpha = 0.9;
    ctx.globalCompositeOperation = "destination-out";
    ctx.drawImage(mask, -canvas.width, 0);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;

  // wrap each column around the actual housing, including the gt quarters.
  // a character's lamps need not sit evenly about the centreline.
  const geometry = new T.PlaneGeometry(w, h, 32, painted ? 8 : 1).rotateY(Math.PI).translate((min.x + max.x) / 2, 0, 0);
  const q = geometry.attributes.position;
  for (let i = 0; i < q.count; i++) {
    const x = q.getX(i),
      y = q.getY(i) + (min.y + max.y) / 2;
    let nearest = Infinity,
      z = min.z;
    for (let j = 0; j < p.count; j++) {
      // a painted tail can lean well away from upright, so follow its height.
      const d = painted ? Math.hypot(p.getX(j) - x, p.getY(j) - y) : Math.abs(p.getX(j) - x);
      if (d < nearest) {
        z = p.getZ(j);
        nearest = d;
      }
    }
    q.setXYZ(i, x, y, z - (painted ? 0.015 : 0.033));
  }
  return { geometry, map, centre: min.z };
}

export function brakeLights(source, rig) {
  if (!rig.lights) return () => {};
  const painted = Boolean(rig.body.userData.lens);
  if (!templates.has(source)) templates.set(source, spill(source, painted));
  const { geometry, map, centre } = templates.get(source);
  const material = new T.MeshBasicMaterial({
    map,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const glow = new T.Mesh(geometry, material);
  const eye = new T.Vector3();
  glow.visible = false;
  glow.name = "Brake glow";
  glow.onBeforeRender = (renderer, scene, camera) => {
    glow.worldToLocal(eye.setFromMatrixPosition(camera.matrixWorld));
    eye.z -= centre;
    material.opacity = T.MathUtils.smoothstep(-eye.normalize().z, 0.12, 0.65) * (painted ? 0.6 : 1);
  };
  rig.body.add(glow);
  const lamp = rig.body.getObjectByName("Brakelight");
  if (painted) {
    lamp.visible = false;
    return (pressure) => {
      const active = pressure > 0.05 && !rig.far.visible;
      lamp.visible = active;
      glow.visible = active;
    };
  }
  rig.lights.emissive.setRGB(1, 0.017, 0.005);
  const formula = rig.body.userData.slicks;
  const dim = formula ? 0.31 : 0.4;
  const bright = formula ? 2.55 : 3;
  return (pressure) => {
    const active = pressure > 0.05;
    glow.visible = active && !rig.far.visible;
    rig.lights.emissiveIntensity = active ? bright : dim;
  };
}
