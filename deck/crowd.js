import * as T from "./three.js";
import { light } from "./light.js";

// the people who watch: they stand, cheer, sit and walk beside every circuit.
// tools/crowd made twelve bodies with few triangles, thirty movements and one
// picture of skin and grey cloth. near the eye a person is a moving body that turns
// its head to follow the cars. further away it is a picture of the same body from
// the nearest of eight sides. the graphics card draws these pictures once, at the start.
//
// a person is a row: [x, foot, z, facing, kind, sun, sky, walk].
// - facing is a bearing in radians: zero looks north (-z), a quarter turn looks east.
// - kind is a number out of set.stand, set.cheer, set.sit or set.walk. somebody who
//   sits has the feet at `foot` and the hips half a metre above it.
// - sun is the share of the sun at that place, or -1 to ask the shade picture of the
//   circuit. sky is the share of the open sky: about 0.4 under the roof of a stand.
// - walk is how many metres somebody of set.walk goes ahead before they come back.
const NEAR = 38; // metres. from here to the eye a person is a body.
const MANY = 96; // bodies at one time.
const SIDES = 8;
const [WIDE, HIGH, ROW] = [44, 88, 20]; // the size of one picture, and pictures in a row.
const TOPS = [0xe9e6dc, 0xf3f1ea, 0x9fbfd9, 0xd8482f, 0xe8b23a, 0x24344f, 0x7fae98, 0xe7b7a5, 0xf0dfb8, 0x4d7fa8, 0xb9c4c9, 0x8f3b35];
const LOWS = [0x3d5478, 0x7b93b1, 0xc9b48d, 0xe4e0d4, 0x272d3a, 0x8b8468];

let asked;
export const loadCrowd = () => (asked ??= load());

async function load() {
  const at = (name) => new URL(`crowd/${name}`, import.meta.url).href;
  const [table, raw, skin] = await Promise.all([
    fetch(at("people.json")).then((answer) => answer.json()),
    fetch(at("people.bin")).then((answer) => answer.arrayBuffer()),
    new T.ImageBitmapLoader()
      .setOptions({ premultiplyAlpha: "none", colorSpaceConversion: "none" })
      .loadAsync(at("people.webp")),
  ]);
  const { kinds, points, faces, frames, bones, corners } = table;
  const point = new Uint32Array(raw, 0, points * 4);
  const face = new Uint16Array(raw, points * 16, faces * 3);
  const poses = new Int16Array(raw, points * 16 + faces * 6, frames * bones * 8);
  const open = new Uint8Array(raw, points * 16 + faces * 6 + poses.byteLength);

  // one row for each kind, with a point for every corner of its triangles.
  const row = 2048;
  const all = new Uint32Array(kinds.length * row * 4);
  const short = new Int16Array(all.buffer);
  const byte = new Uint8Array(all.buffer);
  kinds.forEach(({ body, extra, brim, open: first }, kind) => {
    let to = kind * row, shade = first;
    for (const part of extra ? [body, extra] : [body]) {
      const [from, count, start, many] = part;
      for (let i = start * 3; i < (start + many) * 3; i++, to++) {
        for (let k = 0; k < 4; k++) all[to * 4 + k] = point[(from + face[i]) * 4 + k];
        byte[to * 16 + 15] = open[shade + face[i]];
        // hair stays under a hat.
        if (!brim || part === extra || short[to * 8 + 1] < brim[0] * 16000) continue;
        short[to * 8] *= 0.84;
        short[to * 8 + 2] = brim[1] * 16000 + (short[to * 8 + 2] - brim[1] * 16000) * 0.84;
      }
      shade += count;
    }
  });
  const data = (values, width, height, type) => {
    const map = new T.DataTexture(values, width, height, T.RGBAIntegerFormat, type);
    map.needsUpdate = true;
    return map;
  };
  const picture = new T.Texture(skin);
  Object.assign(picture, { flipY: false, colorSpace: T.SRGBColorSpace, anisotropy: 2, needsUpdate: true });
  const flat = kinds.flatMap((k) => [
    [k.first, k.frames, k.rate, k.speed],
    [k.wide, k.high, k.ahead, k.waist],
    [...k.neck, k.group === "walk" ? 0.5 : 1, 0],
  ]);
  const set = {
    kinds,
    corners,
    uniforms: {
      ...light,
      points: { value: data(all, row, kinds.length, T.UnsignedIntType) },
      poses: { value: data(poses, bones * 2, frames, T.ShortType) },
      kinds: { value: flat.map((v) => new T.Vector4(...v)) },
      skin: { value: picture },
      clock: { value: 0 },
    },
  };
  for (const group of ["stand", "cheer", "sit", "walk"])
    set[group] = kinds.flatMap((k, i) => (k.group === group ? i : []));
  return set;
}

