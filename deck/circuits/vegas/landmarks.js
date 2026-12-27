import * as T from "../../three.js";
import { brush, forgetPicture } from "../../brush.js";
import { light } from "../../light.js";
import { local } from "../kit.js";
import { floor } from "./ground.js";

const vertex = `
  varying vec3 spot, world, through, added;
  varying vec2 at;
  #include <light>
  void main() {
    spot = position; at = uv; world = (modelMatrix * vec4(position, 1.)).xyz;
    Air thin = airTo(world);
    through = thin.through; added = thin.added;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
  }`;
const shine = (time, body, options = {}) =>
  new T.ShaderMaterial({
    uniforms: { ...light, time },
    vertexShader: vertex,
    fragmentShader: `
      #include <light>
      uniform float time;
      varying vec3 spot, world, through, added;
      varying vec2 at;
      ${body}`,
    ...options,
  });

// a round hall whose whole skin is a screen of single lamps. three quiet scenes follow each other: slow
// silk, a moon, and the sun behind the dunes.
function hall({ add }, time) {
  const x = 23, z = -1401, r = 78.5;
  const ball = new T.SphereGeometry(r, 72, 40);
  const material = shine(time, `
    float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9, 78.2, 37.7))) * 43758.5); }
    float noise(vec3 p) {
      vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      vec2 o = vec2(0., 1.);
      return mix(mix(mix(hash(i), hash(i + o.yxx), f.x), mix(hash(i + o.xyx), hash(i + o.yyx), f.x), f.y),
                 mix(mix(hash(i + o.xxy), hash(i + o.yxy), f.x), mix(hash(i + o.xyy), hash(i + o.yyy), f.x), f.y), f.z);
    }
    vec3 scene(float i, vec3 n) {
      float turn = atan(n.z, n.x);
      if (i < .5) {
        float v = noise(n * 1.3 + vec3(0., time * .05, 0.)) + .4 * noise(n * 3.1 - vec3(time * .06, 0., 0.));
        float fold = .5 + .5 * sin(v * 9. + n.y * 2.5);
        return mix(vec3(.015, .03, .22), mix(vec3(.05, .3, .75), vec3(.75, .16, .5), smoothstep(.35, 1., v)), fold * fold);
      }
      if (i < 1.5) {
        float c = cos(time * .03), s = sin(time * .03);
        vec3 q = vec3(n.x * c - n.z * s, n.y, n.x * s + n.z * c);
        float rock = .55 * noise(q * 3.) + .3 * noise(q * 8.) + .15 * noise(q * 19.);
        return vec3(1., .94, .82) * (.12 + 1.1 * smoothstep(.25, .8, rock));
      }
      // the sun stands low, once for each third of the way round, and the dunes drift past below it.
      float up = n.y - .12, near = abs(fract(turn * .4775 + .5) - .5) / .4775;
      vec3 sky = mix(vec3(1., .33, .06), mix(vec3(.55, .05, .22), vec3(.03, .02, .16), smoothstep(.3, .85, up)), smoothstep(0., .42, up));
      float disc = length(vec2(near * .95, up - .3));
      sky = mix(sky + vec3(.5, .2, .03) * exp(-disc * 5.), vec3(1.3, .85, .3), 1. - smoothstep(.2, .215, disc));
      for (float k = 0.; k < 3.; k++) {
        float ridge = .1 - .14 * k + .07 * sin(turn * (3. + k) + time * .03 * (k + 1.)) + .03 * sin(turn * 8. + k * 2.);
        sky = mix(sky, mix(vec3(.34, .07, .1), vec3(.035, .012, .05), k * .5), 1. - smoothstep(-.012, .012, up - ridge));
      }
      return sky;
    }
    void main() {
      // lamps in rings around the ball, a metre apart. each one has a single colour, and far away they melt together.
      vec3 n = normalize(spot);
      float ring = asin(clamp(n.y, -1., 1.)) * 78.5, row = floor(ring) + .5, high = row / 78.5;
      float count = max(1., floor(493. * cos(high))), turn = atan(n.z, n.x) / 6.28319 * count, lamp = (floor(turn) + .5) / count * 6.28319;
      float far = smoothstep(.3, .75, fwidth(ring));
      vec3 cell = vec3(cos(high) * cos(lamp), sin(high), cos(high) * sin(lamp));
      n = normalize(mix(cell, n, far));
      float glow = mix(.18 + 2.1 * (1. - smoothstep(.12, .5, length(vec2(fract(turn), fract(ring)) - .5))), 1., far);
      float t = time / 16., i = floor(t);
      vec3 colour = mix(scene(mod(i, 3.), n), scene(mod(i + 1., 3.), n), smoothstep(.88, 1., fract(t))) * glow;
      gl_FragColor = vec4(colour * .95 * through + added, 1.);
      #include <colorspace_fragment>
    }`);
  // the frame of the ball stays its own, because the pictures on it are drawn from its middle.
  const skin = new T.Mesh(ball, material);
  skin.position.set(x, 630 + 33.5, z);
  add(skin);
}

