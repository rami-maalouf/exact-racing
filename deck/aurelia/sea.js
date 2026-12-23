import * as T from "../three.js";
import { light } from "../light.js";
import { farMirror } from "./far.js";

export const SEA = -2.8;

// a tile of small waves: two slopes and their squares. a mip level blurs the
// slopes away but keeps their mean square, so far water stays exactly as rough.
async function ripples(size, turn) {
  let seed = 41;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const x = new Float32Array(size * size),
    z = new Float32Array(size * size);
  const cos = Array.from({ length: size }, (_, i) => Math.cos((i / size) * 2 * Math.PI));
  const sin = Array.from({ length: size }, (_, i) => Math.sin((i / size) * 2 * Math.PI));
  for (let n = 0; n < 72; n++) {
    await turn();
    // each octave gets the same share of the slope, mostly along one wind.
    const k = 2 * 2 ** ((n / 72) * 4.6),
      angle = 0.35 + (random() + random() + random() - 1.5) * 1.5;
    const i = Math.round(k * Math.cos(angle)),
      j = Math.round(k * Math.sin(angle)),
      phase = Math.floor(random() * size);
    const length = Math.hypot(i, j) || 1;
    for (let v = 0; v < size; v++) {
      const a = (((j * v + phase) % size) + size) % size,
        c = cos[a],
        s = sin[a];
      for (let u = 0, b = 0; u < size; u++, b = (b + i + size) % size) {
        const wave = c * cos[b] - s * sin[b];
        x[v * size + u] += (wave * i) / length;
        z[v * size + u] += (wave * j) / length;
      }
    }
  }
  let square = 0;
  for (let i = 0; i < x.length; i++) square += x[i] * x[i] + z[i] * z[i];
  const even = 1 / Math.sqrt(square / x.length / 2);
  const data = new Uint8Array(size * size * 4);
  const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let i = 0; i < x.length; i++) {
    const a = x[i] * even,
      b = z[i] * even;
    data.set([byte(0.5 + a / 8), byte(0.5 + b / 8), byte((a * a) / 16), byte((b * b) / 16)], i * 4);
  }
  const map = new T.DataTexture(data, size, size);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

// one flat surface to the horizon. everything that makes it water is in the shader.
export async function sea(scene, turn) {
  const waves = await ripples(256, turn);
  const material = new T.ShaderMaterial({
    uniforms: { ...light, ...farMirror(), waves: { value: waves }, time: { value: 0 } },
    vertexShader: `
      varying vec3 world;
      void main() {
        world = (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
      }`,
    fragmentShader: `
      #include <light>
      #include <far>
      varying vec3 world;
      uniform sampler2D waves;
      uniform float time;

      // slope.xy and what is left of the roughness.zw
      vec4 ripple(vec2 at, float size, vec2 drift, float steep) {
        vec4 t = texture2D(waves, (at + drift * time) / size);
        vec2 slope = (t.xy - .5) * 8. * steep;
        return vec4(slope, max(vec2(0.), t.zw * 16. * steep * steep - slope * slope));
      }

      void main() {
        vec3 way = cameraPosition - world;
        float d = length(way);
        vec3 v = way / d;
        // gusts darken and roughen long patches of the water.
        float gust = texture2D(waves, world.xz * vec2(.0009, .0021) + time * .0007).x
                   + texture2D(waves, world.zx * vec2(.00031, .00047) - time * .0004).y;
        gust = smoothstep(.72, 1.3, gust);
        float force = mix(.72, 1.18, gust);
        vec4 w = ripple(world.xz, 11., vec2(.62, .31), .062 * force)
               + ripple(world.zx, 47., vec2(-.35, .8), .045 * force)
               + ripple(world.xz + world.zx * .2, 173., vec2(1.3, .5), .026);
        float rough = dot(w.zw, vec2(.5));
        float sigma = sqrt(rough);

        // at a low angle the eye sees the sides of the waves that lean towards it.
        vec2 ahead = normalize(v.xz);
        vec2 slope = w.xy + ahead * sigma * .8;
        vec3 n = normalize(vec3(-w.x, 1., -w.y) + vec3(ahead.x, 0., ahead.y) * sigma * .8);
        float facing = max(dot(v, n), .012);
        float mirror = .02 + .98 * pow(1. - facing, 5. * exp(-2.69 * sigma)) / (1. + 22.7 * pow(sigma, 1.5));

        vec3 r = reflect(-v, n);
        r.y = abs(r.y);
        vec3 sky = skyLight(r, .12 + sigma);
        vec4 coast = farLight(r, 2.5 + sigma * 10.);
        sky = mix(sky, coast.rgb, coast.a);

        // the light that comes back out of deep water.
        vec3 body = vec3(.006, .030, .044) * (ambient(vec3(0., 1., 0.)) * 1.6 + sunlight * .55);
        vec3 colour = mix(body, sky, mirror);

        // the sun road: how many small facets stand so that they show the sun.
        vec3 h = normalize(v + sun);
        vec2 need = -h.xz / h.y - w.xy;
        vec2 spread = w.zw + .0011;
        float share = exp(-.5 * dot(need * need, 1. / spread)) / (6.2832 * sqrt(spread.x * spread.y));
        float up = h.y * h.y;
        float glint = share * (.02 + .98 * pow(1. - max(dot(v, h), 0.), 5.)) * 3.1416 / (4. * (v.y + .4 * sigma) * up * up);
        colour += sunlight * min(glint, 14.);

        gl_FragColor = vec4(air(colour, world), 1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(new T.CircleGeometry(15500, 48), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(261, SEA, 36);
  scene.add(mesh);
  return (time) => (material.uniforms.time.value = time);
}
