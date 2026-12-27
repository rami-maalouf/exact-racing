import * as T from "./three.js";

// both shells share one material between the windscreen and the side glass.
// keep the original triangles and their uv coordinates on the windscreen.
// the side panes can share the same vertex buffers with their own finish.
export function coachGlass(body, van) {
  const panel = body.getObjectByName(van ? "Geom3D010" : "Geom3D006");
  const original = panel.geometry;
  const { position, normal } = original.attributes;
  const panes = [], keep = [];
  const indices = original.index.array;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i];
    // the van sits at a slight angle. the front door pillars end at
    // different distances from its origin. the rear glass is behind both.
    const pane = van
      ? position.getY(a) > 1.25 && position.getZ(a) < (position.getX(a) < 0 ? 1.82 : 1.87)
      : Math.abs(normal.getX(a)) > 0.8;
    (pane ? panes : keep).push(a, indices[i + 1], indices[i + 2]);
  }
  original.setIndex(keep);
  const glass = new T.BufferGeometry().setIndex(panes);
  glass.setAttribute("position", position);
  glass.setAttribute("normal", normal);
  const part = new T.Mesh(glass, new T.MeshStandardMaterial({
    color: van ? 0x284354 : 0x233049, metalness: 0.29, roughness: 0.17, side: T.DoubleSide,
  }));
  part.name = "SideGlass";
  body.add(part);
}

// centre, outward angle and half axes in the existing headlamp openings.
// the two lower lamps on the van are below the smaller amber markers.
const classic = [
  [-0.662, 0.83, 2.377, -0.70, 0.089, 0.06],
  [0.67, 0.829, 2.37, 0.72, 0.1, 0.066],
];
const vanLights = [
  [-0.735, 0.839, 2.124, -0.246, 0.123, 0.123],
  [0.498, 0.791, 2.165, 0.26, 0.123, 0.123],
  [-0.794, 1.132, 2.062, -0.24, 0.049, 0.049, true],
  [0.583, 1.079, 2.108, 0.24, 0.049, 0.049, true],
];

export function coachLamps(fit, van) {
  for (const [x, y, z, yaw, w, h, marker] of van ? vanLights : classic) {
    function add(shape, offset, hex) {
      fit(shape.translate(0, 0, offset * h).rotateY(yaw), hex, x, y, z);
    }
    // dark rubber seal, rolled chrome ring and a convex lens.
    const ring = (r, thickness) => new T.TorusGeometry(r, thickness, 6, 24).scale(w, h, h);
    add(ring(1.02, 0.115), 0.04, 0x22252c);
    add(ring(0.938, 0.088), 0.159, 0xc4cbd0);
    const lens = new T.SphereGeometry(1, 20, 10).scale(w * 0.94, h * 0.94, h * 0.26);
    add(lens, 0.145, marker ? 0xf39a39 : 0xd2dde3);
  }
}