// lines of light on one mesh: a thin square tube from a to b.
function tubes() {
  const pos = [], glow = [], idx = [];
  const side = new T.Vector3(), over = new T.Vector3(), way = new T.Vector3();
  function tube(a, b, r, colour) {
    way.subVectors(b, a).normalize();
    side.crossVectors(way, Math.abs(way.y) > 0.9 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0)).normalize();
    over.crossVectors(side, way);
    const k = pos.length / 3;
    for (const end of [a, b])
      for (const [u, v] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
        const p = end.clone().addScaledVector(side, u * r).addScaledVector(over, v * r);
        pos.push(p.x, p.y, p.z);
        glow.push(...colour);
      }
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      idx.push(k + i, k + j, k + 4 + j, k + i, k + 4 + j, k + 4 + i);
    }
  }
  function geometry() {
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new T.Float32BufferAttribute(glow, 3));
    geo.setIndex(idx);
    return geo;
  }
  return { tube, geometry };
}
const neon = () => new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });

// the wheel turns once in half an hour, so it stands still for a race. only its colour moves.
function wheel({ mesh }) {
  const x = -525, z = -994, r = 77, hub = floor(x, z) + 88;
  const { tube, geometry } = tubes();
  const at = (a, radius, dx = 0) => new T.Vector3(x + dx, hub + radius * Math.cos(a), z + radius * Math.sin(a));
  const steps = 84;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * 2 * Math.PI, b = ((i + 1) / steps) * 2 * Math.PI;
    const hue = new T.Color().setHSL(0.78 + 0.14 * Math.sin(a), 1, 0.5).multiplyScalar(2.2).toArray();
    for (const dx of [-2.2, 2.2]) tube(at(a, r, dx), at(b, r, dx), 0.55, hue);
    if (i % 3 === 0) {
      tube(at(a, 4), at(a, r), 0.12, [0.14, 0.08, 0.2]);
      // a cabin of glass for forty people.
      for (const [d, half] of [[0, 2.4], [1.2, 1.9], [-1.2, 1.9]])
        tube(at(a, r + 4.4, -half).add(new T.Vector3(0, d, 0)), at(a, r + 4.4, half).add(new T.Vector3(0, d, 0)), 1.5, [0.55, 0.62, 0.8]);
    }
  }
  for (const dz of [-34, 34]) for (const dx of [-13, 13]) tube(new T.Vector3(x + dx, floor(x, z) - 2, z + dz), new T.Vector3(x + Math.sign(dx) * 5, hub, z), 1.3, [0.42, 0.44, 0.52]);
  tube(new T.Vector3(x - 8, hub, z), new T.Vector3(x + 8, hub, z), 3.4, [0.7, 0.72, 0.85]);
  mesh(geometry(), neon());
}

