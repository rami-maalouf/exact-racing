// flags: thin cloth in the one wind and the one light. the wind keeps a flag on its pole in motion. a marshal waves
// one by hand when there is news on the road: yellow before a car in trouble, green behind it, and the chequered
// flag over the line when the first car comes home.
import * as T from "../three.js";
import { light } from "../light.js";
import { wind } from "../wind.js";
import { local } from "./kit.js";
import { advisories } from "./marshalling.js";

// uv says which part of the cloth a point is. x runs from the pole to the loose edge, and y from the lower to the
// upper edge. y also carries twice the number of the design, and x twice the height above the ground in metres, or
// twice the number of the marshal.
const designs = { belgium: 0, austria: 1, holland: 2, cloth: 3, stick: 4, britain: 5, america: 6, texas: 7, italy: 8 };
const most = 48,
  finish = 3;

const vertexShader = `
  #include <wind>
  // of each marshal: the colour of the flag, how far it is raised, and the way from the hand to the road.
  uniform vec4 marshals[${most}];
  varying vec4 cloth;
  varying vec3 place, face;

  // a stick in a hand. it points down at rest, and draws a flat eight in the air when it is raised.
  vec3 stick(vec4 marshal, float clock) {
    float turn = mix(2.75, .85 + .85 * sin(5.5 * clock), marshal.y);
    vec2 way = marshal.zw * sin(turn) + vec2(-marshal.w, marshal.z) * .35 * marshal.y * sin(11. * clock);
    return normalize(vec3(way.x, cos(turn), way.y));
  }

  void main() {
    float design = floor(uv.y * .5), number = floor(uv.x * .5);
    float end = uv.x - 2. * number, up = uv.y - 2. * design;
    place = position;
    if (design < 2.5 || design > 4.5) {
      vec2 along = vec2(.776, .631), across = vec2(-.631, .776);
      // a passing car pulls at the cloth as well.
      float push = length(breeze * gust(place.xz) + .1 * wake(place.xz, 220.)) * 2.3;
      float t = flutter * 7.6 - 7. * end + 1.3 * up + .24 * place.x + .12 * place.z, u = 1.9 * t - flutter * 2.3 + 4. * up;
      float fold = sin(t) + .4 * sin(u), taut = smoothstep(.2, 1.3, push), wide = .228 * min(1.4, .35 + .6 * push);
      place.xz += across * end * fold * wide - vec2(.32, .26) * end * end * (1. - taut);
      place.y += end * (.09 * cos(t * 1.25) - (.75 - .6 * taut) * end);
      float steep = wide * (fold - 7. * end * (cos(t) + .76 * cos(u))) * .5;
      float lean = wide * end * (.96 * cos(t) + 1.9 * cos(u));
      face = vec3(across.x - along.x * steep, -lean, across.y - along.y * steep);
      cloth = vec4(end, up, design, number);
    } else {
      vec4 marshal = marshals[int(number)];
      // the one for the winner is larger.
      float clock = flutter + .37 * number, size = marshal.x > 2.5 ? 1.5 : 1.;
      vec3 now = stick(marshal, clock);
      face = cameraPosition - place;
      if (design > 3.5) {
        place += now * 1.2 * size * up + normalize(cross(now, face)) * (end - .5) * .03;
      } else {
        // the cloth follows the way that the stick came. the wind and its own weight pull at it.
        float high = mix(.32, 1.18, up), t = 13. * clock - 9. * end + 2. * up;
        vec3 past = stick(marshal, clock - .17 * end) - now;
        vec3 along = normalize(1.7 * high * past + vec3(.5 * breeze.x, -.16, .5 * breeze.y));
        vec3 across = normalize(cross(along, now));
        place += size * (now * high + (along * mix(.1, .98, marshal.y) + across * .06 * marshal.y * sin(t)) * end);
        face = across - along * .06 * (sin(t) - 9. * end * cos(t));
      }
      cloth = vec4(end, up, design > 3.5 ? 9. : 10. + marshal.x, 2.);
    }
    gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.);
  }`;

