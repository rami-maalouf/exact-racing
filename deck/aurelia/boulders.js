import * as T from "../three.js";

// a block of limestone: a ball, cut flat by some planes. every block of the shore is this one, turned and pressed.
function block() {
  let seed = 7;
  const dice = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const cuts = Array.from({ length: 13 }, () => {
    const y = dice() * 2 - 1,
      a = dice() * 2 * Math.PI,
      r = Math.sqrt(1 - y * y);
    return [new T.Vector3(r * Math.cos(a), y, r * Math.sin(a)), 0.66 + dice() * 0.24];
  });
  const shape = new T.IcosahedronGeometry(1, 1),
    place = shape.attributes.position,
    p = new T.Vector3();
  for (let i = 0; i < place.count; i++) {
    p.fromBufferAttribute(place, i).normalize();
    p.multiplyScalar(Math.min(1, ...cuts.map(([way, far]) => (p.dot(way) > 0.05 ? far / p.dot(way) : 1))));
    place.setXYZ(i, p.x, p.y, p.z);
  }
  // soft normals over sharp edges: each corner looks a little outward, so a small block does not sparkle.
  shape.computeVertexNormals();
  const n = shape.attributes.normal,
    q = new T.Vector3();
  for (let i = 0; i < n.count; i++) {
    q.fromBufferAttribute(n, i).addScaledVector(p.fromBufferAttribute(place, i), 0.35).normalize();
    n.setXYZ(i, q.x, q.y, q.z);
  }
  return shape;
}

// `rows` holds x, y, z and size of each block, in decimetres.
export function boulders(scene, rows, uniforms) {
  const { position, normal } = block().attributes;
  const material = new T.ShaderMaterial({
      uniforms,
      vertexShader: `
      #include <light>
      attribute vec4 spot;
      varying vec3 world, facing, through, added;
      varying float open;
      vec3 spin(vec3 p, vec4 q) { return p + 2. * cross(q.xyz, cross(q.xyz, p) + q.w * p); }
      void main() {
        // each place turns and presses its block in its own way.
        vec4 own = fract(sin(vec4(spot.x, spot.z, spot.x + spot.z, spot.x - spot.z) * vec4(1.27, 3.11, 2.69, 1.83)) * 437.585);
        vec4 q = normalize(own - .5);
        vec3 press = vec3(1., .62 + .22 * own.x, .78 + .3 * own.y);
        vec3 p = spin(position, q) * press;
        facing = normalize(spin(normal, q) / press);
        world = spot.xyz + p * spot.w;
        open = clamp(.62 + p.y * .75, .25, 1.);
        Air a = airTo(world);
        through = a.through;
        added = a.added;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
      }`,
      fragmentShader: `
      precision highp sampler2DArray;
      #include <light>
      #include <earth>
      varying vec3 world, facing, through, added;
      varying float open;
      void main() {
        vec3 n = normalize(facing), r = rock(world, n);
        vec3 lit = stoneLight(rockColour(r, world), r, world, n, open, sunReach(world));
        gl_FragColor = vec4(lit * through + added, 1.);
        #include <colorspace_fragment>
      }`,
    });
  // a stretch of the shore that the eye does not see is not drawn.
  const parts = new Map();
  for (let i = 0; i < rows.length; i += 4) {
    const row = rows.slice(i, i + 4).map((v) => v / 10),
      key = `${Math.floor(row[0] / 130)} ${Math.floor(row[2] / 130)}`;
    if (!parts.has(key)) parts.set(key, []);
    parts.get(key).push(row);
  }
  for (const part of parts.values()) {
    const shape = new T.InstancedBufferGeometry();
    shape.setAttribute("position", position);
    shape.setAttribute("normal", normal);
    shape.setAttribute("spot", new T.InstancedBufferAttribute(new Float32Array(part.flat()), 4));
    shape.instanceCount = part.length;
    const box = new T.Box3().setFromPoints(part.map(([x, y, z]) => new T.Vector3(x, y, z)));
    shape.boundingSphere = box.getBoundingSphere(new T.Sphere());
    shape.boundingSphere.radius += 3;
    scene.add(new T.Mesh(shape, material));
  }
}