// the tower of iron at half the size of its model, in gold light.
function tower({ mesh }) {
  const x = -868, z = -406, foot = floor(x, z) - 1;
  const { tube, geometry } = tubes();
  const half = (y) => 2 + 23 * Math.exp(-y / 44);
  const gold = (y) => { const k = 0.75 + 0.7 * Math.exp(-y / 40); return [1.15 * k, 0.72 * k, 0.24 * k]; };
  const corner = (y, i, k = 1) => new T.Vector3(x + (i % 3 ? 1 : -1) * half(y) * k, foot + y, z + (i > 1 ? 1 : -1) * half(y) * k);
  let y = 0;
  while (y < 148) {
    const step = Math.max(4, half(y) * 0.62), up = Math.min(150, y + step);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, thick = 0.16 + half(y) * 0.016;
      tube(corner(y, i), corner(up, i), thick * 2, gold(y));
      // the legs stand apart below the first floor.
      if (y > 26) {
        tube(corner(y, i), corner(up, j), thick, gold(y));
        tube(corner(y, j), corner(up, i), thick, gold(y));
      } else {
        const inner = corner(y, i, 0.45), high = corner(up, i, 0.45);
        tube(inner, high, thick, gold(y));
        tube(corner(y, i), high, thick, gold(y));
        tube(inner, corner(up, i), thick, gold(y));
      }
      tube(corner(up, i), corner(up, j), thick, y > 24 ? gold(y) : [0, 0, 0]);
    }
    y = up;
  }
  for (const [at, wide, tall] of [[29, 15.5, 5], [59, 9.5, 4], [138, 4.6, 7]])
    tube(new T.Vector3(x, foot + at, z), new T.Vector3(x, foot + at + tall, z), wide, [0.6, 0.36, 0.13]);
  tube(new T.Vector3(x, foot + 148, z), new T.Vector3(x, foot + 165, z), 0.7, [2.4, 1.7, 0.8]);
  mesh(geometry(), neon());
}

