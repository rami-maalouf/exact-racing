import * as T from "../three.js";
import { light } from "../light.js";

// the coast beyond the circuit is a picture that was drawn once, in strips, on
// a light mesh with the same shape. a pixel costs one read, and the hills still
// move against each other while the car drives by. tools/coast/far.py makes both.
const picture = (name) => {
  const map = new T.TextureLoader().load(new URL(name, import.meta.url).href, undefined, undefined, () => {
    map.image = new ImageData(1, 1);
    map.needsUpdate = true;
  });
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
};

// a strip is a net of bearings and distances around the place it was drawn from.
// each knot holds how steeply that place looks up to the land, so the same two
// numbers place the corner in the world and in the picture.
const FOOT = -0.003; // just below the horizon.
function net(strips) {
  const place = [],
    coord = [],
    cells = [];
  for (const { eye, bearing, first, grow, across, y, rows, low, high, level } of strips) {
    const start = place.length / 3;
    const knot = (i, way, rise) => {
      const u = i / (across - 1),
        angle = T.MathUtils.degToRad(bearing[0] + (bearing[1] - bearing[0]) * u);
      coord.push(u, 1 - y - (rows * (high - rise)) / (high - low));
      return place.push(eye[0] + Math.sin(angle) * way, 1.9 + rise * way, eye[1] - Math.cos(angle) * way) / 3 - 1;
    };
    level.forEach((step, k) => knot(k % across, first * grow ** Math.floor(k / across), step / 800 - 0.02));
    for (let k = 0; k < level.length; k++) {
      const i = k % across,
        way = first * grow ** Math.floor(k / across);
      if (!i || !level[k] || !level[k - 1]) continue;
      const [a, b] = [start + k, start + k - 1];
      // where a nearer hill hides the foot of a ridge, the ridge goes on down to the water, so no light shows between them.
      const open = k < across || !level[k - across] || !level[k - across - 1];
      const [c, d] = open ? [knot(i - 1, way, FOOT), knot(i, way, FOOT)] : [b - across, a - across];
      cells.push([way, a, b, c, a, c, d]);
    }
  }
  // the far ridges are drawn first, so the soft edge of a near one lies over them.
  cells.sort((a, b) => b[0] - a[0]);
  const shape = new T.BufferGeometry();
  shape.setAttribute("position", new T.Float32BufferAttribute(place, 3));
  shape.setAttribute("uv", new T.Float32BufferAttribute(coord, 2));
  shape.setIndex(cells.flatMap(([, ...corners]) => corners));
  return shape;
}

// the same land as a small ring, for water that mirrors it.
export function farMirror() {
  const ring = picture("mirror.webp");
  ring.wrapS = T.RepeatWrapping;
  return { farRing: { value: ring } };
}

T.ShaderChunk.far = `
  uniform sampler2D farRing;
  vec4 farLight(vec3 ray, float blur) {
    vec2 at = vec2(atan(ray.x, -ray.z) / 6.283185, ray.y / length(ray.xz) * 4.);
    return textureLod(farRing, at, blur);
  }`;

export function farCoast(scene, strips) {
  const mesh = new T.Mesh(
    net(strips),
    new T.ShaderMaterial({
      uniforms: { ...light, map: { value: picture("far.webp") } },
      transparent: true,
      // the empty part of a near strip must not hide the land behind it.
      depthWrite: false,
      vertexShader: `
      #include <light>
      varying vec2 at;
      varying vec3 through, added;
      void main() {
        at = uv;
        Air a = airTo(position);
        through = a.through;
        added = a.added;
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
      }`,
      fragmentShader: `
      varying vec2 at;
      varying vec3 through, added;
      uniform sampler2D map;
      void main() {
        vec4 land = texture2D(map, at);
        gl_FragColor = vec4(land.rgb * through + added, land.a);
        #include <colorspace_fragment>
      }`,
    }),
  );
  // it stands behind everything that is not a picture, and before every other glass.
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  scene.add(mesh);
}
