import * as T from "../../three.js";
import { light } from "../../light.js";
import { onRoad } from "../kit.js";

// the tunnel under the hotel by the sea. its two ends are measured, and its walls and lamps are an estimate.
export const TUNNEL = [1510, 1875];

// two rows of lamps hang under the roof, 5 m from one lamp to the next, and some daylight comes in at both ends.
// s and side say where a point is on the road, up how high it stands and n which way it looks: right, up, ahead.
const glsl = `
  const vec2 ends = vec2(${TUNNEL[0]}., ${TUNNEL[1]}.);
  const vec3 glow = vec3(1., .86, .66);
  vec3 lamplight(float s, float side, float up, vec3 n) {
    float sum = 0.;
    for (float row = -2.4; row < 3.; row += 4.8) {
      vec2 way = vec2(row - side, 5.15 - up);
      float far = max(length(way), .25);
      float beat = 1. + .55 * exp(-far * .45) * cos(6.2832 * s / 5.);
      sum += beat * (.25 + .75 * max(0., dot(n.xy, way / far))) / (far + .6);
    }
    float inside = smoothstep(0., 5., min(s - ends.x, ends.y - s));
    return glow * sum * .95 * inside;
  }
  float dayFrom(float s) { return exp(-max(0., min(s - ends.x, ends.y - s)) / 9.); }`;

// what the street has more than a race track: crossings, iron lids and the old line of its lanes. the places are a guess.
const crossings = [128, 262, 560, 706, 906, 986, 1062, 1346, 1440, 2160, 2312, 2424, 2962, 3062, 3182];
export const street = {
  head: `${glsl}
    const float crossings[${crossings.length}] = float[](${crossings.map((s) => s + ".").join(",")});`,
  paint: `
    if (edge < -.3 && far < 2.) {
      for (int i = 0; i < ${crossings.length}; i++) {
        float from = abs(s - crossings[i]);
        if (from > 1.8) continue;
        float bars = abs(fract(d + .25) - .5);
        paint = max(paint, .8 * beyond(1.5 - from) * mix(.5, 1. - smoothstep(.25 - wide, .25 + wide, bars), clamp(1.5 - 2. * wide, 0., 1.)));
      }
      // the lines of the lanes were ground off for the race, and a pale trace is left.
      if (s < 1480. && s > 230. || s > 2130.) paint = max(paint, .2 * across(d + .2, .07) * step(mod(s, 13.), 3.));
      float lot = floor(s / 23.), luck = fract(sin(lot * 12.99) * 43758.5);
      vec2 lid = vec2(s - (lot + .25 + .5 * luck) * 23., d - (fract(luck * 7.3) - .5) * 6.);
      float round = length(lid), ring = 1. - smoothstep(.36, .36 + max(far, .02), round);
      if (ring > 0.) {
        float iron = max(along(round - .33, .015), .5 * step(.5, fract(lid.x * 9.)) * step(.5, fract(lid.y * 9.)));
        colour = mix(colour, vec3(.075, .07, .066) * (1. - .5 * iron), ring);
      }
    }`,
  light: `
    if (s > ends.x && s < ends.y) {
      vec3 v = normalize(cameraPosition - world);
      // the dark road is smooth from the tyres, so each lamp leaves a long soft streak on it.
      vec3 r = reflect(-v, normalize(up));
      float shine = 0.;
      for (float row = -2.4; row < 3.; row += 4.8) {
        float miss = d + dot(r.xz, right) / max(r.y, .02) * 5.15 - row;
        shine += exp(-miss * miss * .5);
      }
      lit = colour * lamplight(s, d, 0., vec3(0., 1., 0.)) + glow * shine * .09 * pow(1. - max(r.y, 0.), 4.)
        + colour * ambient(vec3(0., 1., 0.)) * dayFrom(s) * .6;
    }`,
};

// from the foot of the left wall over the roof to the foot of the right one: how far outside the barrier, and how high.
const ring = [[0, -0.05], [0, 0.95], [0.5, 0.95], [0.5, 4.3], [-0.6, 5.3]];

// the hotel stands over the road, and on the side of the sea this wall of stone carries its corner.
export function footing({ track }) {
  const inner = [1511, 1520, 1530, 1540].map((s) => track.at(s)).map((p) => onRoad(p, -p.left.wall - 1.2)).map(({ x, z }) => [x, z]);
  return { plan: [...inner, [722.4, -583.9], [726.4, -589.8], [712.1, -618]], base: -1, top: track.at(TUNNEL[0]).y + 6.5, style: "wall", tone: [214, 206, 190] };
}