// a lake before a hotel, with rows of fountains that dance.
function lake({ mesh }, time) {
  const x = -1042, z = -446, y = floor(-967, z) - 0.6;
  const water = new T.CircleGeometry(1, 48).rotateX(-Math.PI / 2);
  water.scale(68, 1, 138).translate(x, y, z);
  mesh(water, shine(time, `
    void main() {
      vec3 way = normalize(world - cameraPosition);
      float ripple = sin(world.x * 1.7 + time * 1.9) * sin(world.z * 1.3 - time * 1.4);
      vec3 ray = normalize(vec3(way.x + .05 * ripple, -way.y + .02 * ripple, way.z));
      // the walls of the hotel behind it hang in the water as long warm streaks.
      float bars = pow(.5 + .5 * sin(ray.z / max(.1, abs(ray.x)) * 60. + ripple), 3.);
      vec3 colour = vec3(.004, .012, .018) + (1. - smoothstep(0., .22, ray.y)) * mix(vec3(.12, .075, .035), vec3(.6, .38, .17), bars);
      gl_FragColor = vec4(colour * through + added, 1.);
      #include <colorspace_fragment>
    }`));
  const pos = [], uv = [], idx = [];
  const jet = (px, pz, high, luck) => {
    for (const turn of [0, 1.57]) {
      const k = pos.length / 3, cs = Math.cos(turn) * high * 0.055 + 0, sn = Math.sin(turn) * high * 0.055;
      for (const [s, v] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
        pos.push(px + s * cs, y + v * high, pz + s * sn);
        uv.push(luck + (s + 1) * 0.25, v);
      }
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
  };
  for (let i = 0; i < 64; i++) jet(x + 26 + 10 * Math.sin((i / 63) * 6.28), z - 105 + (i / 63) * 210, 20, i);
  for (let ring = 0; ring < 3; ring++)
    for (let i = 0; i < 20; i++) jet(x + 14 * Math.cos(i * 0.314) + 4, z + (ring - 1) * 62 + 14 * Math.sin(i * 0.314), ring === 1 ? 46 : 32, 100 + 20 * ring);
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  mesh(geo, shine(time, `
    void main() {
      float luck = floor(at.x), across = fract(at.x) * 4. - 1.;
      float dance = .5 + .5 * sin(time * .9 + luck * .21) * sin(time * .37 + luck * .05);
      float top = .15 + .85 * dance, up = at.y / top;
      if (up > 1.) discard;
      float body = 1. - smoothstep(.15 + .3 * up, .35 + .65 * up, abs(across));
      float mist = body * (1. - .55 * up) * (.75 + .25 * sin(at.y * 60. - time * 14. + luck));
      vec3 colour = mix(vec3(1.5, 1.25, .95), vec3(.75, .72, .74), up);
      gl_FragColor = vec4(colour * through, mist * .7);
      #include <colorspace_fragment>
    }`, { transparent: true, depthWrite: false, side: T.DoubleSide }));
}

// what a passer-by sees through the glass of the pit building: four rooms with lamps in the ceiling and guests in front of
// a lit wall. below them are four garages with cupboards, tyres and a lamp over each car.
function interiors() {
  // luck of its own, so that a change here moves no tree.
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const canvas = Object.assign(document.createElement("canvas"), { width: 1024, height: 256 });
  const ink = brush(canvas);
  const box = (colour, x, y, wide, high) => ((ink.fillStyle = colour), ink.fillRect(x, y, wide, high));
  for (let k = 0; k < 4; k++) {
    const x = k * 256;
    // the upper half of the picture: a room.
    const wall = ink.createLinearGradient(0, 0, 0, 128);
    wall.addColorStop(0, "#8a6a42");
    wall.addColorStop(0.35, "#c79a5c");
    wall.addColorStop(1, "#4a3521");
    box(wall, x, 0, 256, 128);
    for (let i = 0; i < 5; i++) box("#fff3d8", x + 14 + i * 50, 7 + (i % 2) * 6, 26, 3);
    box(["#7c2f3c", "#2f5b6e", "#6e5a2c", "#3c4a74"][k], x + 40 + 30 * k, 34, 74, 36);
    box("#2a1d14", x, 98, 256, 30);
    for (let i = 0; i < 9; i++) {
      const at = x + 8 + 27 * i + 12 * random(), tall = 50 + 14 * random();
      ink.fillStyle = ["#17120f", "#2b2320", "#3b2e2a", "#6b5b50"][Math.floor(4 * random())];
      ink.fillRect(at, 128 - tall, 11, tall);
      ink.beginPath();
      ink.arc(at + 5.5, 128 - tall - 5, 5, 0, 7);
      ink.fill();
    }
    for (let i = 0; i <= 4; i++) box("#15171b", x + i * 64 - 2, 0, 4, 128);
    // the lower half: a garage.
    const white = ink.createLinearGradient(0, 128, 0, 256);
    white.addColorStop(0, "#f4f8ff");
    white.addColorStop(0.6, "#aab4c2");
    white.addColorStop(1, "#5d646e");
    box(white, x, 128, 256, 128);
    box("#ffffff", x + 20, 132, 216, 5);
    const team = ["#a3202c", "#1f5fa8", "#1d7f63", "#c4741b"][k];
    box(team, x + 10, 146, 236, 15);
    for (let i = 0; i < 6; i++) box(i % 3 ? "#3a4049" : team, x + 14 + i * 39, 190, 34, 44);
    for (let i = 0; i < 4; i++) box("#121316", x + 176 + (i % 2) * 24, 208 + 20 * (i >> 1), 22, 18);
    box("#15171b", x, 128, 5, 128);
    box("#15171b", x + 251, 128, 5, 128);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  map.onUpdate = forgetPicture;
  return map;
}

// the pit building: garages, two floors of glass and a roof with a pattern of light. it stands to the left of the straight.
function pits(ctx, wall) {
  const { track, block, quad } = ctx;
  const map = interiors();
  const glass = new T.MeshBasicMaterial({ map, color: new T.Color(1.15, 1.1, 1), side: T.DoubleSide });
  const garage = new T.MeshBasicMaterial({ map, color: new T.Color(1.1, 1.12, 1.15), side: T.DoubleSide });
  const line = new T.MeshBasicMaterial({ color: new T.Color(3.2, 0.12, 0.16), side: T.DoubleSide });
  const face = (p, material, side, low, high, from, to, u = 0, v = 0) => quad(material, local(p, side, low, from), local(p, side, low, to), local(p, side, high, to), local(p, side, high, from), u / 4, v, 1 / 4, 0.5, 1100);
  for (let s = -118; s < 190; s += 7) {
    const room = (s + 118) / 7, p = track.at(s), front = -p.left.wall - 19;
    // the floors are level. the building goes down with the road in steps of seven rooms.
    p.y = track.at(7 * (Math.floor(room / 7) * 7 + 3) - 118).y;
    block(p, front - 13, 3.5, -4, 24, 4.2, 7.1, 0x5c5e63, 0, 1100);
    block(p, front - 13.4, 3.5, 0.2, 22, 14.6, 7.1, 0x23262c, 0, 1100);
    for (const y of [4.6, 9.4, 14.2]) block(p, front - 11.6, 3.5, y, 26, 0.6, 7.1, 0xb9bcc2, 0, 1100);
    face(p, garage, front - 1.9, 0.3, 3.9, 0.5, 6.4, room % 4);
    face(p, glass, front - 1.9, 5.4, 8.9, 0.15, 6.85, (room * 3) % 4, 0.5);
    face(p, glass, front - 1.9, 10.2, 13.6, 0.15, 6.85, (room * 3 + 2) % 4, 0.5);
    face(p, line, front + 1.45, 14.3, 14.7, 0, 7);
    block(p, front - 0.8, 0, 0, 0.5, 14.4, 0.5, 0xd4d6da, 0, 900);
  }
  // the first thing that a car sees of the building after turn 17 is its end wall.
  const end = track.at(-121.7), side = -end.left.wall - 19, floor = track.at(-97).y;
  wall.screen(local(end, side - 23.5), local(end, side - 4), floor + 5.6, floor + 14, 8, 11, 1.4, [1, 0.3, 0.3]);
  for (let i = 0; i < 6; i++) {
    const p = track.at(-100 + i * 46), front = -p.left.wall - 17.4;
    wall.screen(local(p, front, 0, 0), local(p, front, 0, 30), p.y + 15.2, p.y + 18.6, i % 2 ? 9 : 8, 11, 1.4, [1, 0.3, 0.3]);
  }
}

// the masts that light the road, one each 42 metres, now on this side and now on that one.
function masts(ctx) {
  const { track, beam, quad } = ctx;
  const lamp = new T.MeshBasicMaterial({ color: new T.Color(7, 7.2, 7.6), side: T.DoubleSide });
  for (let i = 0; i * 42 < track.length - 20; i++) {
    const p = track.at(i * 42), side = i % 2 ? 1 : -1,
      out = side * ((side < 0 ? p.left : p.right).wall + 1.6), high = 13;
    beam(local(p, out, -1), local(p, out, high), 0.34, 0x4a4f58, false, 620);
    beam(local(p, out, high), local(p, out - side * 3.4, high + 0.5), 0.26, 0x4a4f58, false, 620);
    for (const along of [-1.5, 0, 1.5]) {
      const at = (d, y, a) => local(p, out - side * d, high + y, along + a);
      quad(lamp, at(2.2, 0.2, -0.5), at(3.8, 0.5, -0.5), at(3.8, 0.5, 0.5), at(2.2, 0.2, 0.5), 0, 0, 1, 1, 1600);
      quad(lamp, at(3.8, 0.45, -0.5), at(3.8, 1, -0.5), at(3.8, 1, 0.5), at(3.8, 0.45, 0.5), 0, 0, 1, 1, 1600);
    }
  }
}

export async function landmarks(ctx, wall) {
  const { time } = wall;
  for (const raise of [() => hall(ctx, time), wheel, tower, () => lake(ctx, time), () => pits(ctx, wall), masts]) {
    raise(ctx);
    await ctx.turn();
  }
  // the big shapes light the road too.
  wall.lights.push({ x: 23, z: -1401, tone: [0.9, 0.45, 0.7], power: 16000 }, { x: -868, z: -406, tone: [1, 0.62, 0.2], power: 3500 }, { x: -1012, z: -446, tone: [1, 0.85, 0.65], power: 3000 });
}
