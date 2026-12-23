import * as T from "./three.js";
import { light } from "./light.js";
import { layers } from "./layers.js";

// the plants of a circuit. tools/flora drew each kind from eight sides in the sun
// of that circuit. from afar a plant is its picture on one card. beside the road
// it is a trunk and a few hundred leaves that carry their own light.
//
// a plant is a row: [x, foot, z, height, kind, turn, lit]. a turn of minus one
// mirrors the plant across the line to the sun, so its light stays right. below
// `lit`, a share of its height, something else keeps the sun and half of the sky
// away. half a kind more, and the plant stays a picture also beside the road.
const BLOCK = 160; // metres. the camera skips a block that it does not see.
const NEAR = 58; // from here to the eye a plant has leaves.
const AGAIN = 5; // choose the near plants again after so many metres.

// one breeze for all plants: metres that the top of a ten metre tree moves, and seconds.
export const breeze = { wind: { value: 0.07 }, clock: { value: 0 } };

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
  uniform float wind, clock;
  // the picture has the light of the open sky. the sun comes on top.
  const vec3 OPEN = vec3(0., .25, 0.);
  // a pattern to change from one picture to another without a jump.
  #ifdef gl_FragDepthEXT
    float grain() { return .02 + .96 * fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(.06711, .00584)))); }
  #endif
  // no two trees of a kind have the same green.
  vec3 own(vec3 root) { return mix(vec3(1.14, 1.02, .8), vec3(.84, .94, 1.06), fract(root.x * .371 + root.z * .713)); }
  vec3 sway(vec3 root, float height, float up, float loose) {
    float s = root.x * .13 + root.z * .09;
    vec2 gust = vec2(sin(clock * 1.1 + s) + .5 * sin(clock * 2.7 + s * 3.), .6 * cos(clock * .9 + s * 1.7));
    float flutter = loose * sin(clock * 5.3 + s * 40. + up * 9.);
    return vec3(gust.x + flutter * .6, flutter * .5, gust.y) * (wind * height * .1 * up * up);
  }`;

const card = {
  vertexShader: `
    ${common}
    uniform sampler2D kinds;
    uniform float strong;
    attribute vec4 plant;
    attribute vec3 look;
    varying vec4 vAt;
    varying vec3 vThrough, vAdded;
    flat varying vec3 vSky, vSun;
    flat varying vec4 vCells;
    flat varying vec4 vHow;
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
      float first = floor(side);
      float blend = far > 320. ? step(.5, side - first) : smoothstep(.3, .7, side - first);
      vec4 a = texelFetch(kinds, ivec2(int(mod(first, 8.)), kind), 0);
      vec4 b = texelFetch(kinds, ivec2(int(mod(first + 1., 8.)), kind), 0);
      float x = corner.x * cell.z + mix(a.z * a.w, b.z * b.w, blend);
      vec3 world = vec3(plant.x, plant.y, plant.z);
      vec2 right = vec2(eye.y, -eye.x) * look.y;
      world.xz += right * x * plant.w;
      world.y += (corner.y * (1. + 2. * cell.w) - cell.w) * plant.w;
      world += sway(plant.xyz, plant.w, max(corner.y, 0.), 0.);
      vAt = vec4(vec2(x * a.w - a.z, x * b.w - b.z) / (2. * cell.z) + .5, corner.y, blend).xzyw;
      vCells = vec4(a.xy, b.xy);
      // close to the eye the leaves take over.
      vHow = vec4(cell.xy, look.z, fract(look.x) < .25 ? smoothstep(${NEAR - 11}., ${NEAR - 7}., far) : 1.);
      Air air = airTo(world);
      vThrough = air.through;
      vAdded = air.added;
      vSky = own(plant.xyz) * ambient(OPEN);
      vSun = own(plant.xyz) * sunlight * (strong * cloudReach(plant.xyz));
      gl_Position = vHow.w > 0. ? projectionMatrix * viewMatrix * vec4(world, 1.) : vec4(2., 2., 2., 1.);
    }`,
  fragmentShader: `
    ${common}
    uniform sampler2D sheet, shine;
    varying vec4 vAt;
    varying vec3 vThrough, vAdded;
    flat varying vec3 vSky, vSun;
    flat varying vec4 vCells;
    flat varying vec4 vHow;
    void main() {
      vec2 size = vHow.xy;
      float down = clamp(1. - vAt.y, 0., 1.);
      vec2 at = vCells.xy + vec2(clamp(vAt.x, 0., 1.), down) * size, dx = dFdx(vAt.xy) * size, dy = dFdy(vAt.xy) * size;
      vec4 c = textureGrad(sheet, at, dx, dy);
      float lit = textureGrad(shine, at, dx, dy).r;
      if (vAt.w > 0.) {
        vec2 to = vCells.zw + vec2(clamp(vAt.z, 0., 1.), down) * size;
        c = mix(c, textureGrad(sheet, to, dx, dy), vAt.w);
        lit = mix(lit, textureGrad(shine, to, dx, dy).r, vAt.w);
      }
      // a small picture of a thin plant loses its outline, so give it back.
      vec2 texel = vec2(textureSize(sheet, 0));
      float small = max(0., .5 * log2(max(dot(dx * texel, dx * texel), dot(dy * texel, dy * texel))));
      float cover = c.a * (1. + small * .3);
      if (cover < .5 || vHow.w < grain()) discard;
      float reach = smoothstep(vHow.z - .08, vHow.z + .08, vAt.y + step(vHow.z, 0.));
      vec3 glow = vSky * (.5 + .5 * reach) + vSun * (lit * lit * reach);
      gl_FragColor = vec4(c.rgb * glow * vThrough + vAdded, 1.);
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
    varying vec3 vWorld;
    void main() {
      vec3 p = position * 2.048;
      // turn the plant from the sun of its pictures to the sun of the circuit.
      vec2 s = normalize(sun.xz), across = vec2(-s.y, s.x);
      p.xz = s * dot(p.xz, drawn) + across * dot(p.xz, vec2(-drawn.y, drawn.x)) * look.y;
      vec3 world = plant.xyz + p * plant.w;
      world += sway(plant.xyz, plant.w, max(p.y, 0.), how.w);
      vWorld = world;
      vCoord = vec3(uv * 2.0079, how.x * 255.);
      float reach = smoothstep(look.z - .08, look.z + .08, p.y + step(look.z, 0.));
      float far = distance(cameraPosition.xz, plant.xz);
      vec3 glow = ambient(OPEN) * (how.y * 2.55 * (.5 + .5 * reach)) + sunlight * mix(vec3(1.), warm, how.w) * (how.z * 5.1 * reach * cloudReach(plant.xyz));
      vGlow = vec4(own(plant.xyz) * glow, smoothstep(${NEAR}., ${NEAR - 7}., far));
      gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
    }`,
  fragmentShader: `
    ${common}
    precision highp sampler2DArray;
    uniform sampler2DArray leaves;
    varying vec3 vCoord;
    varying vec4 vGlow;
    varying vec3 vWorld;
    void main() {
      vec4 c = texture(leaves, vCoord);
      vec2 dx = dFdx(vCoord.xy), dy = dFdy(vCoord.xy);
      float small = max(0., .5 * log2(max(dot(dx, dx), dot(dy, dy)) * float(textureSize(leaves, 0).x * textureSize(leaves, 0).x)));
      float cover = c.a * (1. + small * .3);
      if (cover < .36 || vGlow.w < grain()) discard;
      gl_FragColor = vec4(air(c.rgb * vGlow.rgb, vWorld), 1.);
      #include <colorspace_fragment>
    }`,
};

export async function flora(scene, set, plants, turn) {
  const names = Object.keys(set.kinds);
  const [sheet, shine] = await Promise.all([
    picture(set.sheet, T.RGBAFormat, T.SRGBColorSpace),
    picture(set.shine, T.RedFormat, T.NoColorSpace),
  ]);
  // one row for each kind: eight views, the size of the picture, and eight corners around it.
  const rows = new Float32Array(names.length * 17 * 4);
  names.forEach((name, i) => {
    const { views, cell, hull } = set.kinds[name];
    [...views, cell, ...hull.map(([x, y]) => [x, y, 0, 0])].forEach((row, k) =>
      rows.set(row, (i * 17 + k) * 4),
    );
  });
  const kinds = new T.DataTexture(rows, 17, names.length, T.RGBAFormat, T.FloatType);
  kinds.needsUpdate = true;
  const bearing = T.MathUtils.degToRad(set.bearing);
  const uniforms = {
    ...light,
    ...breeze,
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
  const material = (shader) => new T.ShaderMaterial({ ...shader, uniforms, side: T.DoubleSide });
  const cards = material(card),
    twigs = material(leafy);

  // the plants of each block, and those of each kind that get leaves beside the road.
  const blocks = new Map(),
    close = names.map(() => []);
  for (const [i, row] of plants.entries()) {
    if (i % 2048 === 0) await turn();
    const key = Math.floor(row[0] / BLOCK) * 4096 + Math.floor(row[2] / BLOCK);
    if (!blocks.has(key)) blocks.set(key, []);
    blocks.get(key).push(row);
    if (set.kinds[names[row[4]]]?.near) close[row[4]].push(row);
  }
  const shape = new T.BufferAttribute(
    new Float32Array(24).map((_, i) => (i % 3 ? 0 : i / 3)),
    3,
  );
  const fan = new T.BufferAttribute(
    new Uint16Array([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7]),
    1,
  );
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
  for (const block of blocks.values()) {
    await turn();
    const geometry = new T.InstancedBufferGeometry();
    geometry.setAttribute("position", shape);
    geometry.setIndex(fan);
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
    scene.add(new T.Mesh(geometry, cards));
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
    const index = new Uint16Array(count * 6);
    for (let q = 0; q < count; q++)
      [0, 1, 2, 0, 2, 3].forEach((c, k) => (index[q * 6 + k] = (first + q) * 4 + c));
    geometry.setIndex(new T.BufferAttribute(index, 1));
    const room = Math.min(mine.length, 64),
      parts = places(geometry, room);
    for (const part of parts) part.setUsage(T.DynamicDrawUsage);
    geometry.instanceCount = 0;
    const mesh = new T.Mesh(geometry, twigs);
    mesh.frustumCulled = false;
    // the leaves hide much of what stands behind them, so they go first.
    mesh.renderOrder = -1;
    scene.add(mesh);
    stands.push({ mine, room, parts, geometry });
  }

  let x = Infinity,
    z = Infinity;
  return (seconds, eye) => {
    breeze.clock.value = seconds;
    if (!eye || Math.hypot(eye.x - x, eye.z - z) < AGAIN) return;
    ({ x, z } = eye);
    for (const { mine, room, parts, geometry } of stands) {
      let n = 0;
      for (const row of mine)
        if (n < room && Math.hypot(row[0] - x, row[2] - z) < NEAR + AGAIN) put(parts, row, n++);
      geometry.instanceCount = n;
      if (n) for (const part of parts) part.needsUpdate = true;
    }
  };
}
