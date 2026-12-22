import * as T from "./three.js";

const templates = new WeakMap();

// project the actual led triangles into a small, soft additive mask.
// the source image stays just outside the canvas. only its shadow lands on it.
function spill(source) {
  const lamps = source.getObjectByName("Brakelight").geometry;
  const { min, max } = lamps.boundingBox;
  const scale = 192,
    pad = 0.12;
  const w = max.x - min.x + pad * 2,
    h = max.y - min.y + pad * 2;
  const mask = document.createElement("canvas");
  mask.width = Math.ceil(w * scale);
  mask.height = Math.ceil(h * scale);
  const pen = mask.getContext("2d");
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
  const ctx = canvas.getContext("2d");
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
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;

  // wrap each column around the actual housing, including the gt quarters.
  const geometry = new T.PlaneGeometry(w, h, 32).rotateY(Math.PI);
  const q = geometry.attributes.position;
  for (let i = 0; i < q.count; i++) {
    const x = q.getX(i);
    let nearest = Infinity,
      z = min.z;
    for (let j = 0; j < p.count; j++) {
      const d = Math.abs(p.getX(j) - x);
      if (d < nearest) {
        z = p.getZ(j);
        nearest = d;
      }
    }
    q.setXYZ(i, x, q.getY(i) + (min.y + max.y) / 2, z - 0.033);
  }
  return { geometry, map, centre: min.z };
}

export function brakeLights(source, rig) {
  if (!templates.has(source)) templates.set(source, spill(source));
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
    material.opacity = T.MathUtils.smoothstep(-eye.normalize().z, 0.12, 0.65);
  };
  rig.body.add(glow);
  rig.lights.emissive.setRGB(1, 0.017, 0.005);
  const formula = rig.body.userData.slicks;
  const dim = formula ? 0.31 : 0.4;
  const bright = formula ? 2.55 : 3;
  return (pressure) => {
    const active = pressure > 0.05;
    glow.visible = active && !rig.tyres.visible;
    rig.lights.emissiveIntensity = active ? bright : dim;
  };
}
