import * as T from "./three.js";
import { bitmap, bring } from "./files.js";
import { light } from "./light.js";
import { wind } from "./wind.js";

// the people who watch: they stand, sit and walk beside every circuit, and they jump up and wave when a car comes.
// tools/crowd made twelve bodies with few triangles, their movements, and one picture of skin and grey cloth. near the
// eye a person is a moving body that turns its head to follow the cars. further away it is a picture of the same body
// from the nearest of eight sides. the graphics card draws these pictures once, at the start.
//
//   await portraits(warm.paint);                    once for each view, in deck/drive.js: the pictures from far away
//   const set = await loadCrowd();                  once for all circuits
//   const update = await crowd(scene, set, people, turn);
//   update(seconds, eye);                           in each frame
//
// a person is a row: [x, foot, z, facing, kind, sun, sky, walk].
// - facing is a bearing in radians: zero looks north (-z), a quarter turn looks east.
// - kind is a number out of set.stand, set.sit, set.walk, or set.fans, who wave a flag all the time. somebody who sits
//   has the feet at `foot`, the hips over x and z, and half a metre above it.
// - sun is the share of the sun at that place, or -1 to ask the shade picture of the circuit. only those who ask throw
//   a shadow on the ground. sky is the share of the open sky: about 0.4 under the roof of a stand.
// - walk is how many metres somebody of set.walk goes ahead before they come back.
const NEAR = 24; // metres. from here to the eye a person is a body, and a picture has a pixel for each pixel of the screen.
const MANY = 48; // but no more than this many.
const SHADE = 75; // metres. further away nobody sees a shadow of a person.
const BLOCK = 400; // metres. the people of one block are one draw call, and one more for their shadows when the eye is near.
const SIDES = 8;
const [WIDE, HIGH, ROW] = [36, 88, 24]; // the size of one picture, and pictures in a row.
const TOPS = [0xe9e6dc, 0xf3f1ea, 0x9fbfd9, 0xd8482f, 0xe8b23a, 0x24344f, 0x7fae98, 0xe7b7a5, 0xf0dfb8, 0x4d7fa8, 0xb9c4c9, 0x8f3b35];
const LOWS = [0x3d5478, 0x7b93b1, 0xc9b48d, 0xe4e0d4, 0x272d3a, 0x8b8468];

let asked;
export function loadCrowd() {
  if (!asked) {
    const task = load();
    asked = task;
    task.catch(() => { if (asked === task) asked = undefined; });
  }
  return asked;
}

async function fetchOk(url) {
  const answer = await bring(url);
  if (!answer.ok) throw Error(`crowd asset ${url} returned ${answer.status}`);
  return answer;
}

async function load() {
  const at = (name) => new URL(`crowd/${name}`, import.meta.url).href;
  const [table, raw, skin] = await Promise.all([
    fetchOk(at("people.json")).then((answer) => answer.json()),
    fetchOk(at("people.bin")).then((answer) => answer.arrayBuffer()),
    bitmap(at("people.webp"), { premultiplyAlpha: "none", colorSpaceConversion: "none" }),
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
    [...k.neck, k.group === "walk" ? 0.5 : 1, k.up],
  ]);
  const set = {
    kinds,
    corners,
    uniforms: {
      ...light,
      ...wind,
      points: { value: data(all, row, kinds.length, T.UnsignedIntType) },
      poses: { value: data(poses, bones * 2, frames, T.ShortType) },
      kinds: { value: flat.map((v) => new T.Vector4(...v)) },
      skin: { value: picture },
    },
  };
  for (const group of ["stand", "sit", "walk"]) set[group] = kinds.flatMap((k, i) => (k.group === group ? i : []));
  set.fans = kinds.flatMap((k, i) => (k.group === "cheer" && !kinds.some(({ up }) => up === i) ? i : []));
  // these come last in the table. from far away they change between two pictures.
  set.lively = kinds.findIndex((k) => k.group === "cheer");
  return set;
}

const list = (colours) => colours.map((c) => `vec3(${new T.Color(c).toArray().map((v) => v.toFixed(3))})`).join();

