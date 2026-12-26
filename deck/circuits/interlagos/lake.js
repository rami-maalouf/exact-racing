import * as T from "../../three.js";
import { light } from "../../light.js";

// the lake beside descida do lago. its shore comes from the picture of 2020, its level from the laser points of 2017.
const shore = [
  [520, -752], [592, -764], [636, -736], [620, -672], [604, -608], [584, -560], [556, -520], [528, -496], [500, -480],
  [468, -496], [456, -512], [468, -560], [488, -608], [500, -656], [508, -704],
];
const level = 737;

export function lake({ mesh, texture }) {
  const time = { value: 0 };
  // the water goes on a little under its bank.
  const middle = shore.reduce(([a, b], [x, z]) => [a + x / shore.length, b + z / shore.length], [0, 0]);
  const wider = shore.map(([x, z]) => new T.Vector2(middle[0] + (x - middle[0]) * 1.06, -(middle[1] + (z - middle[1]) * 1.05)));
  const face = new T.ShapeGeometry(new T.Shape(wider));
  face.rotateX(-Math.PI / 2).translate(0, level, 0);
  mesh(
    face,
    new T.ShaderMaterial({
      uniforms: { ...light, time, lawn: { value: texture("lawn") } },
      vertexShader: `
        #include <light>
        varying vec3 world, through, added;
        void main() {
          world = position;
          Air a = airTo(world);
          through = a.through;
          added = a.added;
          gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
        }`,
      fragmentShader: `
        #include <light>
        uniform sampler2D lawn;
        uniform float time;
        varying vec3 world, through, added;
        float swell(vec2 p) { return texture2D(lawn, p / 31. + time * vec2(.009, .004)).g + texture2D(lawn, p.yx / 17. - time * vec2(.006, .011)).g; }
        void main() {
          vec3 v = normalize(world - cameraPosition), up = vec3(0., 1., 0.);
          vec2 p = world.xz;
          float here = swell(p), calm = min(1., 60. / distance(world, cameraPosition));
          vec3 n = normalize(vec3(here - swell(p + vec2(.6, 0.)), 1.6 / max(.05, calm), here - swell(p + vec2(0., .6))));
          vec3 r = reflect(v, n);
          r.y = abs(r.y);
          float mirror = .02 + .98 * pow(1. - max(dot(-v, n), 0.), 5.);
          // green water, and low over it the dark trees of the other bank instead of the sky.
          vec3 deep = vec3(.018, .03, .014) * (ambient(up) + sunlight * sun.y * cloudReach(world));
          vec3 bank = vec3(.03, .05, .018) * ambient(up);
          vec3 lit = mix(deep, mix(bank, skyLight(r, .12), smoothstep(.01, .06, r.y)), mirror);
          gl_FragColor = vec4(lit * through + added, 1.);
          #include <colorspace_fragment>
        }`,
    }),
    2200,
  );
  return (seconds) => (time.value = seconds);
}
