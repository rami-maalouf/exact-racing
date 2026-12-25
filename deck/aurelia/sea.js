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
// the sea and the salt pans read the same tile. clear a failed or cancelled build so later loads retry.
let tile;
export function waves(turn) {
  if (!tile) {
    const task = ripples(256, turn).then((value) => ({ value }));
    tile = task;
    task.catch(() => { if (tile === task) tile = undefined; });
  }
  return tile;
}

// three trains of waves cross each other. gusts darken and roughen long patches of the water.
export const water = `
  uniform sampler2D waves;
  uniform float time;
  // slope.xy and what is left of the roughness.zw
  vec4 ripple(vec2 at, float size, vec2 drift, float steep) {
    vec4 t = texture2D(waves, (at + drift * time) / size);
    vec2 slope = (t.xy - .5) * 8. * steep;
    return vec4(slope, max(vec2(0.), t.zw * 16. * steep * steep - slope * slope));
  }
  // the shade picture of the ground also tells how near the shore is: 1 there, and less over the water.
  vec3 coastline(vec2 at) {
    vec2 plan = (at - sunAtlas.xy) * sunAtlas.zw, inside = step(abs(plan - .5), vec2(.498));
    vec3 c = mix(vec3(1., 1., 0.), texture2D(sunShade, plan).rgb, inside.x * inside.y);
    return vec3(smoothstep(.42, 1., c.r), c.g, c.b * smoothstep(.02, .08, c.b));
  }
  vec4 swell(vec2 at, float shore) {
    float gust = texture2D(waves, at * vec2(.0009, .0021) + time * .0007).x
               + texture2D(waves, at.yx * vec2(.00031, .00047) - time * .0004).y;
    // it is calmer behind the mole and along the walls.
    float force = mix(.72, 1.18, smoothstep(.72, 1.3, gust)) * (1. - .55 * smoothstep(.05, .45, shore));
    return ripple(at, 11., vec2(.62, .31), .084 * force)
         + ripple(at.yx, 47., vec2(-.35, .8), .062 * force)
         + ripple(at + at.yx * .2, 173., vec2(1.3, .5), .036 * force);
  }
  // at a low angle the eye sees the sides of the waves that lean towards it.
  vec3 leaning(vec4 w, vec3 v, float sigma) {
    vec2 ahead = normalize(v.xz);
    return normalize(vec3(-w.x, 1., -w.y) + vec3(ahead.x, 0., ahead.y) * sigma * 1.2);
  }
  float mirrored(vec3 v, vec3 n, float sigma) {
    float facing = max(dot(v, n), .012);
    return .02 + .98 * pow(1. - facing, 5. * exp(-2.69 * sigma)) / (1. + 22.7 * pow(sigma, 1.5));
  }`;

