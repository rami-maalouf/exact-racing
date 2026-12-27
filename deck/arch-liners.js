import * as T from "./three.js";

// four stationary hub faces were joined to the paint on the small lift.
// keep the shell and compact its buffers before the ghost copies them.
function stripCaps(body) {
  body.getObjectByName("Geom3D011")?.removeFromParent();
  const paint = body.getObjectByName("Paint");
  const { index, attributes } = paint.geometry;
  const p = attributes.position;
  const front = body.userData.axles[1];
  const cap = (i) => Math.abs(Math.abs(p.getX(i)) - 0.256) < 0.022
    && Math.hypot(p.getY(i) - 0.083, p.getZ(i) - front) < 0.055;
  const faces = [], vertices = new Map();
  for (let i = 0; i < index.count; i += 3) {
    const triangle = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (triangle.every(cap)) continue;
    for (const j of triangle) {
      if (!vertices.has(j)) vertices.set(j, vertices.size);
      faces.push(vertices.get(j));
    }
  }
  const shell = new T.BufferGeometry().setIndex(faces);
  for (const [name, attr] of Object.entries(attributes)) {
    const data = new Float32Array(vertices.size * attr.itemSize);
    for (const [src, dst] of vertices) {
      for (let k = 0; k < attr.itemSize; k++) data[dst * attr.itemSize + k] = attr.getComponent(src, k);
    }
    shell.setAttribute(name, new T.BufferAttribute(data, attr.itemSize));
  }
  paint.geometry = shell;
}

// crown height and longitudinal half span of the openings in each shell.
const arches = {
  sarge: [[1.29, 0.68], [1.29, 0.57]],
  "larry-rv": [[1, 0.73], [1.35, 0.67]],
};

export function fitLiners(body, id) {
  const lift = id === "guido";
  if (!arches[id] && !lift) return;
  if (lift) stripCaps(body);
  const { axles, track, widths, radii } = body.userData;
  const pieces = [];
  const shaft = (r, span) => new T.CylinderGeometry(r, r, span, 12).rotateZ(Math.PI / 2);
  for (const [i, z] of axles.entries()) {
    const inner = track[i] - widths[i] / 2;
    const y = radii[i];
    const r = y * 0.135;
    pieces.push(shaft(r, 2 * (inner + r)).translate(0, y, z));
    for (const side of [-1, 1]) {
      pieces.push(shaft(1.65 * r, r).translate(side * (inner - r / 2), y, z));
    }
    if (lift) {
      pieces.push(new T.BoxGeometry(0.29, 0.06, 0.2).translate(0, y + 0.025, z));
      continue;
    }
    // the raised bonnet is open right up to the grille. the other three
    // wells have an arched inner wall behind the steering envelope.
    const [top, span] = arches[id][i];
    const width = 2 * (inner - (i ? 0.16 : 0.055));
    const liner = id === "sarge" && i
      ? new T.BoxGeometry(width, top - y + r, span * 2).translate(0, (top - y - r) / 2, 0)
      : new T.CylinderGeometry(1, 1, width, 24, 1, false, 0, Math.PI)
        .rotateZ(Math.PI / 2).scale(1, top - y, span);
    pieces.push(liner.translate(0, y, z));
  }
  const part = new T.Mesh(T.mergeGeometries(pieces), new T.MeshStandardMaterial({
    color: 0x20242a, roughness: 0.79, metalness: 0.18,
  }));
  part.name = "WheelWells";
  body.add(part);
}
