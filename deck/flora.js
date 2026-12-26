import * as T from "./three.js";
import { bring } from "./files.js";
import { light } from "./light.js";
import { wind } from "./wind.js";
import { layers } from "./layers.js";

// the plants of a circuit. tools/flora drew each kind from eight sides in the sun
// of that circuit. from afar a plant is its picture on one card. beside the road
// it is a trunk and a few hundred leaves that carry their own light.
//
// a plant is a row: [x, foot, z, height, kind, turn, lit]. a turn of minus one
// mirrors the plant across the line to the sun, so its light stays right. below
// `lit`, a share of its height, something else keeps the sun and half of the sky
// away. half a kind more, and the plant stays a picture also beside the road.
const BLOCK = 320; // metres. the camera skips a block that it does not see.
const NEAR = 48; // from here to the eye a plant has leaves.
const FAR = 150; // farther away it shows one side only.
const CORE = 250; // nearer than this a plant is large enough to hide much of what stands behind it.
const AGAIN = 5; // choose the near plants again after so many metres.
const SOON = 25; // so many metres into a stretch of road all of its plants are there.
const ROW = 8; // the numbers of a plant. the last one is its number in the survey, for `sees`.

export async function loadFlora(folder) {
  const get = async (name, how) => {
    const answer = await bring(new URL(name, folder));
    if (!answer.ok) throw Error(`plants: ${name} returned ${answer.status}`);
    return answer[how]();
  };
  const [table, leaves, sheet, shine] = await Promise.all([
    get("flora.json", "json"),
    get("flora.bin", "arrayBuffer"),
    get("flora.webp", "blob"),
    get("flora-sun.webp", "blob"),
  ]);
  return { ...table, folder, leaves, sheet, shine };
}

