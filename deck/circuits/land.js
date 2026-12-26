import * as T from "../three.js";
import { bring } from "../files.js";
import { light } from "../light.js";
import { turf } from "./turf.js";

// tools/land.py writes the land of a circuit: its shape and its trees in one file, a picture
// of the circuit from above, and a picture that goes once around the horizon.
async function load(name) {
  const answer = await bring(new URL("../survey/" + name, import.meta.url));
  if (!answer.ok) throw Error(name + ": " + answer.status);
  return answer;
}

export async function shape(key) {
  const { body } = await load(key + "-land.bin");
  const plain = new Response(body.pipeThrough(new DecompressionStream("gzip")));
  return read(new Uint8Array(await plain.arrayBuffer()));
}

// one line of json names the parts, and their bytes follow.
export function read(bytes) {
  let start = bytes.indexOf(10) + 1;
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(0, start)));
  for (const [name, size] of Object.entries(head.parts))
    head.parts[name] = bytes.subarray(start, (start += size));
  return head;
}

export async function picture(name) {
  const plain = { colorSpaceConversion: "none", premultiplyAlpha: "none" };
  const image = await createImageBitmap(await (await load(name)).blob(), plain);
  const map = new T.Texture(image);
  map.flipY = false;
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = T.RepeatWrapping;
  map.anisotropy = 8;
  map.needsUpdate = true;
  // the graphics card has its own copy after the first use.
  map.onUpdate = () => image.close();
  return map;
}

