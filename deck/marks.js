// lines that the tyres draw on the ground. one bounded ring of contact patches holds them
// for the whole field. each piece begins on the exact edge where the last one ended, also
// when the car turns round.
import * as T from "./three.js";

const capacity = 2048;

export function ring(scene) {
  const geometry = new T.BufferGeometry();
  const positions = new T.BufferAttribute(new Float32Array(capacity * 12), 3).setUsage(T.DynamicDrawUsage);
  const tint = new T.BufferAttribute(new Float32Array(capacity * 16), 4).setUsage(T.DynamicDrawUsage);
  const indices = [], uv = [];
  for (let i = 0; i < capacity; i++) {
    const k = i * 4;
    indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    uv.push(0, 0, 1, 0, 0, 1, 1, 1);
  }
  geometry.setIndex(indices);
  geometry.setAttribute("position", positions);
  geometry.setAttribute("color", tint);
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  const image = document.createElement("canvas");
  image.width = 128;
  image.height = 32;
  const c = image.getContext("2d");
  for (let x = 0; x < 128; x++) {
    const edge = Math.min(1, x / 14, (127 - x) / 14);
    c.fillStyle = "rgba(255,255,255," + edge * (0.87 + 0.11 * Math.sin(x * 3.7)) + ")";
    c.fillRect(x, 0, 1, 32);
  }
  const material = new T.MeshBasicMaterial({
    map: new T.CanvasTexture(image), vertexColors: true, side: T.DoubleSide, transparent: true, depthWrite: false,
  });
  material.forceSinglePass = true;
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -2;
  mesh.visible = false;
  scene.add(mesh);
  const black = new T.Color().setRGB(0.0028, 0.003, 0.0037);
  let cursor = 0, count = 0;

  function add(w, x, y, z, dx, dy, dz, alpha, soil) {
    const k = cursor * 4;
    positions.setXYZ(k, w.x - w.dx, w.y - w.dy, w.z - w.dz);
    positions.setXYZ(k + 1, w.x + w.dx, w.y + w.dy, w.z + w.dz);
    positions.setXYZ(k + 2, x - dx, y - dy, z - dz);
    positions.setXYZ(k + 3, x + dx, y + dy, z + dz);
    // a rut shows the wet ground under the pale stones.
    const { r, g, b } = soil ?? black, deep = soil ? 0.3 : 1;
    for (let i = 0; i < 4; i++) tint.setXYZW(k + i, r * deep, g * deep, b * deep, i < 2 ? w.alpha : alpha);
    for (const attribute of [positions, tint]) {
      attribute.addUpdateRange(k * attribute.itemSize, 4 * attribute.itemSize);
      attribute.needsUpdate = true;
    }
    cursor = (cursor + 1) % capacity;
    count = Math.min(count + 1, capacity);
    geometry.setDrawRange(0, count * 6);
    mesh.visible = true;
  }

  return {
    // on the grid it is drawn once without a line, so that no race has to wait for its shader.
    load() {
      geometry.setDrawRange(0, count * 6);
      mesh.visible = true;
    },
    clear() {
      cursor = count = 0;
      mesh.visible = false;
    },
    // the wheel w is now at x, y, z, and half its width reaches to dx, dy, dz. reach: the
    // longest way that it can have gone since the last frame.
    draw(w, x, y, z, dx, dy, dz, alpha, soil, reach) {
      if (w.alpha || alpha) {
        const way = w.x == null ? 0 : Math.hypot(x - w.x, z - w.z);
        if (way > 0.035 && way < Math.max(1, reach)) add(w, x, y, z, dx, dy, dz, alpha, soil);
      }
      w.x = x;
      w.y = y;
      w.z = z;
      w.dx = dx;
      w.dy = dy;
      w.dz = dz;
      w.alpha = alpha;
    },
  };
}