const fragmentShader = `
  #include <light>
  varying vec4 cloth;
  varying vec3 place, face;
  // two crosses over one another, the red one of saint patrick turned like a pinwheel.
  vec3 jack(vec2 uv) {
    vec2 p = (uv - .5) * vec2(1.23, 1.);
    float soft = max(fwidth(p.y), .004), slope = .813;
    float one = (p.y - slope * p.x) * .776, two = (p.y + slope * p.x) * .776, turn = p.x * p.y > 0. ? one : two;
    float diagonal = min(abs(one), abs(two)), upright = min(abs(p.x), abs(p.y));
    float way = p.x > 0. ? -1. : 1.;
    #define under(d, r) (1. - smoothstep((r) - soft, (r) + soft, d))
    vec3 c = mix(vec3(.012, .03, .2), vec3(.8, .8, .76), under(diagonal, .1));
    c = mix(c, vec3(.6, .012, .03), under(abs(turn - way * .033), .033));
    c = mix(c, vec3(.8, .8, .76), under(upright, .167));
    return mix(c, vec3(.6, .012, .03), under(upright, .1));
  }
  // more than nothing inside a star of five points that reaches so far from its middle.
  float star(vec2 p, float reach) {
    float turn = mod(atan(p.x, p.y) + .6283, 1.2566) - .6283;
    p = length(p) * vec2(sin(abs(turn)), cos(turn)) - vec2(0., reach);
    return (p.x * -.691 - p.y * .2245) / .7266;
  }
  // thirteen stripes with fifty stars in the corner, or the one star beside white and red.
  vec3 states(vec2 uv, bool lone) {
    vec3 red = vec3(.45, .012, .03), white = vec3(.8, .8, .76), blue = vec3(.012, .02, .11);
    float soft = max(fwidth(uv.y), .003);
    if (lone) return uv.x < .333 ? mix(blue, white, smoothstep(-soft, soft, star((uv - vec2(.1667, .5)) * vec2(1.443, 1.), .19))) : uv.y > .5 ? white : red;
    vec3 c = mix(mod(floor(uv.y * 13.), 2.) < .5 ? red : white, .55 * red + .45 * white, smoothstep(.03, .09, soft));
    if (uv.x > .4 || uv.y < .4615) return c;
    vec2 at = vec2(uv.x * 30., (uv.y - .4615) * 18.57), cell = floor(at + .5), off = (at - cell) * vec2(.0481, .0539);
    bool row = cell.x > .5 && cell.x < 11.5 && cell.y > .5 && cell.y < 9.5 && mod(cell.x + cell.y, 2.) < .5;
    return mix(blue, white, mix(row ? smoothstep(-soft, soft, star(off, .031)) : 0., .16, smoothstep(.006, .02, soft)));
  }
  void main() {
    vec3 red = vec3(.62, .012, .025), white = vec3(.8, .8, .76), black = vec3(.018), yellow = vec3(.86, .5, .008);
    float design = floor(cloth.z + .5);
    vec3 paint = cloth.y > .666 ? red : cloth.y > .333 ? white : design > 1.5 ? vec3(.015, .06, .27) : red;
    if (design > 4.5 && design < 5.5) paint = jack(cloth.xy);
    if (design > 5.5 && design < 7.5) paint = states(cloth.xy, design > 6.5);
    if (design > 7.5 && design < 8.5) paint = cloth.x < .333 ? vec3(.005, .25, .06) : cloth.x < .667 ? white : red;
    if (design < .5) paint = cloth.x < .333 ? black : cloth.x < .667 ? yellow : red;
    if (design > 8.5) paint = design < 9.5 ? vec3(.5) : design < 11.5 ? vec3(.01, .36, .06) : yellow;
    if (design > 12.5) {
      vec2 at = cloth.xy * vec2(6., 5.);
      float one = mod(floor(at.x) + floor(at.y), 2.);
      paint = mix(black, white, mix(one, .5, smoothstep(.4, 1., max(fwidth(at.x), fwidth(at.y)))));
    }
    vec3 n = normalize(face);
    if (dot(n, cameraPosition - place) < 0.) n = -n;
    // a part of the sun comes through the cloth, so a flag with the sun behind it glows in its own colours.
    float turned = dot(n, sun), beam = max(turned, 0.) + .42 * max(-turned, 0.);
    float reach = cloth.w > .5 ? sunReach(place, cloth.w) : cloudReach(place);
    vec3 shine = sunlight * reach * beam + mix(ambient(-n), ambient(n), .75);
    // what a hand waves is somewhere else in the next frame, so the last one counts for little.
    gl_FragColor = vec4(air(paint * shine, place), design > 8.5 ? .6 : 1.);
  }`;