const list = (colours) => colours.map((c) => `vec3(${new T.Color(c).toArray().map((v) => v.toFixed(3))})`).join();

const shared = (count) => `
  precision highp usampler2D;
  precision highp isampler2D;
  uniform vec4 kinds[${count * 3}];
  uniform float clock;
  const float PI = 3.14159265;`;

// somebody who walks goes ahead, turns round and comes back.
const going = `
  attribute vec4 place, who;
  vec4 standing(float speed, float seed) {
    if (who.w <= 0.) return place;
    float d = mod(clock * speed + seed * 2. * who.w, 2. * who.w), along = who.w - abs(d - who.w);
    float turn = place.w + PI * (smoothstep(who.w - .5, who.w + .5, d) + smoothstep(2. * who.w - 1., 2. * who.w, d));
    return vec4(place.xyz + vec3(sin(place.w), 0., -cos(place.w)) * along, turn);
  }
  float seedOf(vec3 p) { return fract(sin(dot(p.xz, vec2(12.9898, 78.233))) * 43758.5453); }`;

// a corner of a body. the axes: x to their left hand, y up, z ahead.
const body = `
  uniform usampler2D points;
  uniform isampler2D poses;
  vec3 turned(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
  vec3 at, way;
  vec2 coord;
  float open, rest;
  void person(int kind, float time, float look) {
    uvec4 c = texelFetch(points, ivec2(gl_VertexID, kind), 0);
    vec4 move = kinds[kind * 3], neck = kinds[kind * 3 + 2];
    vec3 p = vec3(ivec3(c.x << 16, c.x, c.y << 16) >> 16) / 16000.;
    vec2 f = vec2(ivec2(c.y << 8, c.y) >> 24) / 127.;
    vec3 n = vec3(f, 1. - abs(f.x) - abs(f.y));
    if (n.z < 0.) n.xy = (1. - abs(n.yx)) * vec2(n.x < 0. ? -1. : 1., n.y < 0. ? -1. : 1.);
    coord = vec2(c.z & 65535u, c.z >> 16) / 65535.;
    open = float(c.w >> 24) / 255.;
    rest = p.y;
    // the head follows what drives past.
    float a = look * neck.z * smoothstep(neck.x - .03, neck.x + .09, p.y) * step(abs(p.x), .2);
    mat2 yaw = mat2(cos(a), -sin(a), sin(a), cos(a));
    p.xz = yaw * (p.xz - vec2(0., neck.y)) + vec2(0., neck.y);
    n.xz = yaw * n.xz;
    // a walk goes round. every other movement swings there and back.
    float span = move.y - 1., s = time * move.z;
    float t = move.w > 0. ? mod(s, move.y) : span * (.5 - .5 * cos(s / span * PI));
    int from = int(move.x), one = min(int(t), int(span)), two = int(mod(float(one) + 1., move.y));
    if (move.w <= 0.) two = min(one + 1, int(span));
    at = way = vec3(0.);
    float share = float((c.w >> 16) & 255u) / 255.;
    for (int i = 0; i < 2; i++) {
      int bone = int((c.w >> uint(i * 8)) & 255u) * 2;
      vec4 q = vec4(texelFetch(poses, ivec2(bone, from + one), 0)), r = vec4(texelFetch(poses, ivec2(bone, from + two), 0));
      vec3 u = vec3(texelFetch(poses, ivec2(bone + 1, from + one), 0).xyz), v = vec3(texelFetch(poses, ivec2(bone + 1, from + two), 0).xyz);
      q = normalize(mix(q, dot(q, r) < 0. ? -r : r, fract(t)));
      float w = i == 0 ? share : 1. - share;
      at += w * (turned(q, p) + mix(u, v, fract(t)) / 8000.);
      way += w * turned(q, n);
    }
  }`;