const shared = (count) => `
  precision highp usampler2D;
  precision highp isampler2D;
  uniform vec4 kinds[${count * 3}];
  uniform float clock;
  uniform vec3 chosen;
  const float PI = 3.14159265;`;

// where somebody is now, and what they do there.
const going = `
  #include <wind>
  attribute vec4 place, who;
  uniform float eager;
  float seedOf(vec3 p) { return fract(sin(dot(p.xz, vec2(12.9898, 78.233))) * 43758.5453); }
  // somebody who walks goes ahead, turns round and comes back.
  vec4 standing(float speed, float seed) {
    if (who.w <= 0.) return place;
    float d = mod(clock * speed + seed * 2. * who.w, 2. * who.w), along = who.w - abs(d - who.w);
    float turn = place.w + PI * (smoothstep(who.w - .5, who.w + .5, d) + smoothstep(2. * who.w - 1., 2. * who.w, d));
    return vec4(place.xyz + vec3(sin(place.w), 0., -cos(place.w)) * along, turn);
  }
  // from two seconds before a car comes until it has gone they are on their feet and wave, but only this share of them.
  float thrilled(int kind, float seed) {
    if (kinds[kind * 3 + 2].w < 0. || seed > eager) return 0.;
    // they do not all get up at the same moment.
    seed /= eager;
    float up = 0.;
    for (int i = 0; i < ${wind.windCars.value.length}; i++) {
      float speed = length(windCars[i].zw);
      vec2 away = place.xz - windCars[i].xy;
      float far = length(away);
      if (speed < 4. || far > 220.) continue;
      // seconds until the car is here. below zero it has passed.
      float when = dot(away, windCars[i].zw) / (speed * speed);
      up = max(up, (1. - smoothstep(1.2 + seed, 2. + 1.6 * seed, when)) * smoothstep(-3.4 + seed, -2.2 + seed, when) * (1. - smoothstep(130., 220., far)));
    }
    return up;
  }
  // a body or a picture: never both, and never none.
  bool close() { return distance(place.xz + vec2(sin(place.w), -cos(place.w)) * who.w * .5, chosen.xy) < chosen.z; }`;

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
  uniform vec3 tops[${TOPS.length}];
  const vec3 LOWS[${LOWS.length}] = vec3[](${list(LOWS)});
  vec3 dressed(vec3 c, float top, float low, float seed) {
    float a = fract(seed * 7.31), b = fract(seed * 23.7), tone = max(0., fract(seed * 61.3) * 2.2 - 1.2);
    vec3 skin = c * mix(vec3(1.), vec3(.4, .31, .27), tone);
    return skin * (1. - top - low) + c * 2.5 * (tops[int(a * ${TOPS.length}.)] * top + LOWS[int(b * ${LOWS.length}.)] * low);
  }
  // light through hair and cloth at the edge that the low sun reaches from behind.
  vec3 shone(vec3 n, vec3 eye, float open, float reach, float sky) {
    float edge = pow(1. - clamp(dot(n, eye), 0., 1.), 3.) * max(-dot(eye, sun), 0.);
    return ambient(n) * open * sky + sunlight * (reach * (max(dot(n, sun), 0.) * smoothstep(0., .5, open) + .8 * edge));
  }
