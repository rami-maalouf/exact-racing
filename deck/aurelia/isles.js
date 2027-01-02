import * as T from "../three.js";
import { light } from "../light.js";

// islands in the haze of the evening, six and twelve kilometres away. tools/coast/isles.py takes their shape from real
// heights. the light is worked out at the corners, because so far away the air covers every smaller thing.
export function islands(scene, groups) {
  for (const { grain, x, z, y, lit, face } of groups) {
    const place = new Float32Array(x.length * 3),
      share = new Float32Array(x.length);
    let [px, pz, py, corner] = [0, 0, 0, 0];
    for (let i = 0; i < x.length; i++) {
      place.set([(px += x[i]) * grain, (py += y[i]), (pz += z[i]) * grain], i * 3);
      share[i] = lit[i] / 9;
    }
    const shape = new T.BufferGeometry();
    shape.setAttribute("position", new T.BufferAttribute(place, 3));
    shape.setAttribute("share", new T.BufferAttribute(share, 1));
    shape.setIndex(face.map((step) => (corner += step)));
    shape.computeVertexNormals();
    const mesh = new T.Mesh(shape, paint);
    mesh.name = "islands";
    mesh.frustumCulled = false;
    scene.add(mesh);
  }
}

// they stand far behind the last plane of the camera. so the camera sees them small and near, and the air takes their true
// distance. for the eye both are the same picture.
const NEAR = 1 / 7;
const paint = new T.ShaderMaterial({
  uniforms: { ...light },
  vertexShader: `
  #include <light>
  attribute float share;
  varying vec3 colour;
  void main() {
    // pale limestone on the steep faces, low scrub on the others.
    vec3 ground = mix(vec3(.50, .41, .30), vec3(.16, .13, .085), smoothstep(.55, .85, normal.y));
    colour = air(ground * (ambient(normal) + sunlight * share * max(0., dot(normal, sun))), position);
    gl_Position = projectionMatrix * viewMatrix * vec4(mix(cameraPosition, position, ${NEAR.toFixed(5)}), 1.);
  }`,
  fragmentShader: `
  varying vec3 colour;
  void main() {
    gl_FragColor = vec4(colour, 1.);
    #include <colorspace_fragment>
  }`,
});