// two triangles cover the whole square. a triangle with a set bit splits at the middle of its
// longest side. it is named by the two ends of that side and then its right angle.
export async function unfold({ x, z, cell, size, levels, runs, parts: { splits, kinds, low, high } }, turn) {
  const total = kinds.length;
  const col = new Uint16Array(total),
    row = new Uint16Array(total),
    height = new Float64Array(total),
    slope = new Float32Array(3 * total);
  // where to find a corner by its column and its row: a table with more than twice as many seats as corners. each seat
  // holds the number of a corner, counted from one.
  const last = 2 ** Math.ceil(Math.log2(2 * total + 2)) - 1,
    seats = new Uint32Array(last + 1);
  function seat(i, j) {
    const mixed = Math.imul(i, 0x9e3779b1) ^ Math.imul(j, 0x85ebca6b);
    for (let at = (mixed ^ (mixed >>> 15)) & last; ; at = (at + 1) & last) {
      const k = seats[at] - 1;
      if (k < 0 || (col[k] === i && row[k] === j)) return at;
    }
  }
  let known = 0;
  let sum = 0;
  const next = levels.map((count) => (sum += count) - count);
  function corner(i, j, guess, level) {
    const at = seat(i, j);
    if (seats[at]) return seats[at] - 1;
    const k = known++;
    seats[at] = known;
    const n = next[level]++,
      step = low[n] + 256 * high[n],
      away = Math.max(Math.abs(i - size / 2), Math.abs(j - size / 2)),
      grain = Math.max(1, away >> 8) / 16;
    col[k] = i;
    row[k] = j;
    height[k] = guess + grain * (step & 1 ? -(step + 1) / 2 : step / 2);
    return k;
  }
  const a = corner(0, 0, 0, 0),
    b = corner(size, 0, 0, 0),
    c = corner(0, size, 0, 0),
    d = corner(size, size, 0, 0);

  const index = new Uint32Array(3 * runs.reduce((all, run) => all + run));
  const starts = [];
  let drawn = 0,
    left = 0,
    bit = 0;
  function triangle(a, b, c) {
    if (!left) left = runs[starts.push(drawn) - 1];
    left--;
    const kind = kinds[a],
      same = kind === kinds[b] && kind === kinds[c];
    // the road hides what lies under it, and the survey ends somewhere.
    if ((same && kind === 2) || kind === 3 || kinds[b] === 3 || kinds[c] === 3) return;
    index[drawn++] = b;
    index[drawn++] = a;
    index[drawn++] = c;
    // the wall of a forest and the bed of the road do not turn the light on the ground beside them.
    if (!same) return;
    const ux = (col[a] - col[c]) * cell,
      uy = height[a] - height[c],
      uz = (row[a] - row[c]) * cell,
      vx = (col[b] - col[c]) * cell,
      vy = height[b] - height[c],
      vz = (row[b] - row[c]) * cell;
    for (const k of [a, b, c]) {
      slope[3 * k] += vy * uz - vz * uy;
      slope[3 * k + 1] += vz * ux - vx * uz;
      slope[3 * k + 2] += vx * uy - vy * ux;
    }
  }
  // the triangles that wait: three corners and a level each, no more than one for every level and one beside it.
  const stack = new Uint32Array(4 * (levels.length + 4));
  let steps = 0,
    top = 0;
  const push = (a, b, c, level) => {
    stack[top] = a;
    stack[top + 1] = b;
    stack[top + 2] = c;
    stack[top + 3] = level;
    top += 4;
  };
  push(d, a, b, 1);
  push(a, d, c, 1);
  while (top) {
    if (steps++ % 4096 === 0) await turn();
    top -= 4;
    const a = stack[top],
      b = stack[top + 1],
      c = stack[top + 2],
      level = stack[top + 3];
    // twice the middle of the longest side. an odd number has no corner of its own.
    const across = col[a] + col[b],
      down = row[a] + row[b];
    if (!((across | down) & 1) && (splits[bit >> 3] >> (bit++ & 7)) & 1) {
      const m = corner(across >> 1, down >> 1, (height[a] + height[b]) / 2, level);
      push(b, c, m, level + 1);
      push(c, a, m, level + 1);
    } else triangle(a, b, c);
  }
  starts.push(drawn);

  // a corner takes eight bytes, and its direction four. the last number is one on a forest.
  const corners = new Uint16Array(4 * total),
    normals = new Int8Array(4 * total);
  for (let k = 0; k < total; k++) {
    if (k % 16384 === 0) await turn();
    corners[4 * k] = col[k];
    corners[4 * k + 1] = Math.max(0, height[k] * 16 + 0.5);
    corners[4 * k + 2] = row[k];
    corners[4 * k + 3] = kinds[k] === 1;
    const nx = slope[3 * k],
      ny = slope[3 * k + 1],
      nz = slope[3 * k + 2],
      length = Math.sqrt(nx * nx + ny * ny + nz * nz) / 127;
    if (!length) normals[4 * k + 1] = 127;
    else {
      normals[4 * k] = nx / length;
      normals[4 * k + 1] = ny / length;
      normals[4 * k + 2] = nz / length;
    }
  }
  await turn();
  const blocks = starts.slice(1).map((end, n) => {
    const box = new T.Box3(new T.Vector3(Infinity, Infinity, Infinity), new T.Vector3(-Infinity, -Infinity, -Infinity)),
      { min, max } = box;
    for (let i = starts[n]; i < end; i++) {
      const k = index[i],
        y = height[k];
      if (col[k] < min.x) min.x = col[k];
      if (col[k] > max.x) max.x = col[k];
      if (y < min.y) min.y = y;
      if (y > max.y) max.y = y;
      if (row[k] < min.z) min.z = row[k];
      if (row[k] > max.z) max.z = row[k];
    }
    for (const end of [min, max]) end.set(x + end.x * cell, end.y, z + end.z * cell);
    return { start: starts[n], count: end - starts[n], sphere: box.getBoundingSphere(new T.Sphere()) };
  });

  // the height of the ground at any place, down the same triangles.
  function ground(px, pz) {
    const i = (px - x) / cell,
      j = (pz - z) / cell;
    let [p, q, r] = i > j ? [d, a, b] : [a, d, c];
    for (;;) {
      const across = col[p] + col[q],
        down = row[p] + row[q],
        m = (across | down) & 1 ? -1 : seats[seat(across >> 1, down >> 1)] - 1;
      if (m < 0) {
        const rise = (k) => {
          const u = col[k] - col[r],
            v = row[k] - row[r];
          return (((i - col[r]) * u + (j - row[r]) * v) / (u * u + v * v)) * (height[k] - height[r]);
        };
        return height[r] + rise(p) + rise(q);
      }
      const ahead = (i - across / 2) * (col[q] - col[p]) + (j - down / 2) * (row[q] - row[p]) > 0;
      [p, q, r] = ahead ? [q, r, m] : [r, p, m];
    }
  }
  return { corners, normals, index: index.subarray(0, drawn), blocks, ground };
}