export function tunnel(ctx) {
  const { track, spread } = ctx, step = track.step;
  const first = Math.round(TUNNEL[0] / step), last = Math.round(TUNNEL[1] / step);
  const position = [], normal = [], at = [], look = [], index = [];
  const quad = (corners, n, where, flat) => {
    const k = position.length / 3;
    corners.forEach((p, i) => {
      position.push(p.x, p.y, p.z);
      normal.push(n.x, n.y, n.z);
      at.push(...where[i]);
      look.push(...flat);
    });
    index.push(k, k + 1, k + 2, k, k + 2, k + 3);
  };
  const profile = (p) => {
    const left = ring.map(([out, up]) => [-p.left.wall - out, up]), right = ring.map(([out, up]) => [p.right.wall + out, up]);
    return [...left, ...right.reverse()];
  };
  for (let i = first; i < last; i++) {
    const a = track.points[i], b = track.points[i + 1], pa = profile(a), pb = profile(b), s = i * step;
    for (let k = 0; k + 1 < pa.length; k++) {
      const [p, q] = [pa[k], pa[k + 1]], long = Math.hypot(q[0] - p[0], q[1] - p[1]);
      // the way into the tunnel, across this side of the ring.
      const n = [(q[1] - p[1]) / long, -(q[0] - p[0]) / long];
      const cs = Math.cos(a.h), sn = Math.sin(a.h);
      quad(
        [onRoad(a, ...p), onRoad(a, ...q), onRoad(b, ...pb[k + 1]), onRoad(b, ...pb[k])],
        new T.Vector3(cs * n[0], n[1], sn * n[0]),
        [[s, ...p], [s, ...q], [s + step, ...pb[k + 1]], [s + step, ...pb[k]]],
        [...n, 0],
      );
    }
  }
  // the face of each end: concrete around the opening, up to the street above.
  for (const [i, way] of [[first, -1], [last, 1]]) {
    const p = track.points[i], open = profile(p), top = 7.4, wide = 3.2;
    const out = [[open[0][0] - wide, -1], [open[0][0] - wide, top], [open.at(-1)[0] + wide, top], [open.at(-1)[0] + wide, -1]];
    const n = new T.Vector3(Math.sin(p.h) * way, 0, -Math.cos(p.h) * way), spot = ([x, y]) => onRoad(p, x, y, 0);
    const pieces = [
      [out[0], out[1], [open[3][0], top], [open[3][0], -1]], [[open[6][0], -1], [open[6][0], top], out[2], out[3]],
      [open[3], [open[3][0], top], [open[4][0], top], open[4]], [open[4], [open[4][0], top], [open[5][0], top], open[5]], [open[5], [open[5][0], top], [open[6][0], top], open[6]],
    ];
    for (const piece of pieces) quad((way < 0 ? piece : piece.toReversed()).map(spot), n, (way < 0 ? piece : piece.toReversed()).map((q) => [i * step, ...q]), [0, 0, way]);
  }
  const shape = new T.BufferGeometry();
  shape.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  shape.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
  shape.setAttribute("at", new T.Float32BufferAttribute(at, 3));
  shape.setAttribute("look", new T.Float32BufferAttribute(look, 3));
  shape.setIndex(index);
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { ...light, wear: { value: ctx.texture("wear") }, stones: { value: ctx.texture("stones") } },
    vertexShader: `
      attribute vec3 at, look;
      varying vec3 vAt, world;
      flat varying vec3 vLook, facing;
      void main() {
        vAt = at;
        vLook = look;
        facing = normal;
        world = position;
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      #include <light>
      ${glsl}
      uniform sampler2D wear, stones;
      varying vec3 vAt, world;
      flat varying vec3 vLook, facing;
      float line(float v, float r) { float w = fwidth(v); return (1. - smoothstep(r - .5 * w, r + .5 * w + .001, abs(v))) * min(1., 2. * r / w); }
      void main() {
        float s = vAt.x, side = vAt.y, up = vAt.z;
        float grain = texture2D(stones, vec2(s, up + side * .7) / 2.6).b, dirt = texture2D(wear, vec2(s / 31., up * .21 + side * .13)).b;
        vec3 colour = vec3(.36, .345, .32) * (.75 + .5 * grain) * (.7 + .6 * dirt);
        if (vLook.z != 0.) {
          vec2 open = reach(world + facing);
          vec3 lit = colour * (ambient(facing) + sunlight * max(0., dot(facing, sun)) * cloudReach(world));
          // a painted beam shows how high a car may be.
          gl_FragColor = vec4(air(lit * .9, world), 1.);
        } else {
          float roof = step(5.2, up), rail = step(up, .96) * step(.5, abs(vLook.x));
          if (rail > 0.) {
            // three beams of steel, one over the other.
            float wave = .5 + .5 * cos(up * 20.);
            colour = vec3(.42, .43, .43) * mix(.45, 1., wave) * (.8 + .3 * dirt);
            colour *= 1. - .5 * line(mod(s + 2., 4.) - 2., .02);
          } else if (roof < 1. && abs(vLook.x) > .9) {
            // pale panels, with a red band that tells the way out.
            vec2 joint = vec2(mod(s + 1.2, 2.4) - 1.2, mod(up - 1., 1.1) - .55);
            colour = vec3(.62, .6, .55) * (.86 + .28 * dirt) * (1. - .5 * max(line(joint.x, .012), line(abs(joint.y) - .55, .012)));
            colour = mix(colour, vec3(.42, .03, .03), line(up - 1.45, .16));
            colour *= .55 + .45 * smoothstep(.95, 2.2, up);
          } else if (roof > 0.) colour *= .55 * (1. - .4 * line(mod(s + 5., 10.) - 5., .35));
          vec3 lit = colour * (lamplight(s, side, up, vLook) + ambient(facing) * dayFrom(s) * .8);
          // the lamps themselves.
          float lamp = roof * line(abs(side) - 2.4, .11) * (1. - smoothstep(1.2, 1.25 + fwidth(s), abs(mod(s + 2.5, 5.) - 2.5)));
          lit += glow * 5. * lamp;
          gl_FragColor = vec4(air(lit, world), 1.);
        }
        #include <colorspace_fragment>
      }`,
  });
  spread(shape, material, [{ start: 0, count: index.length }]).name = "tunnel";
}
