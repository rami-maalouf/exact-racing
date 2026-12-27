import * as T from "./three.js";

const { smoothstep } = T.MathUtils;
const seal = 0x19222a, steel = 0x8f9ea9, ivory = 0xe5e2d7, olive = 0x586043;

// shape the actual panels, their glass and the trim with a single mapping.
// this keeps the decals, marker lights and window seals on the shell.
function contour(camper) {
  return function point(p, x, y, z) {
    let width, rise, sweep;
    if (camper) {
      const cab = smoothstep(z, 0.54, 0.9) * (1 - smoothstep(y, 2.38, 2.66));
      const side = Math.min(1, Math.abs(x + cab * 0.039) / (0.98 - 0.17 * cab));
      const nose = smoothstep(z, 2.42, 3.05);
      const rear = smoothstep(-z, 2.48, 3.05);
      const roof = smoothstep(y, 2.75, 3.18);
      width = 1 - 0.07 * roof - 0.08 * rear - 0.061 * nose
        - cab * (0.084 * smoothstep(y, 1.49, 2.51) - 0.086 * smoothstep(y, 0.6, 1.25));
      rise = (1 - side ** 4) * (0.09 * roof + 0.072 * cab * smoothstep(y, 1.3, 1.67));
      sweep = (0.099 * rear * smoothstep(y, 1.39, 2.58) - 0.105 * nose * smoothstep(y, 0.8, 1.17)
        - 0.125 * smoothstep(z, 1.87, 2.44) * (1 - cab)) * side ** 4;
    } else {
      const side = Math.min(1, Math.abs(x) / 0.736);
      const canopy = smoothstep(y, 1.36, 2.45);
      const bonnet = smoothstep(z, 0.46, 1.18) * smoothstep(y, 1.23, 1.62);
      width = 1 - 0.093 * canopy - 0.113 * bonnet - 0.06 * smoothstep(-z, 1.5, 2.11);
      rise = -0.18 * Math.max(y - 1.19, 0) + (1 - side ** 4)
        * (0.076 * smoothstep(y, 2.36, 2.51) + 0.068 * bonnet);
      sweep = side ** 4 * (0.06 * smoothstep(-z, 1.54, 2.06) - 0.077 * smoothstep(z, 1.49, 1.93))
        * smoothstep(y, 0.99, 1.31);
    }
    return p.set(x * width, y + rise, z + sweep);
  };
}

function moulding(w, h, d, r) {
  const box = new T.RoundedBoxGeometry(w, h, d, 1, r);
  return box.setIndex(Array.from({ length: box.attributes.position.count }, (_, i) => i));
}

// a rolled lip along the measured edge of each original wheel opening.
// the oval section projects outwards, leaving the tyre room to steer.
function flare(add, side, x, points, colour, width, edge) {
  const path = new T.CatmullRomCurve3(points.map(([z, y]) => new T.Vector3(0, y, z)));
  const strip = new T.TubeGeometry(path, 24, edge, 10);
  add(strip.scale(width / edge, 1, 1), colour, side * x, 0, 0);
}

export function fieldTrim(add) {
  const rear = [[-1.55, 0.798], [-1.41, 1.089], [-1.18, 1.247], [-0.91, 1.30],
    [-0.63, 1.212], [-0.42, 1.02], [-0.29, 0.71]];
  const front = [[0.60, 0.665], [0.747, 0.861], [1.106, 1.283], [1.28, 1.319],
    [1.805, 1.319], [1.90, 1.264]];
  add(moulding(1.695, 0.231, 0.208, 0.036), olive, 0, 0.873, 2.033);
  add(moulding(1.55, 0.149, 0.151, 0.026), olive, 0, 0.784, -1.764);
  add(moulding(1.531, 0.068, 0.194, 0.029).rotateX(-0.05), 0x504e37, 0, 2.455, 0.355);
  for (const side of [-1, 1]) {
    flare(add, side, 0.765, rear, olive, 0.125, 0.051);
    flare(add, side, 0.735, front, olive, 0.196, 0.057);
    add(moulding(0.267, 0.083, 0.883, 0.036), olive, side * 0.805, 0.67, 0.193);
    add(moulding(0.143, 0.018, 0.751, 0.008), seal, side * 0.848, 0.713, 0.193);
    // rolled collars, bumper bolts and tow shackles.
    const x = side * 0.523 - 0.026;
    add(new T.TorusGeometry(0.118, 0.015, 8, 24), steel, x, 1.394, 1.978);
    add(new T.TorusGeometry(0.078, 0.016, 6, 18), seal, 0.014 + side * 0.576, 1.087, -1.759);
    for (const bolt of [0.723, 0.535]) {
      add(new T.CylinderGeometry(0.026, 0.026, 0.04, 6).rotateX(Math.PI / 2), steel, bolt * side, 0.885, 2.141);
    }
    add(new T.TorusGeometry(0.069, 0.017, 8, 20).rotateX(0.39), 0x32352b, side * 0.356, 0.84, 2.156);
    // the cab side texture was a flat photo, including both windows.
    const pane = (w, h, z, y, slope) => {
      for (const glass of [0, 1]) {
        const box = moulding(0.034, h - 0.049 * glass, w - 0.049 * glass, 0.016);
        const p = box.attributes.position;
        for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + slope * p.getY(i));
        add(box, glass ? 0x364657 : seal, side * (0.744 + glass * 0.009), y, z);
      }
    };
    pane(0.742, 0.586, -0.11, 2.028, -0.278);
    pane(0.58, 0.419, -1.277, 2.148, -0.11);
    add(moulding(0.039, 0.055, 0.213, 0.017), olive, side * 0.754, 1.191, -0.479);
    add(moulding(0.072, 0.092, 0.064, 0.022), olive, side * 0.748, 1.48, 0.645);
    add(new T.CylinderGeometry(0.017, 0.017, 0.435, 10).rotateZ(-side * 0.699), olive, side * 0.883, 1.645, 0.645);
    add(new T.CylinderGeometry(0.101, 0.101, 0.043, 24).rotateX(Math.PI / 2), olive, side * 1.023, 1.876, 0.645);
    add(new T.CylinderGeometry(0.089, 0.089, 0.014, 24).rotateX(Math.PI / 2), steel, side * 1.023, 1.876, 0.621);
  }
  add(moulding(0.949, 0.402, 0.052, 0.022).rotateX(-0.31), seal, 0, 2.197, -1.941);
  add(moulding(0.895, 0.351, 0.043, 0.021).rotateX(-0.31), 0x374b56, 0, 2.197, -1.959);
  add(new T.TorusGeometry(0.242, 0.027, 8, 28).rotateX(-0.122), olive, -0.281, 1.614, -2.044);
  add(moulding(0.182, 0.076, 0.082, 0.024), olive, 0.373, 1.711, -1.825);
}