// where every plant of the survey stands, as deck/flora.js wants it.
async function grow({ grove: [x, y, z], parts: { trees } }, turn) {
  const count = trees.length / 9;
  const out = [];
  let i = 0,
    j = 0,
    up = 0;
  for (let n = 0; n < count; n++) {
    if (n % 4096 === 0) await turn();
    const byte = (row) => trees[row * count + n],
      step = (row) => byte(row) + 256 * byte(row + 3);
    i = (i + step(0)) & 65535;
    up = (up + step(1)) & 65535;
    j = (j + step(2)) & 65535;
    const side = (i ^ j) & 1 ? 1 : -1;
    out.push([x + i / 4, y + up / 8, z + j / 4, byte(6) / 5, byte(7) / 2, side, byte(8) / 200, n]);
  }
  return out;
}

// a bit for each plant and stretch of road tells whether the one can be seen from the other.
export function sight({ trees, sights }) {
  const row = (sights.length * 9) / trees.length;
  // a list of its own. all lists of the land are parts of one large file, and one of them would keep it.
  const bits = sights.slice();
  return (tree, stretch) => (bits[tree * row + (stretch >> 3)] >> (stretch & 7)) & 1;
}

export async function loadLand(key, turn) {
  const [head, near, far] = await Promise.all([
    shape(key),
    picture(key + "-near.webp"),
    picture(key + "-far.webp"),
  ]);
  return { ...head, ...(await unfold(head, turn)), trees: await grow(head, turn), pictures: { near, far } };
}

const vertexShader = `
  attribute vec4 corner;
  uniform vec3 origin;
  uniform float cell;
  varying vec3 world;
  varying vec3 facing;
  varying float roof;
  void main() {
    world = origin + corner.xyz * vec3(cell, .0625, cell);
    facing = normal;
    roof = corner.w;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
  }`;

const fragmentShader = `
  #include <light>
  #include <turf>
  uniform sampler2D far;
  uniform vec4 farRing;
  // the hue of pale grass, and how much greyer than a lawn the grass of this season is.
  uniform vec4 pale;
  // the two tones of a meadow.
  #ifdef WINTER
    #define PATCHES vec3(1.1, 1.03, 1.08), vec3(.92, .97, 1.)
  #else
    #define PATCHES vec3(1.17, 1.04, .86), vec3(.83, .96, .9)
  #endif
  varying vec3 world;
  varying vec3 facing;
  varying float roof;

  // the country around the horizon. its two sides meet in the north, so the size of a pixel comes from the ground.
  vec3 country(vec2 p, vec2 u, vec2 v) {
    vec2 way = p - farRing.xy, turn = vec2(-way.y, way.x) / 6.283185;
    float r = max(dot(way, way), 1e-4);
    mat2 spread = mat2(turn, way * farRing.w) / r;
    vec2 ring = vec2(atan(way.x, -way.y) / 6.283185, .5 * log(r / (farRing.z * farRing.z)) * farRing.w);
    return textureGrad(far, ring, u * spread, v * spread).rgb;
  }

  void main() {
    vec2 p = world.xz, u = dFdx(p), v = dFdy(p), at = (p - nearBox.xy) * nearBox.zw, edge = min(at, 1. - at) / nearBox.zw;
    float inside = smoothstep(0., 60., min(edge.x, edge.y)), wood = min(1., roof * 9.), rise = fwidth(world.y);
    float level = 3. + lodShift + .5 * log2(max(dot(u, u), dot(v, v)));
    vec3 n = normalize(facing), tone = meadow(p), colour = vec3(0.);
    if (inside < 1.) tone = mix(country(p, u, v), tone, inside);
    if (wood < 1.) {
      // some metres of dry grass, then some of clover. on a slope the mower goes along it, there and back.
      float patches = textureLod(lawn, p / 170., level - 1.4).g;
      vec3 grass = tone * mix(PATCHES, smoothstep(.18, .32, patches));
      // nobody mows a dry meadow. its old grass stands in dark tufts, and between them lies pale straw and bare ground.
      float dry = smoothstep(.95, 1.12, tone.r / tone.g) * (1. - smoothstep(.6, .8, tone.b / tone.g));
      grass *= 1. + (1. - dry) * .08 * sin(world.y * 3.4 + 9. * patches) * smoothstep(.01, .05, 1. - n.y) * (1. - smoothstep(.2, .7, rise));
      if (dry > 0.) {
        float tufts = textureLod(lawn, vec2(.8 * p.x - .6 * p.y, .6 * p.x + .8 * p.y) / 40., max(2.8, level + .7)).g;
        grass *= mix(vec3(1.), mix(vec3(1.3, 1.22, 1.1), vec3(.4, .46, .36), smoothstep(.525, .57, tufts)), dry);
      }
      colour = sward(grass * .52 * blades(p, u, v), world);
      // where the survey is grey the ground is bare. it has one colour for some metres, so stones and tufts break the edge.
      float grey = tone.b / tone.g - pale.a;
      if (grey > .42) {
        float light = dot(tone, vec3(.21, .72, .07)), stones = textureLod(lawn, p / 9.7, max(1., level + 2.7)).g / .514;
        colour = mix(colour, colour * light * pale.rgb / tone, smoothstep(.42, .55, grey));
        #ifdef PAVED
          float worn = textureLod(lawn, p.yx / 61., level).g * 2.;
          colour = mix(colour, light * vec3(1.02, 1., .97) * (.6 + .2 * stones + .2 * worn), smoothstep(.52, .6, grey) * smoothstep(.93, .97, n.y));
        #else
          colour = mix(colour, light * vec3(1.08, 1., .85) * (.24 + .3 * stones), smoothstep(.56, .66, grey + .4 * (stones - 1.)));
        #endif
        #ifdef WINTER
          // tools/land.py gives asphalt more blue than green.
          colour = mix(colour, light * vec3(.95, 1., 1.06) * (.36 + .12 * stones), smoothstep(.88, .97, tone.b / tone.g));
        #endif
      }
      colour *= 1. - wood;
    }
    if (wood > 0.) {
      // between the tops of a forest the eye falls into its shade. behind its first trees it is dark.
      float crowns = textureLod(lawn, p / 63., level).g * 2.4 + textureLod(lawn, p.yx / 210., level - 1.7).g;
      colour += wood * tone * .35 * crowns * mix(.26, 1., smoothstep(.5, 1., roof));
    }
    vec2 open = reach(world);
    vec3 shine = ambient(n) * open.y + sunlight * (max(0., dot(n, sun)) * open.x);
    gl_FragColor = vec4(air(colour * shine, world), 1.);
    #include <colorspace_fragment>
  }`;

