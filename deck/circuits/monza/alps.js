import * as T from "../../three.js";
import { light } from "../../light.js";
import { skyline } from "./skyline.js";

// on a clear day the alps stand behind the plain, ahead of the start straight. three rows, each one farther away and closer
// to the colour of the sky. they are so far that they go along with the eye.
const FAR = 14000;

export function alps(scene) {
  const { from, step, layers } = skyline,
    pos = [],
    row = [],
    idx = [];
  layers.forEach((angles, k) => {
    const r = FAR - 300 * (2 - k),
      first = pos.length / 3;
    angles.forEach((angle, i) => {
      const way = ((from + i * step) * Math.PI) / 180;
      for (const high of [-60, angle]) {
        pos.push(r * Math.sin(way), r * Math.tan((high * Math.PI) / 18000), -r * Math.cos(way));
        row.push(k, angle / 300);
      }
      const at = first + 2 * i;
      if (i) idx.push(at - 2, at, at + 1, at - 2, at + 1, at - 1);
    });
  });
  const shape = new T.BufferGeometry();
  shape.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  shape.setAttribute("row", new T.Float32BufferAttribute(row, 2));
  shape.setIndex(idx);
  const mesh = new T.Mesh(
    shape,
    new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { ...light },
      vertexShader: `
        attribute vec2 row;
        varying vec3 ray;
        varying float layer;
        void main() {
          ray = position;
          layer = row.x;
          gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + position, 1.);
        }`,
      fragmentShader: `
        #include <light>
        varying vec3 ray;
        varying float layer;
        void main() {
          vec3 d = normalize(ray);
          vec3 sky = skyLight(normalize(vec3(d.x, .075, d.z)));
          // the milk of the plain rises to the foot of the mountains, and their tops stand free.
          float free = smoothstep(.0, .045, d.y) * mix(.62, 1., step(.5, layer)) * (1.12 - .24 * layer);
          gl_FragColor = vec4(mix(sky, vec3(.085, .135, .235), .52 * free), 1.);
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.name = "alps";
  mesh.frustumCulled = false;
  scene.add(mesh);
}