`;

const near = (count) => ({
  vertexShader: `
    ${shared(count)}
    #include <light>
    ${going}
    ${body}
    varying vec3 vWorld, vWay;
    varying vec4 vLook;
    flat varying vec3 vWho;
    void main() {
      int kind = int(who.x);
      float seed = seedOf(place.xyz);
      vec4 here = standing(kinds[kind * 3].w, seed);
      // a body beside or behind the eye has thousands of corners that nobody sees.
      vec4 spot = projectionMatrix * viewMatrix * vec4(here.xyz + vec3(0., 1., 0.), 1.);
      if (abs(spot.x) > spot.w + 1.4 * length(vec2(projectionMatrix[0][0], 1.))) {
        gl_Position = vec4(2., 2., 2., 1.);
        return;
      }
      float up = thrilled(kind, seed);
      vec3 ahead = vec3(sin(here.w), 0., -cos(here.w)), left = vec3(-cos(here.w), 0., -sin(here.w));
      vec3 eye = cameraPosition - here.xyz;
      float side = atan(dot(eye, left), dot(eye, ahead));
      float look = clamp(side, -1.15, 1.15) * (1. - smoothstep(1.9, 2.7, abs(side))), time = clock + seed * 40.;
      person(kind, time, look);
      if (up > 0.) {
        vec3 a = at, b = way;
        int other = int(kinds[kind * 3 + 2].w);
        person(other, time, look);
        // who gets up steps out of the seat.
        if (kinds[kind * 3 + 1].y < 1.6) at.z += .26;
        at = mix(a, at, up);
        way = mix(b, way, up);
      }
      float grown = .95 + .1 * fract(seed * 13.7);
      vWorld = here.xyz + (left * at.x + vec3(0., at.y, 0.) + ahead * at.z) * grown;
      vWay = left * way.x + vec3(0., way.y, 0.) + ahead * way.z;
      vLook = vec4(coord, open, rest - kinds[kind * 3 + 1].w);
      float reach = who.y < 0. ? sunReach(here.xyz) : who.y * cloudReach(here.xyz);
      vWho = vec3(seed, reach, who.z);
      gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
    }`,
  fragmentShader: `
    #include <light>
    ${clothes}
    uniform sampler2D skin;
    varying vec3 vWorld, vWay;
    varying vec4 vLook;
    flat varying vec3 vWho;
    void main() {
      vec4 c = texture2D(skin, vLook.xy);
      float up = step(0., vLook.w);
      vec3 colour = dressed(c.rgb, c.a * up, c.a * (1. - up), vWho.x);
      colour *= shone(normalize(vWay), normalize(cameraPosition - vWorld), vLook.z, vWho.y, vWho.z);
      gl_FragColor = vec4(air(colour, vWorld), 1.);
      #include <colorspace_fragment>
    }`,
});

// where the picture of one side of one kind lies in the sheet. the lively ones have a second set behind the others.
const pictures = ({ kinds, lively }) => 2 * kinds.length - lively;
const cells = (set) => {
  const rows = Math.ceil((pictures(set) * SIDES) / ROW);
  return `
  const vec2 SHEET = vec2(${ROW}., ${rows}.);
  vec2 cellOf(int kind, int side) { int i = kind * ${SIDES} + side; return vec2(i % ${ROW}, i / ${ROW}); }`;
};

const far = (set) => ({
  vertexShader: `
    ${shared(set.kinds.length)}
    #include <light>
    ${going}
    ${cells(set)}
    varying vec2 vAt;
    flat varying vec4 vCells, vTurn;
    flat varying vec3 vWho, vEye, vThrough, vAdded;
    void main() {
      int kind = int(who.x);
      float seed = seedOf(place.xyz);
      vec4 here = standing(kinds[kind * 3].w, seed);
      vec3 ahead = vec3(sin(here.w), 0., -cos(here.w)), left = vec3(-cos(here.w), 0., -sin(here.w));
      if (thrilled(kind, seed) > .5) {
        if (kinds[kind * 3 + 1].y < 1.6) here.xyz += ahead * .26;
        kind = int(kinds[kind * 3 + 2].w);
      }
      vec4 size = kinds[kind * 3 + 1], move = kinds[kind * 3];
      vec3 middle = here.xyz + ahead * size.z;
      vec3 eye = cameraPosition - middle;
      vec3 to = vec3(eye.x, 0., eye.z) / max(length(eye.xz), .01), right = vec3(to.z, 0., -to.x);
      float side = mod(atan(dot(to, left), dot(to, ahead)) / (2. * PI) * ${SIDES}. + ${SIDES}., ${SIDES}.);
      int one = int(side), two = (one + 1) % ${SIDES};
      // a hand goes up and down, a step goes left and right.
      int sheet = kind;
      if (kind >= ${set.lively} && fract(clock * move.z / (move.w > 0. ? move.y : 2. * move.y) + seed * 9.) > .5) sheet += ${set.kinds.length - set.lively};
      vCells = vec4(cellOf(sheet, one), cellOf(sheet, two));
      // the side that the eye sees more of. between two sides the pixels mix both, where somebody is near enough to see it.
      vTurn = vec4(length(eye) < 90. ? smoothstep(.38, .62, fract(side)) : step(.5, fract(side)), float(one) * PI / ${SIDES / 2}., float(two) * PI / ${SIDES / 2}., here.w);
      float grown = .95 + .1 * fract(seed * 13.7);
      vec3 world = middle + (right * (position.x * size.x) + vec3(0., position.y * size.y, 0.)) * grown;
      vAt = vec2(position.x * .5 + .5, position.y);
      Air air = airTo(middle);
      vThrough = air.through;
      vAdded = air.added;
      float reach = who.y < 0. ? sunReach(here.xyz) : who.y * cloudReach(here.xyz);
      vWho = vec3(seed, reach, who.z);
      vEye = normalize(eye);
      gl_Position = close() ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(world, 1.);
    }`,
  fragmentShader: `
    #include <light>
    ${clothes}
    ${cells(set)}
    uniform sampler2D colours, ways;
    varying vec2 vAt;
    flat varying vec4 vCells, vTurn;
    flat varying vec3 vWho, vEye, vThrough, vAdded;
    vec4 w = vec4(0.);
    vec3 n = vec3(0.);
    void add(vec2 cell, float turn, float part, float level, vec2 at, float full) {
      vec4 b = textureLod(ways, (cell + at) / SHEET, level);
      w += b * part;
      // the way that the cloth looks: across, up and towards the eye.
      vec3 v = vec3(b.xy / max(full, .01) * 2. - 1., 0.);
      v.z = sqrt(max(1. - dot(v.xy, v.xy), .05));
      float s = sin(turn), k = cos(turn);
      n += part * vec3(k * v.x + s * v.z, v.y, k * v.z - s * v.x);
    }
    void main() {
      vec2 pixels = vAt * vec2(${WIDE}., ${HIGH}.), dx = dFdx(pixels), dy = dFdy(pixels);
      float level = clamp(.5 * log2(max(dot(dx, dx), dot(dy, dy))) + lodShift, 0., 3.);
      vec2 edge = exp2(level) * .5 / vec2(${WIDE}., ${HIGH}.), at = clamp(vAt, edge, 1. - edge);
      vec4 one = vec4(0.), two = vec4(0.);
      if (vTurn.x < 1.) one = textureLod(colours, (vCells.xy + at) / SHEET, level);
      if (vTurn.x > 0.) two = textureLod(colours, (vCells.zw + at) / SHEET, level);
      vec4 c = mix(one, two, vTurn.x);
      if (c.a < .45) discard;
      if (vTurn.x < 1.) add(vCells.xy, vTurn.y, 1. - vTurn.x, level, at, one.a);
      if (vTurn.x > 0.) add(vCells.zw, vTurn.z, vTurn.x, level, at, two.a);
      c.rgb /= c.a;
      w /= c.a;
      float a = vTurn.w;
      vec3 world = vec3(-cos(a) * n.x + sin(a) * n.z, n.y, -sin(a) * n.x - cos(a) * n.z);
      vec3 colour = dressed(c.rgb * c.rgb, clamp(w.z, 0., 1.), clamp(w.w, 0., 1.), vWho.x);
      colour *= shone(normalize(world), vEye, 1., vWho.y, vWho.z);
      gl_FragColor = vec4(colour * vThrough + vAdded, 1.);
      #include <colorspace_fragment>
    }`,
});

// the long shadow of the evening: the picture of somebody from the side of the sun, laid on the ground.
const shade = (set) => ({
  vertexShader: `
    ${shared(set.kinds.length)}
    #include <light>
    ${going}
    ${cells(set)}
    varying vec2 vAt;
    flat varying float vDeep;
    void main() {
      int kind = int(who.x);
      float seed = seedOf(place.xyz);
      vec4 here = standing(kinds[kind * 3].w, seed);
      vec3 ahead = vec3(sin(here.w), 0., -cos(here.w)), left = vec3(-cos(here.w), 0., -sin(here.w));
      if (thrilled(kind, seed) > .5) kind = int(kinds[kind * 3 + 2].w);
      vec4 size = kinds[kind * 3 + 1];
      vec2 to = normalize(sun.xz);
      float side = mod(atan(dot(to, left.xz), dot(to, ahead.xz)) / (2. * PI) * ${SIDES}. + ${SIDES}.5, ${SIDES}.);
      float grown = .95 + .1 * fract(seed * 13.7), far = distance(cameraPosition.xz, here.xz);
      vec3 world = here.xyz + ahead * size.z + vec3(to.y, 0., -to.x) * (position.x * size.x * grown);
      world.xz -= to * (position.y * size.y * grown * length(sun.xz) / sun.y);
      world.y += .035;
      vAt = (cellOf(kind, int(side)) + vec2(position.x * .5 + .5, position.y)) / SHEET;
      vDeep = who.y < 0. ? .6 * sunReach(here.xyz) * (1. - smoothstep(${SHADE - 30}., ${SHADE}., far)) : 0.;
      gl_Position = vDeep > .01 ? projectionMatrix * viewMatrix * vec4(world, 1.) : vec4(2., 2., 2., 1.);
    }`,
  fragmentShader: `
    uniform sampler2D colours;
    varying vec2 vAt;
    flat varying float vDeep;
    void main() { gl_FragColor = vec4(0., 0., 0., texture2D(colours, vAt).a * vDeep); }`,
});

// each kind from eight sides, in two pictures: the colour in open shade with its
// outline, and the way of the surface with the two marks for cloth.
function views(set) {
  const count = set.kinds.length,
    all = pictures(set) * SIDES;
  const target = new T.WebGLRenderTarget(ROW * WIDE, Math.ceil(all / ROW) * HIGH, {
    count: 2,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  target.textures[1].type = T.UnsignedShort4444Type;
  const geometry = new T.InstancedBufferGeometry();
  // the first one is an empty sheet behind all the others.
  geometry.setAttribute("which", new T.InstancedBufferAttribute(new Float32Array(all + 1).map((_, i) => i - 1), 1));
  geometry.setDrawRange(0, set.corners);
  geometry.instanceCount = all + 1;
  const material = new T.ShaderMaterial({
    glslVersion: T.GLSL3,
    uniforms: set.uniforms,
    vertexShader: `
      ${shared(count)}
      ${body}
      ${cells(set)}
      in float which;
      out vec4 vLook;
      out vec3 vWay;
      flat out float vEmpty;
      void main() {
        vEmpty = step(which, -.5);
        if (vEmpty > 0.) {
          gl_Position = gl_VertexID > 2 ? vec4(2., 2., 2., 1.) : vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 1., 1.);
          #ifdef USE_REVERSED_DEPTH_BUFFER
            gl_Position.z = 0.;
          #endif
          return;
        }
        int kind = int(which) / ${SIDES}, side = int(which) % ${SIDES};
        // the second set: the hand at the other end of its way, or the other foot ahead.
        int sheet = kind;
        if (kind >= ${count}) kind -= ${count - set.lively};
        vec4 move = kinds[kind * 3];
        person(kind, sheet == kind ? 0. : (move.w > 0. ? .5 * move.y : move.y - 1.) / move.z, 0.);
        vec4 size = kinds[kind * 3 + 1];
        float a = float(side) * PI / ${SIDES / 2}.;
        vec3 right = vec3(cos(a), 0., -sin(a)), to = vec3(sin(a), 0., cos(a));
        at.z -= size.z;
        vec2 spot = vec2(dot(at, right) / size.x * .5 + .5, at.y / size.y);
        vLook = vec4(coord, open, rest - size.w);
        vWay = vec3(dot(way, right), way.y, dot(way, to));
        float near = dot(at, to);
        #ifdef USE_REVERSED_DEPTH_BUFFER
          near = .5 + .2 * near;
        #else
          near *= -.4;
        #endif
        gl_Position = vec4((cellOf(sheet, side) + spot) / SHEET * 2. - 1., near, 1.);
        // corners that no triangle needs lie outside of every picture.
        if (gl_VertexID >= CORNERS) gl_Position = vec4(2., 2., 2., 1.);
      }`.replace("CORNERS", set.corners),
    fragmentShader: `
      uniform sampler2D skin;
      in vec4 vLook;
      in vec3 vWay;
      flat in float vEmpty;
      layout(location = 0) out vec4 colours;
      layout(location = 1) out vec4 ways;
      void main() {
        if (vEmpty > 0.) {
          colours = ways = vec4(0.);
          return;
        }
        vec4 c = texture(skin, vLook.xy);
        float up = step(0., vLook.w);
        colours = vec4(sqrt(c.rgb * vLook.z), 1.);
        ways = vec4(normalize(vWay).xy * .5 + .5, c.a * up, c.a * (1. - up));
      }`,
  });
  return {
    textures: target.textures,
    async draw(paint) {
      await paint(material, target, undefined, geometry);
      geometry.dispose();
      material.dispose();
      // a circuit without people only keeps the two pictures. never dispose shared light textures.
      if (!set.busy) for (const key of ["points", "poses", "skin"]) set.uniforms[key]?.value?.dispose();
    },
  };
}

export async function portraits(paint) {
  const set = await loadCrowd();
  await (set.views ??= views(set)).draw(paint);
}

// tops: twelve colours for what they wear above the waist, when a place cheers in its own.
// eager: how many of them get up and wave when a car comes. the others stay as they are and watch.
export async function crowd(scene, set, people, turn, tops = TOPS, eager = 0.16) {
  set.busy = true;
  set.views ??= views(set);
  const uniforms = {
    ...set.uniforms,
    colours: { value: set.views.textures[0] },
    ways: { value: set.views.textures[1] },
    clock: { value: 0 },
    tops: { value: tops.map((colour) => new T.Color(colour)) },
    eager: { value: eager },
    // where the eye was when the bodies were chosen, and how far they reach from there.
    chosen: { value: new T.Vector3(Infinity, Infinity, 0) },
  };
  const blocks = new Map();
  for (const person of people) {
    const key = Math.floor(person[0] / BLOCK) * 65536 + Math.floor(person[2] / BLOCK);
    if (!blocks.has(key)) blocks.set(key, []);
    blocks.get(key).push(person);
  }
  await turn();
  const rows = [...blocks.values()].flat();
  // the eight numbers of each person, for those who come near: a place, the way they look, who they are, their share of
  // the sun and of the sky, and how far they walk.
  const usual = [0, 0, 0, 0, 0, -1, 1, 0],
    crew = new Float32Array(rows.length * 8);
  const spot = (i) => crew.subarray(i * 8, i * 8 + 4),
    looks = (i) => crew.subarray(i * 8 + 4, i * 8 + 8);

  // two triangles for each person, with their own corners: a graphics card is slow with thousands of tiny instances.
  const corner = new Int8Array(rows.length * 16),
    places = new Float32Array(rows.length * 16),
    whos = new Float32Array(rows.length * 16),
    index = new Uint32Array(rows.length * 6);
  const card = [0, 1, 2, 0, 2, 3];
  for (let i = 0; i < rows.length; i++) {
    if (i % 1000 === 0) await turn();
    const row = rows[i],
      own = i * 8;
    for (let n = 0; n < 8; n++) crew[own + n] = row[n] ?? usual[n];
    for (let k = 0; k < 4; k++) {
      const at = (i * 4 + k) * 4;
      corner[at] = k % 3 ? 1 : -1;
      corner[at + 1] = k > 1 ? 1 : 0;
      for (let n = 0; n < 4; n++) {
        places[at + n] = crew[own + n];
        whos[at + n] = crew[own + 4 + n];
      }
    }
    for (let k = 0; k < 6; k++) index[i * 6 + k] = i * 4 + card[k];
  }
  const parts = { position: new T.BufferAttribute(corner, 4), place: new T.BufferAttribute(places, 4), who: new T.BufferAttribute(whos, 4) };
  const all = new T.BufferAttribute(index, 1);
  const pictures_ = new T.ShaderMaterial({ ...far(set), uniforms, side: T.DoubleSide }),
    dark = new T.ShaderMaterial({ ...shade(set), uniforms, transparent: true, depthWrite: false, side: T.DoubleSide });
  const long = [];
  let first = 0;
  for (const block of blocks.values()) {
    await turn();
    const cards = new T.BufferGeometry();
    for (const name in parts) cards.setAttribute(name, parts[name]);
    cards.setIndex(all).setDrawRange(first * 6, block.length * 6);
    first += block.length;
    const box = new T.Box3(),
      seat = new T.Vector3();
    let walk = 0;
    for (const row of block) {
      box.expandByPoint(seat.fromArray(row));
      walk = Math.max(walk, row[7] ?? 0);
    }
    cards.boundingSphere = box.getBoundingSphere(new T.Sphere());
    cards.boundingSphere.radius += 4 + walk;
    const shadows = new T.Mesh(cards, dark);
    shadows.renderOrder = -0.4;
    long.push(shadows);
    // a picture with holes is shaded wherever nothing stands before it yet, so these wait for everything solid.
    const people = new T.Mesh(cards, pictures_);
    people.renderOrder = 0.4;
    scene.add(people, shadows);
  }

  const bodies = new T.InstancedBufferGeometry();
  const room = Math.min(MANY, rows.length);
  const place = new T.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(T.DynamicDrawUsage);
  const who = new T.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(T.DynamicDrawUsage);
  bodies.setAttribute("place", place).setAttribute("who", who);
  bodies.setDrawRange(0, set.corners);
  bodies.instanceCount = 0;
  const near_ = new T.Mesh(bodies, new T.ShaderMaterial({ ...near(set.kinds.length), uniforms }));
  near_.frustumCulled = false;
  // hidden while nobody is near: an empty one would still ask for its shader, and the page would wait for that.
  near_.visible = false;
  scene.add(near_);

  await turn();
  // who asks for less motion sees them stand still.
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  // somebody who walks counts from the middle of the way.
  const middle = new Float64Array(rows.length * 2);
  for (const [i, [x, , z, facing, , , , walk = 0]] of rows.entries()) {
    middle[i * 2] = x + Math.sin(facing) * walk * 0.5;
    middle[i * 2 + 1] = z - Math.cos(facing) * walk * 0.5;
  }
  const chosen = uniforms.chosen.value;
  return (seconds, eye) => {
    uniforms.clock.value = calm.matches ? 0 : seconds;
    if (!eye || Math.hypot(eye.x - chosen.x, eye.z - chosen.y) < 2) return;
    const reach = [];
    for (const shadows of long) {
      const { boundingSphere, drawRange } = shadows.geometry;
      const { center, radius } = boundingSphere;
      const gap = Math.hypot(center.x - eye.x, center.z - eye.z) - radius;
      shadows.visible = gap < SHADE + 2;
      // a full circuit has thousands of people, so only the blocks beside the eye are asked for theirs.
      if (gap > NEAR) continue;
      const first = drawRange.start / 6;
      for (let i = first; i < first + drawRange.count / 6; i++) {
        const far = Math.hypot(middle[i * 2] - eye.x, middle[i * 2 + 1] - eye.z);
        if (far < NEAR) reach.push([far, i]);
      }
    }
    // in a full stand only the nearest are bodies.
    reach.sort((a, b) => a[0] - b[0]);
    chosen.set(eye.x, eye.z, reach.length > room ? reach[room][0] : NEAR);
    reach.length = Math.min(reach.length, room);
    reach.forEach(([, i], n) => {
      place.array.set(spot(i), n * 4);
      who.array.set(looks(i), n * 4);
    });
    bodies.instanceCount = reach.length;
    near_.visible = reach.length > 0;
    if (reach.length) place.needsUpdate = who.needsUpdate = true;
  };
}