// what somebody wears: grey cloth takes a colour above and another below the waist.
const clothes = `
  const vec3 TOPS[${TOPS.length}] = vec3[](${list(TOPS)});
  const vec3 LOWS[${LOWS.length}] = vec3[](${list(LOWS)});
  vec3 dressed(vec3 c, float top, float low, float seed) {
    float a = fract(seed * 7.31), b = fract(seed * 23.7), tone = max(0., fract(seed * 61.3) * 2.2 - 1.2);
    vec3 skin = c * mix(vec3(1.), vec3(.4, .31, .27), tone);
    return skin * (1. - top - low) + c * 2.5 * (TOPS[int(a * ${TOPS.length}.)] * top + LOWS[int(b * ${LOWS.length}.)] * low);
  }
  // light through hair and cloth at the edge that the low sun reaches from behind.
  vec3 shone(vec3 n, vec3 eye, float open, float reach, float sky) {
    float edge = pow(1. - clamp(dot(n, eye), 0., 1.), 3.) * max(-dot(eye, sun), 0.);
    return ambient(n) * open * sky + sunlight * (reach * (max(dot(n, sun), 0.) * smoothstep(0., .5, open) + .8 * edge));
  }
  // still while the camera stands, and different in each frame that looks between the pixels.
  float grain(float frame) { return fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * frame, vec2(.06711056, .00583715)))); }`;

const near = (count) => ({
  vertexShader: `
    ${shared(count)}
    #include <light>
    ${going}
    ${body}
    varying vec3 vWorld, vWay;
    varying vec4 vLook;
    flat varying vec4 vWho;
    void main() {
      int kind = int(who.x);
      float seed = seedOf(place.xyz);
      vec4 here = standing(kinds[kind * 3].w, seed);
      vec3 ahead = vec3(sin(here.w), 0., -cos(here.w)), left = vec3(-cos(here.w), 0., -sin(here.w));
      vec3 eye = cameraPosition - here.xyz;
      float side = atan(dot(eye, left), dot(eye, ahead));
      person(kind, clock + seed * 40., clamp(side, -1.15, 1.15) * smoothstep(2.7, 1.9, abs(side)));
      float grown = .95 + .1 * fract(seed * 13.7);
      vWorld = here.xyz + (left * at.x + vec3(0., at.y, 0.) + ahead * at.z) * grown;
      vWay = left * way.x + vec3(0., way.y, 0.) + ahead * way.z;
      vLook = vec4(coord, open, rest - kinds[kind * 3 + 1].w);
      float reach = who.y < 0. ? sunReach(here.xyz) : who.y * cloudReach(here.xyz);
      vWho = vec4(seed, reach, who.z, smoothstep(${NEAR - 3}., ${NEAR}., length(eye)));
      gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
    }`,
  fragmentShader: `
    #include <light>
    ${clothes}
    uniform sampler2D skin;
    varying vec3 vWorld, vWay;
    varying vec4 vLook;
    flat varying vec4 vWho;
    void main() {
      if (vWho.w > 0. && grain(projectionMatrix_) < vWho.w) discard;
      vec4 c = texture2D(skin, vLook.xy);
      float up = step(0., vLook.w);
      vec3 colour = dressed(c.rgb, c.a * up, c.a * (1. - up), vWho.x);
      colour *= shone(normalize(vWay), normalize(cameraPosition - vWorld), vLook.z, vWho.y, vWho.z);
      gl_FragColor = vec4(air(colour, vWorld), 1.);
      #include <colorspace_fragment>
    }`.replace("projectionMatrix_", "0."),
});

// where the picture of one side of one kind lies in the sheet.
const cells = (count) => {
  const rows = Math.ceil((count * SIDES) / ROW);
  return `
  const vec2 SHEET = vec2(${ROW}., ${rows}.);
  vec2 cellOf(int kind, int side) { int i = kind * ${SIDES} + side; return vec2(i % ${ROW}, i / ${ROW}); }`;
};

