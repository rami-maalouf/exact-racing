import * as T from "./three.js";

// the three lenses sample different angles of the same view. the off-axis
// mirrors include the centre lane so a close car never vanishes at the seam.
function lens(parent, map, x, y, z, w, h, side) {
  const a = w / 2,
    b = h / 2,
    r = h * 0.18;
  const outline = new T.Shape();
  outline.moveTo(-a + r, -b);
  outline.lineTo(a - r, -b);
  outline.quadraticCurveTo(a, -b, a, -b + r);
  outline.lineTo(a, b - r);
  outline.quadraticCurveTo(a, b, a - r, b);
  outline.lineTo(-a + r, b);
  outline.quadraticCurveTo(-a, b, -a, b - r);
  outline.lineTo(-a, -b + r);
  outline.quadraticCurveTo(-a, -b, -a + r, -b);
  const shape = new T.ShapeGeometry(outline, 4);
  const { position, uv } = shape.attributes;
  const crop = side ? 0.53 : 0.63;
  for (let i = 0; i < position.count; i++) {
    uv.setXY(
      i,
      0.5 - (side * (1 - crop)) / 2 - (crop * position.getX(i)) / w,
      0.5 + (crop * 4 * position.getY(i)) / w,
    );
  }
  const mirror = new T.Mesh(shape, new T.MeshBasicMaterial({ map, color: 0xd7e6f0, toneMapped: false }));
  mirror.position.set(x, y, z);
  parent.add(mirror);
  mirror.updateMatrixWorld();
  return mirror;
}

export function glass(parent, dash, map, formula) {
  const mirrors = [];
  for (const i of [-1, 1]) {
    if (formula) {
      mirrors.push(lens(parent, map, i * 702, 773, -482, 181, 46, i));
    } else {
      mirrors.push(lens(parent, map, i * 994, 882, -564, 193, 79, i));
    }
  }
  if (!formula) {
    dash.box([-54, 1150, -456], [239, 72, 28], 0x151519, 9);
    dash.tube(
      [
        [-54, 1179, -462],
        [-54, 1197, -440],
        [-54, 1201, -291],
      ],
      12,
      0x17181b,
    );
    mirrors.push(lens(parent, map, -54, 1150, -441, 220, 55, 0));
  }
  return mirrors;
}

export function rearView(renderer) {
  const deep = !renderer || renderer.extensions.has("EXT_color_buffer_float") || renderer.extensions.has("EXT_color_buffer_half_float");
  const target = new T.WebGLRenderTarget(512, 128, { type: deep ? T.HalfFloatType : T.UnsignedByteType });
  const camera = new T.PerspectiveCamera(30, 4, 0.15, 245);
  let last = -Infinity,
    lastCar,
    lastScene;
  const frustum = new T.Frustum();
  const matrix = new T.Matrix4();
  const render = (renderer, scene, car, now, interval, view, mirrors) => {
    if (scene === lastScene && lastCar === car && now >= last && now - last < interval) return;
    // neither side mirror fits in a narrow portrait view until the driver turns.
    view.updateMatrixWorld();
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse));
    if (!mirrors.some((mirror) => frustum.intersectsObject(mirror))) return;
    last = now;
    lastScene = scene;
    lastCar = car;
    const root = car.root;
    camera.position.set(0, 1.076, -1.64);
    root.localToWorld(camera.position);
    root.getWorldQuaternion(camera.quaternion);
    camera.rotateX(-0.069);
    const shown = root.visible;
    root.visible = false;
    const original = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    } finally {
      renderer.setRenderTarget(original);
      root.visible = shown;
    }
  };
  return { target, render };
}