export function flags(ctx) {
  const { track, quad, beam } = ctx;
  const marshals = { value: Array.from({ length: most }, () => new T.Vector4(2, 0, 1, 0)) };
  const cloth = new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { ...light, ...wind, marshals }, vertexShader, fragmentShader });
  const posts = [];
  let sites = [],
    news = [],
    clock = 0;

  // a flag on a pole. on a roof nothing takes its sun away. a very large one can be seen from farther away.
  function hoist(p, height, size, design, roof = false, range = 425) {
    beam(local(p, 0, -0.18), local(p, 0, height), Math.max(0.066, height / 130), 0xb1b4b7, true, range);
    const point = (u, v) => new T.Vector3(p.x + size * 1.12 * u, p.y + height - 0.06 + (v - 1) * size, p.z + size * 0.91 * u);
    // ten strips, so that the cloth can fold.
    for (let k = 0; k < 10; k++) {
      const a = k / 10,
        b = (k + 1) / 10,
        above = roof ? 0 : Math.round(height - size / 2);
      quad(cloth, point(a, 0), point(b, 0), point(b, 1), point(a, 1), a + 2 * above, 2 * designs[design], 0.1, 1, range);
    }
  }

  // the flag in the hand of a marshal. +x of the place looks at the road, and s is its distance from the line, or
  // nothing for the one who waves the winner home. every point of the cloth starts in the hand.
  function hold(p, side, up, along, s) {
    const hand = local(p, side, up, along),
      number = posts.length;
    beam(local(p, side - 0.48, up + 0.06, along - 0.16), hand, 0.1, 0xe74a0f);
    for (let k = 0; k < 8; k++) quad(cloth, hand, hand, hand, hand, k / 8 + 2 * number, 2 * designs.cloth, 1 / 8, 1, 425);
    quad(cloth, hand, hand, hand, hand, 2 * number, 2 * designs.stick, 1, 1, 425);
    // the reach of the cloth, so that it stays in the picture as long as a part of it can be seen.
    quad(cloth, hand, hand.clone().subScalar(2), hand, hand.clone().addScalar(2), 2 * number, 2 * designs.stick, 0, 0, 425);
    marshals.value[number].set(s === undefined ? finish : 2, 0, Math.cos(p.h), Math.sin(p.h));
    posts.push({ s, marshal: marshals.value[number] });
    posts.sort((a, b) => (a.s ?? Infinity) - (b.s ?? Infinity));
    sites = posts.filter((post) => post.s !== undefined).map((post) => post.s);
    news = new Float32Array(sites.length);
  }

  function update(state) {
    const dt = Math.min(0.1, Math.max(0, wind.flutter.value - clock));
    clock = wind.flutter.value;
    advisories(track, state, news, sites);
    const home = state.cars.some((car) => car.finish > 0 || car.s > (state.laps ?? 2) * track.length - 420);
    posts.forEach(({ s, marshal }, i) => {
      const word = s === undefined ? home && finish : news[i];
      if (word) marshal.x = word;
      marshal.y += ((word ? 1 : 0) - marshal.y) * (1 - Math.exp(-5 * dt));
    });
  }
  return { hoist, hold, update };
}