export function layLand(ctx, land) {
  const { x, z, cell, corners, normals, index, blocks, far, pictures, station, parts } = land;
  const material = new T.ShaderMaterial({
    uniforms: {
      ...light,
      ...turf(ctx.texture, land),
      origin: { value: new T.Vector3(x, 0, z) },
      cell: { value: cell },
      far: { value: pictures.far },
      farRing: { value: new T.Vector4(far[0], far[1], far[2], 1 / Math.log(far[3] / far[2])) },
      pale: { value: new T.Vector4(...(ctx.pale ?? [0.94, 1.17, 0.4, 0])) },
    },
    // the grass of a winter has other tones. an old airfield and a car park are paved where the survey is grey and level, and nothing grows in there.
    defines: { ...(ctx.winter && { WINTER: 1 }), ...(["silverstone", "miami"].includes(ctx.track.key) && { PAVED: 1 }) },
    vertexShader,
    fragmentShader,
  });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("corner", new T.BufferAttribute(corners, 4));
  geometry.setAttribute("normal", new T.BufferAttribute(normals, 4, true));
  geometry.setIndex(new T.BufferAttribute(index, 1));
  const ground = ctx.spread(geometry, material, blocks.map((block, n) => ({ ...block, n })));

  // hills and forests hide most of the land. each stretch of road knows the blocks that it can see.
  const row = Math.ceil(blocks.length / 8);
  const views = parts.views.slice();
  const { points } = ctx.track;
  const middles = Array.from(
    { length: views.length / row },
    (_, n) => points[Math.min(points.length - 1, ((n + 0.5) * (station / 2)) | 0)],
  );
  let shown;
  // a tool that looks at the circuit from the sky needs all of it.
  return function show({ position: { x, z }, everywhere }) {
    const away = ({ x: px, z: pz }) => (px - x) ** 2 + (pz - z) ** 2;
    const near = middles.reduce((best, p, n) => (away(p) < away(middles[best]) ? n : best), 0);
    if (near === shown) return near;
    shown = near;
    const at = near * row;
    ground.show(({ n }) => everywhere || (views[at + (n >> 3)] >> (n & 7)) & 1);
    return near;
  };
}