const far = (count) => ({
  vertexShader: `
    ${shared(count)}
    #include <light>
    ${going}
    ${cells(count)}
    varying vec3 vWorld;
    varying vec2 vAt;
    flat varying vec4 vWho, vCells, vTurn;
    flat varying vec3 vEye;
    void main() {
      int kind = int(who.x);
      vec4 size = kinds[kind * 3 + 1];
      float seed = seedOf(place.xyz);
      vec4 here = standing(kinds[kind * 3].w, seed);
      vec3 ahead = vec3(sin(here.w), 0., -cos(here.w)), left = vec3(-cos(here.w), 0., -sin(here.w));
      vec3 middle = here.xyz + ahead * size.z;
      vec3 eye = cameraPosition - middle;
      float far = length(eye.xz);
      vec3 to = vec3(eye.x, 0., eye.z) / max(far, .01), right = vec3(to.z, 0., -to.x);
      float side = mod(atan(dot(to, left), dot(to, ahead)) / (2. * PI) * ${SIDES}. + ${SIDES}., ${SIDES}.);
      int one = int(side), two = (one + 1) % ${SIDES};
      vCells = vec4(cellOf(kind, one), cellOf(kind, two));
      // the side that the eye sees more of. between two sides the pixels mix both.
      vTurn = vec4(smoothstep(.38, .62, fract(side)), float(one) * PI / ${SIDES / 2}., float(two) * PI / ${SIDES / 2}., here.w);
      float grown = .95 + .1 * fract(seed * 13.7), away = smoothstep(${NEAR - 3}., ${NEAR}., length(cameraPosition - here.xyz));
      // from far away a crowd is never quite still.
      float sway = sin(clock * (1.1 + seed) + seed * 40.) * .012;
      vWorld = middle + (right * (position.x * size.x + position.y * sway) + vec3(0., position.y * size.y, 0.)) * grown;
      vAt = vec2(position.x * .5 + .5, position.y);
      float reach = who.y < 0. ? sunReach(here.xyz) : who.y * cloudReach(here.xyz);
      vWho = vec4(seed, reach, who.z, away);
      vEye = normalize(cameraPosition - vWorld);
      gl_Position = away > 0. ? projectionMatrix * viewMatrix * vec4(vWorld, 1.) : vec4(2., 2., 2., 1.);
    }`,
  fragmentShader: `
    #include <light>
    ${clothes}
    ${cells(count)}
    uniform sampler2D colours, ways;
    varying vec3 vWorld;
    varying vec2 vAt;
    flat varying vec4 vWho, vCells, vTurn;
    flat varying vec3 vEye;
    void main() {
      float dice = grain(0.);
      if (dice >= vWho.w) discard;
      bool other = fract(dice * 7.7) < vTurn.x;
      vec2 cell = other ? vCells.zw : vCells.xy;
      float turn = other ? vTurn.z : vTurn.y;
      vec2 pixels = vAt * vec2(${WIDE}., ${HIGH}.), dx = dFdx(pixels), dy = dFdy(pixels);
      float level = clamp(.5 * log2(max(dot(dx, dx), dot(dy, dy))), 0., 3.);
      vec2 edge = exp2(level) * .5 / vec2(${WIDE}., ${HIGH}.);
      vec2 at = (cell + clamp(vAt, edge, 1. - edge)) / SHEET;
      vec4 c = textureLod(colours, at, level);
      if (c.a < .45) discard;
      vec4 w = textureLod(ways, at, level) / c.a;
      c.rgb /= c.a;
      // the way that the cloth looks: across, up and towards the eye.
      vec3 n = vec3(w.xy * 2. - 1., 0.);
      n.z = sqrt(max(1. - dot(n.xy, n.xy), .05));
      float a = vTurn.w, s = sin(turn), k = cos(turn);
      vec3 local = vec3(k * n.x + s * n.z, n.y, k * n.z - s * n.x);
      vec3 world = vec3(-cos(a) * local.x + sin(a) * local.z, local.y, -sin(a) * local.x - cos(a) * local.z);
      vec3 colour = dressed(c.rgb * c.rgb, clamp(w.z, 0., 1.), clamp(w.w, 0., 1.), vWho.x);
      colour *= shone(normalize(world), vEye, 1., vWho.y, vWho.z);
      gl_FragColor = vec4(air(colour, vWorld), 1.);
      #include <colorspace_fragment>
    }`,
});

