import * as T from "./three.js";

// work in millimetres, with -z towards the nose. bake the small fittings
// into the two finishes on each moving part before they reach the renderer.
export const charcoal = 0x14171d,
  black = 0x090b10,
  steel = 0x868e96,
  ivory = 0xe2e1dd;
const vector = (p) => new T.Vector3(...p);
// a small lamp gives back more light than falls on it, so it needs no material of its own.
export const lamp = (colour, power = 6) => new T.Color(colour).multiplyScalar(power);

function fibre() {
  const data = new Uint8Array(64 * 64 * 4);
  for (let y = 0, i = 0; y < 64; y++)
    for (let x = 0; x < 64; x++, i += 4) {
      const row = ((x >> 3) + (y >> 3)) & 3;
      const u = row < 2 ? y : x;
      const lit = (row < 2 ? 192 : 156) + Math.sin((u * Math.PI) / 8) * 38 - 19 * (u % 2);
      data[i] = data[i + 1] = data[i + 2] = lit;
      data[i + 3] = 255;
    }
  const map = new T.DataTexture(data, 64, 64);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.anisotropy = 4;
  map.generateMipmaps = map.needsUpdate = true;
  return map;
}

export function finishes() {
  const matte = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.08, roughness: 0.73 });
  const satin = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.53, roughness: 0.36 });
  const carbon = new T.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.33,
    roughness: 0.47,
    map: fibre(),
  });
  return { matte, satin, carbon };
}

export function fittings(parent, finishes) {
  const batches = new Map();
  function part(g, p, c, angles = [0, 0, 0], finish = "matte") {
    if (g.index) g = g.toNonIndexed();
    g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...angles, "YXZ")));
    g.translate(...p);
    const { position, normal, uv } = g.attributes;
    const shade = new T.Color(typeof c === "function" ? 0 : c);
    const colours = new T.BufferAttribute(new Float32Array(position.count * 3), 3);
    for (let i = 0; i < position.count; i++) {
      // worn things have another colour at each place.
      if (typeof c === "function") shade.set(c(position.getX(i), position.getY(i), position.getZ(i)));
      colours.setXYZ(i, shade.r, shade.g, shade.b);
      if (finish === "carbon") {
        const a = Math.abs(normal.getX(i)),
          b = Math.abs(normal.getY(i)),
          d = Math.abs(normal.getZ(i));
        const u = a > b && a > d ? position.getZ(i) : position.getX(i);
        const v = b > a && b > d ? position.getZ(i) : position.getY(i);
        uv.setXY(i, u / 32, v / 32);
      }
    }
    g.setAttribute("color", colours);
    if (!batches.has(finish)) batches.set(finish, []);
    batches.get(finish).push(g);
  }
  function box(p, dims, colour, radius = 0, rotate, finish) {
    const g = radius ? new T.RoundedBoxGeometry(...dims, 1, radius) : new T.BoxGeometry(...dims);
    part(g, p, colour, rotate, finish);
  }
  function tube(points, radius, colour, finish, steps = 12, closed = false) {
    const path = new T.CatmullRomCurve3(points.map(vector), closed);
    part(new T.TubeGeometry(path, steps, radius, 10, closed), [0, 0, 0], colour, undefined, finish);
  }
  function knob(p, r, depth, c, finish = "satin", sides = 16) {
    const g = new T.CylinderGeometry(r, r, depth, sides);
    part(g, p, c, [Math.PI / 2, 0, 0], finish);
  }
  // two rows of thread beside a seam. each stitch leans a little, as from a machine.
  function seam(points, apart, colour) {
    const path = new T.CatmullRomCurve3(points.map(vector)), count = Math.round(path.getLength() / 8.5);
    const up = vector(apart), turn = new T.Matrix4();
    for (let i = 0; i < count; i++) {
      const along = path.getTangentAt((i + 0.5) / count), at = path.getPointAt((i + 0.5) / count);
      const away = up.clone().cross(along).normalize();
      for (const row of [-1, 1]) {
        const lean = along.clone().applyAxisAngle(away, 0.16 * row);
        const g = new T.BoxGeometry(5.8, 1.5, 1.5).applyMatrix4(turn.makeBasis(lean, away.clone().cross(lean), away));
        part(g, at.clone().addScaledVector(up, row).toArray(), colour);
      }
    }
  }
  function build() {
    for (const [name, pieces] of batches) {
      const mesh = new T.Mesh(T.mergeGeometries(pieces), finishes[name]);
      parent.add(mesh);
    }
    batches.clear();
  }
  return { box, tube, knob, part, seam, build };
}

export function display(parent, p, width, height, texture, tilt = 0) {
  // the picture keeps less of the past here, or two numbers would stand on top of each other.
  const material = new T.MeshBasicMaterial({ map: texture, toneMapped: false, opacity: 0.4, blending: T.NoBlending });
  const screen = new T.Mesh(new T.PlaneGeometry(width, height), material);
  screen.position.set(...p);
  screen.rotation.x = tilt;
  parent.add(screen);
  return screen;
}
