import * as T from "../../three.js";
import { bring } from "../../files.js";
import { light } from "../../light.js";
import { water, waves } from "../../aurelia/sea.js";

// the levels of the water at the corners of two grids, one round the island and one for the wide river.
export async function loadRiver() {
  const answer = await bring(new URL("../../survey/montreal-river.bin", import.meta.url));
  if (!answer.ok) throw Error("The river did not load");
  const bytes = await answer.arrayBuffer();
  const grids = [];
  for (let at = 0; at < bytes.byteLength; ) {
    const [x, z, cell] = new Float32Array(bytes, at, 3),
      [wide, deep] = new Uint32Array(bytes, at + 16, 2);
    grids.push({ x, z, cell, wide, deep, levels: new Int16Array(bytes, at + 24, wide * deep) });
    at += 24 + 2 * wide * deep;
    at += -at & 3;
  }
  return grids;
}

const DRY = -32768;
// the pool beside the casino lies above the lake. its corners are read from the picture of 2018: x and z. the water stands
// half a metre higher than in the survey, because the survey took the bridge for ground.
const pool = [[-199, -628], [-120.7, -620.8], [-106.6, -547], [-200, -555]];
export const brim = 10.72;

// the river falls three metres along the island, and the rowing basin lies above it. so the surface follows measured
// levels. it runs on below the banks, and the land hides its edge.
function surface(grids) {
  const place = [],
    index = [];
  const [first] = grids,
    end = [first.x + (first.wide - 1) * first.cell, first.z + (first.deep - 1) * first.cell];
  for (const { x, z, cell, wide, deep, levels } of grids) {
    const known = new Map();
    const corner = (i, j) => {
      const k = j * wide + i;
      if (!known.has(k)) {
        known.set(k, place.length / 3);
        place.push(x + i * cell, levels[k] / 100, z + j * cell);
      }
      return known.get(k);
    };
    for (let j = 0; j < deep - 1; j++)
      for (let i = 0; i < wide - 1; i++) {
        const [a, b] = [x + i * cell, z + j * cell];
        // the fine grid takes the place of the coarse one, with one cell of both at the seam.
        if (cell > first.cell && a > first.x && b > first.z && a + cell < end[0] && b + cell < end[1]) continue;
        const k = j * wide + i;
        if ([k, k + 1, k + wide, k + wide + 1].some((n) => levels[n] === DRY)) continue;
        const [p, q, r, s] = [corner(i, j), corner(i + 1, j), corner(i, j + 1), corner(i + 1, j + 1)];
        index.push(p, r, q, q, r, s);
      }
  }
  const next = place.length / 3;
  for (const [x, z] of pool) place.push(x, brim, z);
  index.push(...[0, 3, 1, 1, 3, 2].map((k) => next + k));
  const shape = new T.BufferGeometry();
  shape.setAttribute("position", new T.Float32BufferAttribute(place, 3));
  shape.setIndex(index);
  shape.computeBoundingSphere();
  return shape;
}

// the big river is wide and dark, with short waves from the wind. the basin lies calm between its trees.
export async function river(ctx, grids) {
  const time = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: { ...light, waves: await waves(ctx.turn), time },
    vertexShader: `
      varying vec3 world;
      void main() {
        world = (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
      }`,
    fragmentShader: `
      #include <light>
      varying vec3 world;
      ${water}
      void main() {
        vec3 way = cameraPosition - world, v = normalize(way);
        vec2 p = world.xz;
        // the level of the basin is above every other water beside the island.
        float calm = smoothstep(8.1, 8.4, world.y) * (1. - smoothstep(8.8, 9.1, world.y));
        // and the pool of the casino has walls on all sides.
        calm = max(calm, step(abs(p.x + 153.), 48.) * step(abs(p.y + 588.), 42.) * step(10., world.y));
        vec4 w = swell(p, mix(.12, .4, calm));
        w *= mix(vec4(.8, .8, .64, .64), vec4(.42, .42, .18, .18), calm);
        float sigma = sqrt(dot(w.zw, vec2(.5)));
        vec3 n = leaning(w, v, sigma);
        float mirror = mirrored(v, n, sigma);
        vec3 r = reflect(-v, n);
        r.y = abs(r.y);
        vec3 sky = skyLight(r, .1 + sigma);
        // trees stand along every bank, so a low ray ends in their leaves. waves mix them with the sky.
        float bank = 1. - smoothstep(.0, mix(.09, .2, calm) + sigma * .5, r.y);
        sky = mix(sky, vec3(.045, .07, .024) * (ambient(vec3(0., .6, .8)) + .3 * sunlight), bank * mix(.45, .8, calm));
        vec3 body = mix(vec3(.010, .036, .036), vec3(.014, .034, .022), calm)
          * (ambient(vec3(0., 1., 0.)) * 1.5 + sunlight * .5);
        vec3 colour = mix(body, sky, mirror);
        vec3 h = normalize(v + sun);
        vec2 need = -h.xz / h.y - w.xy, spread = w.zw + .0011;
        float share = exp(-.5 * dot(need * need, 1. / spread)) / (6.2832 * sqrt(spread.x * spread.y));
        float up = h.y * h.y;
        float glint = share * (.02 + .98 * pow(1. - max(dot(v, h), 0.), 5.)) * 3.1416 / (4. * (v.y + .4 * sigma) * up * up);
        colour += sunlight * min(glint, 10.);
        gl_FragColor = vec4(air(colour, world), 1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(surface(grids), material);
  mesh.matrixAutoUpdate = false;
  // the shade tool takes the sea away by this name, so that the ground gets the light.
  mesh.name = "sea";
  ctx.scene.add(mesh);
  return time;
}