// a picture is unpacked beside the game, and the graphics chip has its own copy after the first draw.
async function picture(file, format, colorSpace) {
  const image = await createImageBitmap(file, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const map = new T.Texture(image);
  const onUpdate = () => image.close();
  return Object.assign(map, { flipY: false, anisotropy: 2, format, colorSpace, onUpdate, needsUpdate: true });
}

const common = `
  #include <light>
  #include <wind>
  uniform vec3 through;
  // the pictures and the leaves carry a share of the light that comes from all around. most of it is the open sky. on
  // the side away from the sun a part of the sun comes through the leaves.
  vec3 around(vec3 root, vec2 eye) {
    float away = .5 - .5 * dot(eye, normalize(sun.xz));
    return ambient(vec3(0., .25, 0.)) + through * sunlight * (smoothstep(.3, .8, away) * cloudReach(root));
  }
  // no two trees of a kind have the same green. a circuit in another season has greens of its own.
  #ifndef GREENS
    #define GREENS vec3(1.14, 1.02, .8), vec3(.84, .94, 1.06)
  #endif
  vec3 own(vec3 root) { return mix(GREENS, fract(root.x * .371 + root.z * .713)); }
  // a place can give its leaves a tone. bark keeps its own colour: it has almost as much blue as green, and a leaf less than half.
  #ifdef TONE
    vec3 toned(vec3 c) { return c * mix(TONE, vec3(1.), smoothstep(.45, .68, c.b / max(c.g, .001))); }
  #else
    #define toned(c) c
  #endif
  // the top of a tree moves by a seventieth of its height, and loose leaves shake.
  vec3 sway(vec3 root, float height, float up, float loose) {
    float phase = root.x * .7 + root.z;
    vec2 lean = bend(root.xz, up * height, 7. * height, phase);
    float shake = loose * sin(flutter * 5.3 + phase * 40. + up * 9.) * height * up * .0025;
    return vec3(lean.x + shake, shake, lean.y);
  }`;

// the picture of a plant stands on a strip of four levels that lies close around the leaves. a second strip lies inside
// of them, just before the picture. it is solid, so the graphics card draws of it only what the eye can see, and it
// spares the card most of the ragged edges that stand behind. a small shape costs as much as a large one, so far plants
// have no solid part. near the eye a plant mixes two of its eight sides.
const card = {
  vertexShader: `
    ${common}
    uniform sampler2D kinds;
    uniform float strong;
    attribute vec4 plant;
    attribute vec3 look;
    varying vec3 vAt;
    flat varying vec4 vSky, vFirst, vSecond;
    flat varying vec3 vSun, vAdded;
    #ifdef FULL
      const int PART = 1;
    #else
      const int PART = 0;
    #endif
    vec4 row(int i) { return texelFetch(kinds, ivec2(i, int(look.x)), 0); }
    // how far a corner lies beside the trunk in one view. three of the views are mirrors of others.
    float beside(int view, vec4 at, float reach, int corner) {
      int end = at.w > 0. ? corner & 1 : 1 - (corner & 1);
      return (row(11 + view * 4 + PART * 2 + end)[corner >> 1] * reach + at.z) * at.w;
    }
    void main() {
      int corner = int(position.x);
      vec4 cell = row(8);
      vec2 eye = cameraPosition.xz - plant.xz, s = normalize(sun.xz);
      float far = length(eye);
      eye /= max(far, .01);
      // which of the eight sides the eye sees, and how much of the next one.
      float side = atan(dot(eye, vec2(-s.y, s.x)), dot(eye, s)) / .7853982 * look.y;
      float next = far > ${FAR}. ? step(.5, fract(side)) : smoothstep(.3, .7, fract(side));
      int one = int(mod(floor(side) + floor(next), 8.));
      next = fract(next);
      vec4 a = row(one), b = a;
      float x = beside(one, a, cell.z, corner), up = row(9 + PART)[corner >> 1];
      if (next > 0.) {
        int two = (one + 1) % 8;
        b = row(two);
        float other = beside(two, b, cell.z, corner);
        // the inner strip lies between those of the two sides, and the outer one around both.
        x = PART > 0 ? mix(x, other, next) : (corner & 1) > 0 ? max(x, other) : min(x, other);
      }
      vAt = vec3((vec2(x * a.w - a.z, x * b.w - b.z) / cell.z + 1.) * .5, up).xzy;
      vFirst = vec4(a.xy, cell.xy);
      // close to the eye the leaves take over.
      vSecond = vec4(b.xy, next, fract(look.x) < .25 ? smoothstep(${NEAR - 11}., ${NEAR - 7}., far) : 1.);
      vec3 world = plant.xyz;
      world.xz += (vec2(eye.y, -eye.x) * (look.y * x)) * plant.w + eye * (.2 * float(PART));
      world.y += (up * (1. + 2. * cell.w) - cell.w) * plant.w;
      world += sway(plant.xyz, plant.w, up, 0.);
      // the light and the air are the same for the whole plant.
      Air air = airTo(plant.xyz + vec3(0., .5 * plant.w, 0.));
      vec3 green = own(plant.xyz) * air.through;
      vSky = vec4(green * around(plant.xyz, eye), look.z);
      vSun = green * sunlight * (strong * cloudReach(plant.xyz));
      vAdded = air.added;
      bool drawn = PART < 1 || (vSecond.w > .999 && far < ${CORE}.);
      gl_Position = drawn && vSecond.w > 0. ? projectionMatrix * viewMatrix * vec4(world, 1.) : vec4(2., 2., 2., 1.);
    }`,
  fragmentShader: `
    ${common}
    uniform sampler2D sheet, shine;
    varying vec3 vAt;
    flat varying vec4 vSky, vFirst, vSecond;
    flat varying vec3 vSun, vAdded;
    void main() {
      vec2 size = vFirst.zw, texel = size * vec2(textureSize(sheet, 0)), dx = dFdx(vAt.xy) * texel, dy = dFdy(vAt.xy) * texel;
      float level = .5 * log2(max(dot(dx, dx), dot(dy, dy))) + lodShift;
      vec2 at = vFirst.xy + vec2(clamp(vAt.x, 0., 1.), 1. - vAt.y) * size, to = vSecond.xy + vec2(clamp(vAt.z, 0., 1.), 1. - vAt.y) * size;
      vec4 c = textureLod(sheet, at, level);
      if (vSecond.z > 0.) c = mix(c, textureLod(sheet, to, level), vSecond.z);
      #ifndef FULL
        // a small picture of a thin plant loses its outline, so give it back. where the leaves take over, it shrinks from its edge.
        if (c.a * (1. + max(0., level) * .3) < mix(1.02, .5, vSecond.w)) discard;
      #endif
      float lit = textureLod(shine, at, level).r;
      if (vSecond.z > 0.) lit = mix(lit, textureLod(shine, to, level).r, vSecond.z);
      float reach = smoothstep(vSky.w - .08, vSky.w + .08, vAt.y + step(vSky.w, 0.));
      gl_FragColor = vec4(toned(c.rgb) * (vSky.rgb * (.5 + .5 * reach) + vSun * (lit * lit * reach)) + vAdded, 1.);
      #include <colorspace_fragment>
    }`,
};

const leafy = {
  vertexShader: `
    ${common}
    attribute vec4 plant;
    attribute vec3 look;
    attribute vec4 how;
    uniform vec2 drawn;
    uniform vec3 warm;
    varying vec3 vCoord;
    varying vec4 vGlow;
    flat varying vec3 vAdded;
    void main() {
      vec3 p = position * 2.048;
      // turn the plant from the sun of its pictures to the sun of the circuit.
      vec2 s = normalize(sun.xz), across = vec2(-s.y, s.x);
      p.xz = s * dot(p.xz, drawn) + across * dot(p.xz, vec2(-drawn.y, drawn.x)) * look.y;
      vec3 world = plant.xyz + p * plant.w;
      world += sway(plant.xyz, plant.w, max(p.y, 0.), how.w);
      vCoord = vec3(uv * 2.0079, how.x * 255.);
      float reach = smoothstep(look.z - .08, look.z + .08, p.y + step(look.z, 0.));
      float far = distance(cameraPosition.xz, plant.xz);
      vec3 glow = around(plant.xyz, normalize(cameraPosition.xz - plant.xz)) * (how.y * 2.55 * (.5 + .5 * reach)) + sunlight * mix(vec3(1.), warm, how.w) * (how.z * 5.1 * reach * cloudReach(plant.xyz));
      Air air = airTo(plant.xyz + vec3(0., .5 * plant.w, 0.));
      vGlow = vec4(own(plant.xyz) * glow * air.through, 1. - smoothstep(${NEAR - 7}., ${NEAR}., far));
      vAdded = air.added;
      gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
    }`,
  fragmentShader: `
    ${common}
    precision highp sampler2DArray;
    uniform sampler2DArray leaves;
    varying vec3 vCoord;
    varying vec4 vGlow;
    flat varying vec3 vAdded;
    void main() {
      vec4 c = texture(leaves, vCoord, lodShift);
      vec2 dx = dFdx(vCoord.xy), dy = dFdy(vCoord.xy);
      float small = max(0., .5 * log2(max(dot(dx, dx), dot(dy, dy)) * float(textureSize(leaves, 0).x * textureSize(leaves, 0).x)));
      float cover = c.a * (1. + small * .3);
      // the leaves grow in while the picture still stands.
      if (cover < mix(1.02, .36, vGlow.w)) discard;
      gl_FragColor = vec4(toned(c.rgb) * vGlow.rgb + vAdded, 1.);
      #include <colorspace_fragment>
    }`,
};

// what has holes is shaded wherever nothing stands before it yet. so it waits for everything solid.
function ragged(geometry, material, order) {
  return Object.assign(new T.Mesh(geometry, material), { renderOrder: order });
}

// `sees` tells whether an eye on a stretch of road sees a plant. without it every plant is always there.
// `tone` is the green of the place: how much red, green and blue its leaves keep of the pictures.
export async function flora(scene, set, plants, turn, sees, tone) {
  const names = Object.keys(set.kinds);
  const [sheet, shine] = await Promise.all([
    picture(set.sheet, T.RGBAFormat, T.SRGBColorSpace),
    picture(set.shine, T.RedFormat, T.NoColorSpace),
  ]);
  // one row for each kind: eight views, the size of a picture, the levels of the outer and of the inner strip, and for
  // each view where these two begin and end.
  const wide = 43,
    rows = new Float32Array(names.length * wide * 4);
  names.forEach((name, i) => {
    const { views, cell, strips } = set.kinds[name];
    [...views, cell, ...strips].forEach((row, k) => rows.set(row, (i * wide + k) * 4));
  });
  const kinds = new T.DataTexture(rows, wide, names.length, T.RGBAFormat, T.FloatType);
  kinds.needsUpdate = true;
  const bearing = T.MathUtils.degToRad(set.bearing);
  const uniforms = {
    ...light,
    ...wind,
    kinds: { value: kinds },
    sheet: { value: sheet },
    shine: { value: shine },
    strong: { value: set.sun },
    leaves: {
      value: layers(new URL("leaves.webp", set.folder).href, set.leaf, set.layers, T.SRGBColorSpace),
    },
    drawn: { value: new T.Vector2(Math.sin(bearing), -Math.cos(bearing)) },
    warm: { value: new T.Vector3(...set.warm) },
    through: { value: new T.Vector3(...set.through) },
  };
  const own = { ...(set.greens && { GREENS: set.greens }), ...(tone && { TONE: `vec3(${tone.map((v) => v.toFixed(3))})` }) };
  const material = (shader, defines) => new T.ShaderMaterial({ ...shader, uniforms, defines: { ...defines, ...own }, side: T.DoubleSide });
  const solid = material(card, { FULL: 1 }),
    edges = material(card),
    twigs = material(leafy);

  const blocks = new Map();
  for (const [i, row] of plants.entries()) {
    if (i % 2048 === 0) await turn();
    const key = Math.floor(row[0] / BLOCK) * 4096 + Math.floor(row[2] / BLOCK);
    if (!blocks.has(key)) blocks.set(key, []);
    blocks.get(key).push(i);
  }
  // from here on all plants are one long list, block after block. a list for each of them would fill the page.
  const all = new Float32Array(plants.length * ROW),
    seat = new Uint32Array(plants.length);
  let next = 0;
  for (const block of blocks.values())
    for (const i of block) {
      if (next % 4096 === 0) await turn();
      all.set(plants[i], next * ROW);
      seat[i] = next++;
    }
  // those of each kind that get leaves beside the road.
  const close = names.map(() => []);
  for (const [i, row] of plants.entries()) if (set.kinds[names[row[4]]]?.near) close[row[4]].push(seat[i]);
  // the strip that every plant of a block repeats. a corner is only its number.
  const numbers = new T.BufferAttribute(
    new Float32Array(24).map((_, i) => (i % 3 ? 0 : i / 3)),
    3,
  );
  const strip = new T.BufferAttribute(new Uint16Array([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4, 4, 5, 7, 4, 7, 6]), 1);
  // the two attributes of a plant: where it stands with its height, and how it looks.
  const places = (geometry, room) =>
    [
      ["plant", 4],
      ["look", 3],
    ].map(([name, size]) => {
      const part = new T.InstancedBufferAttribute(new Float32Array(room * size), size);
      geometry.setAttribute(name, part.setUsage(T.DynamicDrawUsage));
      return part;
    });
  const put = ([plant, look], i, n) => {
    for (let k = 0; k < 4; k++) plant.array[n * 4 + k] = all[i * ROW + k];
    for (let k = 0; k < 3; k++) look.array[n * 3 + k] = all[i * ROW + k + 4];
  };
  const upload = (parts, geometry, count) => {
    geometry.instanceCount = count;
    if (!count) return;
    for (const part of parts) {
      part.addUpdateRange(0, count * part.itemSize);
      part.needsUpdate = true;
    }
  };
  // hills and forests hide most of the plants. each stretch of road knows the ones that it can see, and what cannot be
  // seen is not drawn.
  const fill = ({ first, count, parts, geometry, edge }, stretch) => {
    let n = 0;
    for (let i = first; i < first + count; i++)
      if (stretch === undefined || sees(all[i * ROW + 7], stretch)) put(parts, i, n++);
    upload(parts, geometry, n);
    edge.visible = n > 0;
  };
  const groves = [];
  let first = 0;
  for (const block of blocks.values()) {
    await turn();
    const geometry = new T.InstancedBufferGeometry().setIndex(strip);
    geometry.setAttribute("position", numbers);
    const count = block.length,
      parts = places(geometry, count);
    const box = new T.Box3(),
      spot = new T.Vector3();
    for (const i of block) {
      const [x, y, z, height] = plants[i];
      const half = height * 0.6;
      box.expandByPoint(spot.set(x - half, y, z - half));
      box.expandByPoint(spot.set(x + half, y + height, z + half));
    }
    geometry.boundingSphere = box.getBoundingSphere(new T.Sphere());
    const grove = { first, count, parts, geometry, box };
    first += count;
    grove.core = new T.Mesh(geometry, solid);
    grove.edge = ragged(geometry, edges, 0.5);
    // where a stretch of road knows what it sees, the first look fills them.
    if (sees) geometry.instanceCount = 0;
    else fill(grove);
    scene.add(grove.core, grove.edge);
    groves.push(grove);
  }

  // the leaves of each kind, drawn for the plants around the eye.
  const store = new T.InterleavedBuffer(new Int16Array(set.leaves), 6),
    bytes = new T.InterleavedBuffer(new Uint8Array(set.leaves), 12);
  const corners = {
    position: new T.InterleavedBufferAttribute(store, 3, 0, true),
    uv: new T.InterleavedBufferAttribute(bytes, 2, 6, true),
    how: new T.InterleavedBufferAttribute(bytes, 4, 8, true),
  };
  const stands = [];
  for (const [kind, mine] of close.entries()) {
    if (!mine.length) continue;
    await turn();
    const [first, count] = set.kinds[names[kind]].near;
    const geometry = new T.InstancedBufferGeometry();
    for (const [name, part] of Object.entries(corners)) geometry.setAttribute(name, part);
    // all kinds share their corners, and these plants stand around the eye. nobody needs a size.
    geometry.boundingSphere = new T.Sphere();
    const index = new Uint16Array(count * 6);
    for (let q = 0; q < count; q++)
      [0, 1, 2, 0, 2, 3].forEach((c, k) => (index[q * 6 + k] = (first + q) * 4 + c));
    geometry.setIndex(new T.BufferAttribute(index, 1));
    const room = Math.min(mine.length, 64),
      parts = places(geometry, room);
    geometry.instanceCount = 0;
    // the leaves hide much of what stands behind them, so they go first.
    const mesh = ragged(geometry, twigs, 0.3);
    mesh.frustumCulled = false;
    // without plants it stays hidden. an empty one would still ask for its shader, and the page would wait for that.
    mesh.visible = false;
    scene.add(mesh);
    stands.push({ mine, room, parts, geometry, mesh });
  }

  let x = Infinity,
    z = Infinity,
    shown = null,
    waiting = [];
  const last = new T.Vector3(Infinity, 0, 0);
  return (eye, stretch) => {
    if (!eye) return;
    const way = last.distanceTo(eye);
    last.copy(eye);
    if (sees && stretch !== shown) {
      // a stretch also knows what its neighbours see, so on the way there is time. after a jump there is none.
      const near = Math.abs(stretch - shown) === 1;
      waiting = [...groves];
      shown = stretch;
      if (!near) for (const grove of waiting.splice(0)) fill(grove, shown);
    }
    // how many depends on the way and not on the pictures, so a slow device at full speed is ready in time too.
    for (const grove of waiting.splice(0, Math.ceil((groves.length * way) / SOON))) fill(grove, shown);
    if (Math.hypot(eye.x - x, eye.z - z) < AGAIN) return;
    ({ x, z } = eye);
    for (const { core, geometry, box } of groves) core.visible = geometry.instanceCount > 0 && box.distanceToPoint(eye) < CORE;
    for (const { mine, room, parts, geometry, mesh } of stands) {
      let n = 0;
      for (let k = 0; k < mine.length && n < room; k++) {
        const i = mine[k],
          east = all[i * ROW] - x,
          south = all[i * ROW + 2] - z;
        if (east * east + south * south < (NEAR + AGAIN) ** 2) put(parts, i, n++);
      }
      upload(parts, geometry, n);
      mesh.visible = n > 0;
    }
  };
}
