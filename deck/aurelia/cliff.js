import * as T from "../three.js";

// the golden rock where the road cuts the foot of the hill. tools/coast/cliff.py cast its shape from three scans of real
// sea cliffs. its picture already holds the light of the evening, and how much of that light is the sun, so a pixel needs
// two reads: the picture, and the grain of a stone close to the eye.
function form({ foot, lean, low, high, long, u, y, deep, face }) {
  const place = new Float32Array(u.length * 3),
    coord = new Float32Array(u.length * 2);
  // the way forward at each metre of the foot, and from there the way into the hill.
  const knot = (k, axis) => foot[Math.min(Math.max(k, 0), long) * 2 + axis] / 10;
  const ways = Array.from({ length: long + 1 }, (_, k) => {
    const x = knot(k + 1, 0) - knot(k - 1, 0),
      z = knot(k + 1, 1) - knot(k - 1, 1),
      size = Math.hypot(x, z);
    return [(Math.cos(lean) * z + Math.sin(lean) * x) / size, (Math.sin(lean) * z - Math.cos(lean) * x) / size];
  });
  let a = 0.5, b = 0.5, d = 0, corner = 0;
  for (let i = 0; i < u.length; i++) {
    a += u[i];
    b += y[i];
    d += deep[i];
    const s = a / 4,
      k = Math.min(Math.floor(s), long - 1),
      t = s - k;
    const spot = (axis) =>
      knot(k, axis) * (1 - t) + knot(k + 1, axis) * t + ((ways[k][axis] * (1 - t) + ways[k + 1][axis] * t) * d) / 20;
    place.set([spot(0), low + b / 4, spot(1)], i * 3);
    coord.set([s, b / 4], i * 2);
  }
  const shape = new T.BufferGeometry();
  shape.setAttribute("position", new T.BufferAttribute(place, 3));
  shape.setAttribute("uv", new T.BufferAttribute(coord, 2));
  shape.setIndex(new T.BufferAttribute(Uint16Array.from(face, (step) => (corner += step)), 1));
  return shape;
}

export function cliff(scene, shape, uniforms) {
  const picture = new T.TextureLoader().load(new URL("cliff.webp", import.meta.url).href);
  Object.assign(picture, { colorSpace: T.SRGBColorSpace, anisotropy: 4 });
  const size = new T.Vector2(shape.long, shape.high - shape.low);
  const mesh = new T.Mesh(
    form(shape),
    new T.ShaderMaterial({
      uniforms: { ...uniforms, picture: { value: picture }, size: { value: size } },
      vertexShader: `
      #include <light>
      varying vec2 at;
      varying vec3 world, through, added;
      void main() {
        at = uv;
        world = position;
        Air a = airTo(position);
        through = a.through;
        added = a.added;
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
      }`,
      fragmentShader: `
      precision highp sampler2DArray;
      #include <light>
      uniform sampler2DArray earth;
      uniform sampler2D picture;
      uniform vec2 size;
      varying vec2 at;
      varying vec3 world, through, added;
      void main() {
        vec4 c = texture2D(picture, at / size);
        float share = max(c.a - .1, 0.) / .9;
        vec3 grain = texture(earth, vec3(at / vec2(5.3, 3.3), 0.)).rgb;
        float fine = mix(grain.r, grain.g, share) * 2.;
        c.rgb *= mix(1., fine, .55) * (1. - share * (1. - cloudReach(world)));
        gl_FragColor = vec4(c.rgb * through + added, 1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  mesh.name = "cliff";
  scene.add(mesh);
}
