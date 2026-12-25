import * as T from "./three.js";
import { light } from "./light.js";

// round iron and rope: rails, posts and masts. each is one card that turns to the eye and takes the light like a
// tube. it never gets thinner than a pixel. it lets through what stands behind it instead, so it never breaks into
// dots. each entry holds two ends, [x, y, z, half the thickness], and a paint from 0 to 255.
// `still` is for those that stand upside down in still water, see aurelia/stillwater.js.
export function tubes(scene, list, still = false) {
  const shape = new T.InstancedBufferGeometry();
  shape.setAttribute("position", new T.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  shape.setIndex([0, 1, 2, 0, 2, 3]);
  // no function in here may name the list, or the mesh keeps it for as long as it stands.
  const put = (name, size, values) => shape.setAttribute(name, new T.InstancedBufferAttribute(new Float32Array(values), size));
  put("foot", 4, list.flatMap(([foot]) => foot));
  put("tip", 4, list.flatMap(([, tip]) => tip));
  put("paint", 3, list.flatMap(([, , paint]) => paint));
  shape.instanceCount = list.length;
  const pixel = { value: 0.001 };
  const material = new T.ShaderMaterial({
    uniforms: { ...light, pixel },
    transparent: true,
    side: T.DoubleSide,
    defines: still ? { STILL: 1 } : {},
    vertexShader: `
      #include <light>
      #ifdef STILL
        #include <sink>
      #endif
      attribute vec4 foot, tip;
      attribute vec3 paint;
      // the width of a pixel one metre from the eye.
      uniform float pixel;
      varying vec3 across, toward, beam, through, added;
      varying vec3 run;
      flat varying vec3 colour;
      void main() {
        vec4 p = mix(foot, tip, position.y);
        vec3 way = normalize(tip.xyz - foot.xyz), eye = cameraPosition - p.xyz;
        float texel = length(eye) * pixel;
        across = normalize(cross(way, eye) + 1e-5);
        toward = cross(across, way);
        // how far across, half the thickness, and a pixel, all in metres.
        run = vec3(position.x * (max(p.w, .5 * texel) + texel), p.w, texel);
        vec3 world = p.xyz + across * run.x;
        beam = sunlight * sunReach(p.xyz, max(p.y, 0.));
        colour = pow(paint / 255., vec3(2.2));
        Air a = airTo(p.xyz);
        through = a.through;
        added = a.added;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
        #ifdef STILL
          sink(world);
        #endif
      }`,
    fragmentShader: `
      #include <light>
      varying vec3 across, toward, beam, through, added;
      varying vec3 run;
      flat varying vec3 colour;
      void main() {
        float half_ = max(run.y, .5 * run.z);
        float cover = clamp((half_ - abs(run.x)) / run.z + .5, 0., 1.) * min(1., 2. * run.y / run.z);
        if (cover < .01) discard;
        // a tube of less than a pixel shows its whole round side at once.
        float side = clamp(run.x / half_, -1., 1.) * min(1., run.y / run.z);
        vec3 n = normalize(across) * side + normalize(toward) * sqrt(1. - side * side);
        vec3 h = normalize(normalize(toward) + sun);
        vec3 lit = colour * (ambient(n) + beam * max(dot(n, sun), 0.)) + beam * .5 * pow(max(dot(n, h), 0.), 50.);
        #ifdef STILL
          // water at a low angle mirrors most of the light.
          cover *= .7;
        #endif
        gl_FragColor = vec4(lit * through + added, cover);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(shape, material);
  mesh.frustumCulled = false;
  // after the far coast, and before smoke and glass, which do not know that it is there.
  mesh.name = still ? "sunk tubes" : "tubes";
  mesh.renderOrder = still ? 1 : -0.5;
  mesh.onBeforeRender = (renderer, _, camera) => {
    const target = renderer.getRenderTarget();
    pixel.value = 2 / (camera.projectionMatrix.elements[5] * (target ? target.height : renderer.domElement.height));
    material.uniformsNeedUpdate = true;
  };
  scene.add(mesh);
}
