import * as T from "./three.js";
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
const BLOCK = 160; // metres. the camera skips a block that it does not see. a small garden has larger ones.
const NEAR = 48; // from here to the eye a plant has leaves.
const FAR = 150; // a block that is farther away draws each plant from one side only.
const AGAIN = 5; // choose the near plants again after so many metres.

export async function loadFlora(folder) {
  const get = async (name, how) => (await fetch(new URL(name, folder)))[how]();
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
  // the picture has the light of the open sky. the sun comes on top.
  const vec3 OPEN = vec3(0., .25, 0.);
  // no two trees of a kind have the same green.
  vec3 own(vec3 root) { return mix(vec3(1.14, 1.02, .8), vec3(.84, .94, 1.06), fract(root.x * .371 + root.z * .713)); }
  // the top of a tree moves by a seventieth of its height, and loose leaves shake.
  vec3 sway(vec3 root, float height, float up, float loose) {
    float phase = root.x * .7 + root.z;
    // grass is soft, wood is stiff.
    vec2 lean = bend(root.xz, up * height, height * mix(.8, 7., smoothstep(.6, 4., height)), phase);
    float shake = loose * sin(flutter * 5.3 + phase * 40. + up * 9.) * height * up * .0025;
    return vec3(lean.x + shake, shake, lean.y);
  }`;

const card = {
  vertexShader: `
    ${common}
    uniform sampler2D kinds;
    uniform float strong;
    attribute vec4 plant;
    attribute vec3 look;
    varying vec4 vAt;
    flat varying vec3 vSky, vSun, vAdded;
    flat varying vec4 vCells, vHow;
    void main() {
      int kind = int(look.x);
      vec4 cell = texelFetch(kinds, ivec2(8, kind), 0);
      vec2 corner = texelFetch(kinds, ivec2(9 + int(position.x), kind), 0).xy;
      vec2 eye = cameraPosition.xz - plant.xz;
      float far = length(eye);
      eye /= max(far, .01);
      vec2 s = normalize(sun.xz);
      // which two of the eight sides the eye sees.
      float side = atan(dot(eye, vec2(-s.y, s.x)), dot(eye, s)) / .7853982 * look.y;
      // grass beside the road shows any side, takes its light from the ground, and is gone before its rows end.
      bool low = look.z < 0.;
      if (low) side -= look.z;
      float tall = low ? plant.w * smoothstep(110., 80., far) : plant.w;
      float first = floor(side);
      float blend = far > ${FAR}. ? step(.5, side - first) : smoothstep(.3, .7, side - first);
      if (blend == 1.) { first += 1.; blend = 0.; }
      vec4 a = texelFetch(kinds, ivec2(int(mod(first, 8.)), kind), 0);
      vec4 b = texelFetch(kinds, ivec2(int(mod(first + 1., 8.)), kind), 0);
      float x = corner.x * cell.z + mix(a.z * a.w, b.z * b.w, blend);
      vec3 world = vec3(plant.x, plant.y, plant.z);
      vec2 right = vec2(eye.y, -eye.x) * look.y;
      world.xz += right * x * tall;
      world.y += (corner.y * (1. + 2. * cell.w) - cell.w) * tall;
      world += sway(plant.xyz, tall, max(corner.y, 0.), 0.);
      vAt = vec4(vec2(x * a.w - a.z, x * b.w - b.z) / (2. * cell.z) + .5, corner.y, blend).xzyw;
      vCells = vec4(a.xy, b.xy);
      // close to the eye the leaves take over.
      vHow = vec4(cell.xy, look.z, fract(look.x) < .25 ? smoothstep(${NEAR - 11}., ${NEAR - 7}., far) : 1.);
      // the light and the air are the same for the whole plant.
      Air air = airTo(plant.xyz + vec3(0., .5 * plant.w, 0.));
      vec3 green = own(plant.xyz) * air.through;
      vSky = green * ambient(OPEN);
      vSun = green * sunlight * (strong * (low ? sunReach(plant.xyz) : cloudReach(plant.xyz)));
      vAdded = air.added;
      gl_Position = vHow.w > 0. ? projectionMatrix * viewMatrix * vec4(world, 1.) : vec4(2., 2., 2., 1.);
    }`,
  fragmentShader: `
    ${common}
    uniform sampler2D sheet, shine;
    varying vec4 vAt;
    flat varying vec3 vSky, vSun, vAdded;
    flat varying vec4 vCells, vHow;
    void main() {
      vec2 size = vHow.xy, texel = size * vec2(textureSize(sheet, 0)), dx = dFdx(vAt.xy) * texel, dy = dFdy(vAt.xy) * texel;
      float level = .5 * log2(max(dot(dx, dx), dot(dy, dy))) + lodShift, down = clamp(1. - vAt.y, 0., 1.);
      vec2 at = vCells.xy + vec2(clamp(vAt.x, 0., 1.), down) * size, to = vCells.zw + vec2(clamp(vAt.z, 0., 1.), down) * size;
      vec4 c = textureLod(sheet, at, level);
      if (vAt.w > 0.) c = mix(c, textureLod(sheet, to, level), vAt.w);
      // a small picture of a thin plant loses its outline, so give it back. where the leaves take over, it shrinks from its edge.
      if (c.a * (1. + max(0., level) * .3) < mix(1.02, .5, vHow.w)) discard;
      float lit = textureLod(shine, at, level).r;
      if (vAt.w > 0.) lit = mix(lit, textureLod(shine, to, level).r, vAt.w);
      float reach = smoothstep(vHow.z - .08, vHow.z + .08, vAt.y + step(vHow.z, 0.));
      gl_FragColor = vec4(c.rgb * (vSky * (.5 + .5 * reach) + vSun * (lit * lit * reach)) + vAdded, 1.);
      #include <colorspace_fragment>
    }`,
};

// a plant that is further away shows one of its sides. first come the parts that are full of leaves, as solid shapes.
// the graphics card draws of those only what the eye can see, and they spare it most of the ragged edges behind them.
const distant = {
  vertexShader: `
    ${common}
    uniform sampler2D kinds;
    uniform float strong;
    attribute vec4 plant;
    attribute vec3 look;
    varying vec3 vAt;
    flat varying vec4 vSky;
    flat varying vec3 vSun, vAdded;
    void main() {
      int kind = int(look.x);
      vec4 cell = texelFetch(kinds, ivec2(8, kind), 0);
      vec2 eye = normalize(cameraPosition.xz - plant.xz), s = normalize(sun.xz);
      int side = int(mod(floor(atan(dot(eye, vec2(-s.y, s.x)), dot(eye, s)) / .7853982 * look.y + .5), 8.));
      vec4 a = texelFetch(kinds, ivec2(side, kind), 0);
      vec3 world = plant.xyz;
      #ifdef FULL
        vec2 corner = texelFetch(kinds, ivec2(21 + side * 8 + int(position.x), kind), 0).xy;
        float x = (corner.x * cell.z + a.z) * a.w;
        world.xz += eye * .2;
      #else
        vec2 corner = texelFetch(kinds, ivec2(17 + int(position.x), kind), 0).xy;
        float x = corner.x * cell.z + a.z * a.w;
      #endif
      world.xz += vec2(eye.y, -eye.x) * look.y * x * plant.w;
      world.y += (corner.y * (1. + 2. * cell.w) - cell.w) * plant.w;
      world += sway(plant.xyz, plant.w, max(corner.y, 0.), 0.);
      vAt = vec3(a.xy + vec2((x * a.w - a.z) / (2. * cell.z) + .5, 1. - corner.y) * cell.xy, corner.y);
      Air air = airTo(plant.xyz + vec3(0., .5 * plant.w, 0.));
      vec3 green = own(plant.xyz) * air.through;
      vSky = vec4(green * ambient(OPEN), look.z);
      vSun = green * sunlight * (strong * cloudReach(plant.xyz));
      vAdded = air.added;
      gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
    }`,
  fragmentShader: `
    ${common}
    uniform sampler2D sheet, shine;
    varying vec3 vAt;
    flat varying vec4 vSky;
    flat varying vec3 vSun, vAdded;
    void main() {
      vec2 texel = vec2(textureSize(sheet, 0)), dx = dFdx(vAt.xy) * texel, dy = dFdy(vAt.xy) * texel;
      float level = .5 * log2(max(dot(dx, dx), dot(dy, dy))) + lodShift;
      vec4 c = textureLod(sheet, vAt.xy, level);
      #ifndef FULL
        if (c.a * (1. + max(0., level) * .3) < .5) discard;
      #endif
      float lit = textureLod(shine, vAt.xy, level).r, reach = smoothstep(vSky.w - .08, vSky.w + .08, vAt.z + step(vSky.w, 0.));
      gl_FragColor = vec4(c.rgb * (vSky.rgb * (.5 + .5 * reach) + vSun * (lit * lit * reach)) + vAdded, 1.);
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
      vec3 glow = ambient(OPEN) * (how.y * 2.55 * (.5 + .5 * reach)) + sunlight * mix(vec3(1.), warm, how.w) * (how.z * 5.1 * reach * cloudReach(plant.xyz));
      Air air = airTo(plant.xyz + vec3(0., .5 * plant.w, 0.));
      vGlow = vec4(own(plant.xyz) * glow * air.through, smoothstep(${NEAR}., ${NEAR - 7}., far));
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
      gl_FragColor = vec4(c.rgb * vGlow.rgb + vAdded, 1.);
      #include <colorspace_fragment>
    }`,
};

// the narrowest shape with a level foot and a level top around the eight corners of a picture.
function slim(hull) {
  const heights = hull.map(([, y]) => y),
    low = Math.min(...heights),
    high = Math.max(...heights);
  let best = [1, 1];
  for (let top = 0; top < 1; top += 0.02) {
    let foot = 0;
    for (const [x, y] of hull) {
      const up = (y - low) / (high - low);
      if (up < 1) foot = Math.max(foot, (Math.abs(x) - top * up) / (1 - up));
      else if (Math.abs(x) > top) foot = 2;
    }
    if (foot <= 1 && foot + top < best[0] + best[1]) best = [foot, top];
  }
  const [foot, top] = best;
  return [
    [-foot, low],
    [foot, low],
    [top, high],
    [-top, high],
  ];
}

// `low`: small plants that stand only around the eye. `fill(eye, put)` puts them in their places and counts them.
export async function flora(scene, set, plants, turn, low) {
  const names = Object.keys(set.kinds);
  const [sheet, shine] = await Promise.all([
    picture(set.sheet, T.RGBAFormat, T.SRGBColorSpace),
    picture(set.shine, T.RedFormat, T.NoColorSpace),
  ]);
  // one row for each kind: eight views, the size of the picture, eight corners around it and four for afar. then for
  // each view the eight corners of the part that is full of leaves.
  const wide = 85,
    rows = new Float32Array(names.length * wide * 4);
  names.forEach((name, i) => {
    const { views, cell, hull, core } = set.kinds[name];
    [...views, cell, ...hull, ...slim(hull), ...core.flat()].forEach((row, k) =>
      rows.set(row, (i * wide + k) * 4),
    );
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
  };
  const material = (shader, defines) =>
    new T.ShaderMaterial({ ...shader, uniforms, defines, side: T.DoubleSide });
  const cards = material(card),
    edges = material(distant),
    full = material(distant, { FULL: 1 }),
    twigs = material(leafy);

  // the plants of each block, and those of each kind that get leaves beside the road.
  const size = plants.length < 4000 ? BLOCK * 2 : BLOCK,
    blocks = new Map(),
    close = names.map(() => []);
  for (const [i, row] of plants.entries()) {
    if (i % 2048 === 0) await turn();
    const key = Math.floor(row[0] / size) * 4096 + Math.floor(row[2] / size);
    if (!blocks.has(key)) blocks.set(key, []);
    blocks.get(key).push(row);
    if (set.kinds[names[row[4]]]?.near) close[row[4]].push(row);
  }
  // the shapes that every plant of a block repeats. a corner is only its number.
  const numbers = new T.BufferAttribute(
    new Float32Array(24).map((_, i) => (i % 3 ? 0 : i / 3)),
    3,
  );
  const faces = (list) => new T.BufferAttribute(new Uint16Array(list), 1);
  const fan = faces([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7]),
    pair = faces([0, 1, 2, 0, 2, 3]),
    strip = faces([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4, 4, 5, 7, 4, 7, 6]);
  // the two attributes of a plant: where it stands with its height, and how it looks.
  const places = (geometry, room) =>
    [
      ["plant", 4],
      ["look", 3],
    ].map(([name, size]) => {
      const part = new T.InstancedBufferAttribute(new Float32Array(room * size), size);
      geometry.setAttribute(name, part);
      return part;
    });
  const put = ([plant, look], row, n) => {
    for (let k = 0; k < 4; k++) plant.array[n * 4 + k] = row[k];
    for (let k = 0; k < 3; k++) look.array[n * 3 + k] = row[k + 4];
  };
  const woods = [];
  for (const block of blocks.values()) {
    await turn();
    const geometry = new T.InstancedBufferGeometry();
    geometry.setAttribute("position", numbers);
    const parts = places(geometry, block.length);
    const box = new T.Box3(),
      spot = new T.Vector3();
    for (const [i, row] of block.entries()) {
      put(parts, row, i);
      const [x, y, z, height] = row,
        half = height * 0.6;
      box.expandByPoint(spot.set(x - half, y, z - half));
      box.expandByPoint(spot.set(x + half, y + height, z + half));
    }
    geometry.instanceCount = block.length;
    geometry.boundingBox = box;
    geometry.boundingSphere = box.getBoundingSphere(new T.Sphere());
    // three meshes with the same plants: one for near, and two for afar.
    const [close, solid, afar] = [
      [fan, cards],
      [strip, full],
      [pair, edges],
    ].map(([index, look]) => {
      const mesh = new T.Mesh(Object.assign(new T.InstancedBufferGeometry(), geometry).setIndex(index), look);
      scene.add(mesh);
      return mesh;
    });
    woods.push({ box, close, solid, afar });
  }

  // plants that come and go with the eye.
  const around = [];
  function follow(geometry, look, { room, fill }) {
    const parts = places(geometry, room);
    for (const part of parts) part.setUsage(T.DynamicDrawUsage);
    geometry.instanceCount = 0;
    const mesh = new T.Mesh(geometry, look);
    mesh.frustumCulled = false;
    scene.add(mesh);
    around.push({ geometry, parts, fill });
    return mesh;
  }
  if (low) {
    const geometry = new T.InstancedBufferGeometry();
    geometry.setAttribute("position", numbers);
    follow(geometry.setIndex(fan), cards, low);
  }

  // the leaves of each kind, drawn for the plants around the eye.
  const store = new T.InterleavedBuffer(new Int16Array(set.leaves), 6),
    bytes = new T.InterleavedBuffer(new Uint8Array(set.leaves), 12);
  const corners = {
    position: new T.InterleavedBufferAttribute(store, 3, 0, true),
    uv: new T.InterleavedBufferAttribute(bytes, 2, 6, true),
    how: new T.InterleavedBufferAttribute(bytes, 4, 8, true),
  };
  for (const [kind, mine] of close.entries()) {
    if (!mine.length) continue;
    await turn();
    const [first, count] = set.kinds[names[kind]].near;
    const geometry = new T.InstancedBufferGeometry();
    for (const [name, part] of Object.entries(corners)) geometry.setAttribute(name, part);
    const index = new Uint16Array(count * 6);
    for (let q = 0; q < count; q++)
      [0, 1, 2, 0, 2, 3].forEach((c, k) => (index[q * 6 + k] = (first + q) * 4 + c));
    geometry.setIndex(new T.BufferAttribute(index, 1));
    const room = Math.min(mine.length, 64);
    const fill = (eye, put) => {
      let n = 0;
      for (const row of mine)
        if (n < room && Math.hypot(row[0] - eye.x, row[2] - eye.z) < NEAR + AGAIN) put(row, n++);
      return n;
    };
    // the leaves hide much of what stands behind them, so they go first.
    follow(geometry, twigs, { room, fill }).renderOrder = -1;
  }

  let x = Infinity,
    z = Infinity;
  return (eye) => {
    if (!eye || Math.hypot(eye.x - x, eye.z - z) < AGAIN) return;
    ({ x, z } = eye);
    for (const { box, close, solid, afar } of woods) {
      solid.visible = afar.visible = box.distanceToPoint(eye) > FAR;
      close.visible = !afar.visible;
    }
    for (const { geometry, parts, fill } of around) {
      geometry.instanceCount = fill(eye, (row, n) => put(parts, row, n));
      for (const part of parts) part.needsUpdate = true;
    }
  };
}