// each kind from eight sides, in two pictures: the colour in open shade with its
// outline, and the way of the surface with the two marks for cloth.
function views(set) {
  const count = set.kinds.length;
  const target = new T.WebGLRenderTarget(ROW * WIDE, Math.ceil((count * SIDES) / ROW) * HIGH, {
    count: 2,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute("which", new T.InstancedBufferAttribute(new Float32Array(count * SIDES).map((_, i) => i), 1));
  geometry.setDrawRange(0, set.corners);
  geometry.instanceCount = count * SIDES;
  const material = new T.ShaderMaterial({
    glslVersion: T.GLSL3,
    uniforms: set.uniforms,
    vertexShader: `
      ${shared(count)}
      ${body}
      ${cells(count)}
      in float which;
      out vec4 vLook;
      out vec3 vWay;
      void main() {
        int kind = int(which) / ${SIDES}, side = int(which) % ${SIDES};
        person(kind, 0., 0.);
        vec4 size = kinds[kind * 3 + 1];
        float a = float(side) * PI / ${SIDES / 2}.;
        vec3 right = vec3(cos(a), 0., -sin(a)), to = vec3(sin(a), 0., cos(a));
        at.z -= size.z;
        vec2 spot = vec2(dot(at, right) / size.x * .5 + .5, at.y / size.y);
        vLook = vec4(coord, open, rest - size.w);
        vWay = vec3(dot(way, right), way.y, dot(way, to));
        gl_Position = vec4((cellOf(kind, side) + spot) / SHEET * 2. - 1., -dot(at, to) * .5, 1.);
        // corners that no triangle needs lie outside of every picture.
        if (gl_VertexID >= CORNERS) gl_Position = vec4(2., 2., 2., 1.);
      }`.replace("CORNERS", set.corners),
    fragmentShader: `
      uniform sampler2D skin;
      in vec4 vLook;
      in vec3 vWay;
      layout(location = 0) out vec4 colours;
      layout(location = 1) out vec4 ways;
      void main() {
        vec4 c = texture(skin, vLook.xy);
        float up = step(0., vLook.w);
        colours = vec4(sqrt(c.rgb * vLook.z), 1.);
        ways = vec4(normalize(vWay).xy * .5 + .5, c.a * up, c.a * (1. - up));
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return {
    textures: target.textures,
    draw(renderer) {
      const before = renderer.getRenderTarget(), clear = renderer.getClearColor(new T.Color()), alpha = renderer.getClearAlpha();
      renderer.setRenderTarget(target);
      renderer.setClearColor(0, 0);
      renderer.clear();
      renderer.render(mesh, new T.Camera());
      renderer.setRenderTarget(before);
      renderer.setClearColor(clear, alpha);
      geometry.dispose();
      material.dispose();
    },
  };
}

export function crowd(scene, set, people) {
  const count = set.kinds.length;
  const fresh = !set.views;
  set.views ??= views(set);
  const uniforms = { ...set.uniforms, colours: { value: set.views.textures[0] }, ways: { value: set.views.textures[1] } };
  const rows = people.map((p) => [...p, ...[-1, 1, 0].slice(p.length - 5)]);

  const cards = new T.InstancedBufferGeometry();
  cards.setAttribute("position", new T.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  cards.setIndex([0, 1, 2, 0, 2, 3]);
  cards.setAttribute("place", new T.InstancedBufferAttribute(new Float32Array(rows.flatMap((p) => p.slice(0, 4))), 4));
  cards.setAttribute("who", new T.InstancedBufferAttribute(new Float32Array(rows.flatMap((p) => p.slice(4, 8))), 4));
  cards.instanceCount = rows.length;
  const box = new T.Box3();
  for (const [x, y, z, , , , , walk] of rows)
    box.expandByPoint(new T.Vector3(x - walk - 1, y, z - walk - 1)).expandByPoint(new T.Vector3(x + walk + 1, y + 2.5, z + walk + 1));
  cards.boundingBox = box;
  cards.boundingSphere = box.getBoundingSphere(new T.Sphere());
  const all = new T.Mesh(cards, new T.ShaderMaterial({ ...far(count), uniforms, side: T.DoubleSide }));
  if (fresh)
    all.onBeforeRender = (renderer) => {
      all.onBeforeRender = () => {};
      set.views.draw(renderer);
    };
  all.frustumCulled = false;
  scene.add(all);

  const bodies = new T.InstancedBufferGeometry();
  const room = Math.min(MANY, rows.length);
  const place = new T.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(T.DynamicDrawUsage);
  const who = new T.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(T.DynamicDrawUsage);
  bodies.setAttribute("place", place).setAttribute("who", who);
  bodies.setDrawRange(0, set.corners);
  bodies.instanceCount = 0;
  const close = new T.Mesh(bodies, new T.ShaderMaterial({ ...near(count), uniforms }));
  close.frustumCulled = false;
  scene.add(close);

  let x = Infinity, z = Infinity, again = 0;
  return (seconds, eye) => {
    set.uniforms.clock.value = seconds;
    if (!eye || (Math.hypot(eye.x - x, eye.z - z) < 2 && Math.abs(seconds - again) < 1)) return;
    ({ x, z } = eye);
    again = seconds;
    let n = 0;
    for (const row of rows) {
      if (Math.hypot(row[0] - x, row[2] - z) > NEAR + 3 + row[7] * 2 || n === room) continue;
      place.array.set(row.slice(0, 4), n * 4);
      who.array.set(row.slice(4, 8), n++ * 4);
    }
    bodies.instanceCount = n;
    if (n) place.needsUpdate = who.needsUpdate = true;
  };
}