// one flat surface to the horizon. everything that makes it water is in the shader.
export async function sea(scene, afloat, turn) {
  const uniforms = { ...light, ...farMirror(), waves: await waves(turn), time: { value: 0 } };
  const material = new T.ShaderMaterial({
    uniforms,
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
      ${water}
      void main() {
        vec3 way = cameraPosition - world;
        float d = length(way);
        vec3 v = way / d;
        vec3 near = coastline(world.xz);
        float reach = near.x, shore = near.z;
        vec4 w = swell(world.xz, shore);
        float rough = dot(w.zw, vec2(.5));
        float sigma = sqrt(rough);

        vec3 n = leaning(w, v, sigma);
        float mirror = mirrored(v, n, sigma);

        vec3 r = reflect(-v, n);
        r.y = abs(r.y);
        vec3 sky = skyLight(r, .12 + sigma);
        vec4 coast = farLight(r, 2.5 + sigma * 10.);
        sky = mix(sky, coast.rgb, coast.a);

        // the light that comes back out of the water: deep blue, and green over sand.
        vec3 body = mix(vec3(.006, .030, .044), vec3(.045, .185, .175), shore * shore)
          * (ambient(vec3(0., 1., 0.)) * 1.6 + sunlight * (.12 + .43 * reach));
        vec3 colour = mix(body, sky, mirror);

        // the sun road: how many small facets stand so that they show the sun.
        vec3 h = normalize(v + sun);
        vec2 need = -h.xz / h.y - w.xy;
        vec2 spread = w.zw + .0011;
        float share = exp(-.5 * dot(need * need, 1. / spread)) / (6.2832 * sqrt(spread.x * spread.y));
        float up = h.y * h.y;
        float glint = share * (.02 + .98 * pow(1. - max(dot(v, h), 0.), 5.)) * 3.1416 / (4. * (v.y + .4 * sigma) * up * up);
        colour += sunlight * min(glint, 14.) * reach;

        // the swell breaks at the rocks, and thin lines of foam follow it.
        if (shore > .3) {
          float far = -14. * log(shore);
          vec2 grain = texture2D(waves, world.xz * .085 + vec2(.02, .013) * time).xy;
          float swell = sin(time * .7 + grain.x * 5. + world.x * .05) * .7;
          float foam = 1. - smoothstep(.2, 2.4, far + swell + (grain.y - .5) * 4.5);
          foam += .55 * smoothstep(.8, 1., sin(far * .95 + time * .5 + grain.x * 7.)) * (1. - smoothstep(3., 11., far));
          foam *= smoothstep(.36, .62, texture2D(waves, world.zx * .31 - .02 * time).x + .22 * (1. - smoothstep(0., 2.5, far)));
          colour = mix(colour, .82 * (ambient(vec3(0., 1., 0.)) + sunlight * (sun.y * 1.3 * reach)), min(foam, .9));
        }

        gl_FragColor = vec4(air(colour, world), 1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(new T.CircleGeometry(15500, 48), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(261, SEA, 36);
  scene.add(mesh, mirrors(afloat, uniforms));
  // the salt pans take their waves and their time from here.
  return { waves: uniforms.waves, time: uniforms.time };
}

// boats and lights in the water. each lies on the surface as one card, from its foot
// towards the eye. every point looks up along its mirrored ray and asks what stands there.
function mirrors(afloat, uniforms) {
  const shape = new T.InstancedBufferGeometry();
  shape.setAttribute("position", new T.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  shape.setIndex([0, 1, 2, 0, 2, 3]);
  const put = (name, size, read) => shape.setAttribute(name, new T.InstancedBufferAttribute(new Float32Array(afloat.flatMap(read)), size));
  put("spot", 4, ({ x, z, along }) => [x, z, ...along]);
  put("size", 4, ({ long, wide, high, mast }) => [long, wide, high, mast]);
  put("paint", 4, ({ paint, thick }) => [...paint.map((v) => (v / 255) ** 2.2), thick]);
  shape.instanceCount = afloat.length;
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec4 spot, size, paint;
      varying vec3 world;
      flat varying vec4 vSize, vPaint;
      flat varying vec2 vAt;
      void main() {
        vec2 eye = cameraPosition.xz - spot.xy;
        float far = length(eye);
        eye /= far;
        float side = abs(dot(eye, spot.zw));
        // how wide it is for this eye, and how high it stands.
        vSize = vec4(mix(size.x, size.y, side * side) * .5, size.z, size.w, side);
        vPaint = paint;
        vAt = spot.xy;
        float tall = max(size.z, size.w), up = cameraPosition.y - (${SEA.toFixed(1)});
        float reach = far * tall / (tall + up);
        world = vec3(spot.x, ${(SEA + 0.03).toFixed(2)}, spot.y);
        world.xz += eye * mix(-size.y * .5, reach + 2., position.y) + vec2(eye.y, -eye.x) * position.x * (vSize.x + 1. + far * .012);
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
        // the far side of the plane is water too, so it never flickers through the surface.
        #ifdef USE_REVERSED_DEPTH_BUFFER
          gl_Position.z *= 1.004;
        #else
          gl_Position.z -= .00002 * gl_Position.w;
        #endif
      }`,
    fragmentShader: `
      #include <light>
      ${water}
      varying vec3 world;
      flat varying vec4 vSize, vPaint;
      flat varying vec2 vAt;
      void main() {
        vec3 way = cameraPosition - world, v = normalize(way);
        vec4 w = swell(world.xz, coastline(world.xz).z);
        float sigma = sqrt(dot(w.zw, vec2(.5)));
        vec3 n = leaning(w, v, sigma), r = reflect(-v, n);
        vec2 ahead = -normalize(cameraPosition.xz - vAt);
        float run = dot(vAt - world.xz, ahead), t = run / max(dot(r.xz, ahead), .05);
        vec3 hit = world + r * t;
        float u = dot(hit.xz - vAt, vec2(-ahead.y, ahead.x)), y = hit.y - world.y;
        // waves that are too small to see make the edges soft.
        float soft = .12 + sigma * max(run, 0.) * .9;
        float hull = (1. - smoothstep(vSize.x - soft, vSize.x + soft, abs(u))) * (1. - smoothstep(vSize.y - soft, vSize.y + soft, y));
        float mast = (1. - smoothstep(0., vPaint.a + soft, abs(u))) * min(1., vPaint.a * 2.4 / soft) * (1. - smoothstep(vSize.z - soft, vSize.z + soft, y));
        float seen = max(hull, mast) * step(0., t);
        if (seen < .01) discard;
        vec3 colour = mix(vec3(.62, .58, .5), vPaint.rgb, hull / max(hull + mast, .001));
        // a side that looks at the sun is bright, a side against it is dark.
        colour *= ambient(vec3(0.)) + sunlight * max(0., dot(-ahead, sun.xz)) * .85;
        gl_FragColor = vec4(air(colour, world), seen * mirrored(v, n, sigma) * .95);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(shape, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}