export function coachTrim(add) {
  const front = [[1.471, 0.555], [1.621, 0.981], [1.793, 1.215], [2.14, 1.342],
    [2.481, 1.218], [2.659, 0.979], [2.723, 0.693]];
  const rear = [[-1.915, 0.61], [-1.766, 0.901], [-1.348, 0.941], [-0.937, 0.902], [-0.69, 0.576]];
  for (const side of [-1, 1]) {
    flare(add, side, 0.804 - side * 0.039, front, ivory, 0.104, 0.05);
    flare(add, side, 0.973, rear, steel, 0.061, 0.04);
    const x = side * 0.823 - 0.039;
    add(moulding(0.239, 0.075, 0.939, 0.032), steel, x, 0.548, 1.029);
    add(moulding(0.056, 0.346, 0.853, 0.027), steel, side * 0.983, 0.963, -0.037);
    add(moulding(0.05, 0.299, 0.803, 0.023), ivory, side * 0.996, 0.963, -0.037);
    add(moulding(0.043, 0.056, 0.154, 0.018), seal, side * 1.012, 1.049, -0.037);
    add(moulding(0.094, 0.369, 0.144, 0.036), steel, side * 1.022 - 0.039, 1.857, 1.478);
    add(moulding(0.079, 0.326, 0.042, 0.018), seal, side * 1.022 - 0.039, 1.857, 1.402);
    add(moulding(0.232, 0.042, 0.058, 0.017), steel, side * 0.914 - 0.039, 1.744, 1.476);
    add(moulding(0.055, 0.072, 2.835, 0.027), steel, side * 0.978, 2.964, -0.92);
    // the sloping edge of the aft pane is not parallel to the door.
    const corners = [[-1.897, 1.954], [-1.652, 2.701], [-0.536, 2.701], [-0.536, 1.954]];
    for (let i = 0; i < corners.length; i++) {
      const [z, y] = corners[i], [z2, y2] = corners[(i + 1) % corners.length];
      const bar = new T.CylinderGeometry(0.021, 0.021, Math.hypot(z2 - z, y2 - y) + 0.015, 8);
      add(bar.rotateX(Math.atan2(z2 - z, y2 - y)), seal, side * 0.984, (y + y2) / 2, (z + z2) / 2);
    }
  }
  // roof climate unit with slatted side intake, rear access ladder.
  add(moulding(1.17, 0.221, 1.11, 0.091), ivory, 0, 3.277, -0.809);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      add(new T.BoxGeometry(0.024, 0.091, 0.041), seal, side * 0.577, 3.288, -1.16 + 0.08 * i);
    }
    const rail = -0.379 + side * 0.235;
    add(new T.CylinderGeometry(0.022, 0.022, 1.988, 12), steel, rail, 2.092, -3.16);
    for (const y of [1.25, 2.835]) {
      add(new T.CylinderGeometry(0.023, 0.023, 0.18, 12).rotateX(Math.PI / 2), steel, rail, y, -3.095);
    }
  }
  for (let i = 0; i < 8; i++) {
    add(new T.CylinderGeometry(0.019, 0.019, 0.47, 12).rotateZ(Math.PI / 2), steel, -0.379, 1.26 + 0.25 * i, -3.16);
  }
}

export function fitUtility(body, id, refine, bendPanel) {
  const camper = id === "larry-rv";
  if (!camper && id !== "sarge") return;
  if (camper) {
    // the original badge and the flag occupy the same plane.
    body.getObjectByName("Mesh_29").position.z += 0.004;
    body.userData.finish = 0xfaf6ec;
  } else {
    body.userData.finish = 0x839078;
    body.getObjectByName("Geom3D024").material.color.setHex(0x323b34);
  }
  const bend = contour(camper);
  for (const mesh of body.children) {
    if (mesh.name === "WheelWells") continue;
    if (mesh.name !== "Fittings" && mesh.name && mesh.name !== "Brakelight") {
      const shell = mesh.name === "Paint" || mesh.material.map;
      mesh.geometry = refine(mesh.geometry, shell ? (camper ? 0.376 : 0.267) : 0.52);
    }
    bendPanel(mesh.geometry, bend, mesh.position.x);
    mesh.geometry.computeBoundingBox();
    mesh.geometry.computeBoundingSphere();
  }
}
