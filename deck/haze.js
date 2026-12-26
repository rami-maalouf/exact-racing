// hot air bends the light: behind the pipes of a car, and over the far road on a hot day. there the last pass of
// the picture runs once more, and looks a little beside the pixel.
import * as T from "./three.js";
import { gap, position } from "./track.js";
import { wind } from "./wind.js";

// the four nearest cars and the road.
const most = 5;
// how much the road shimmers. it still dries in the ardennes, and the evening at the coast is mild.
const noon = { spa: 0, spielberg: 1, aurelia: 0.5, vegas: 0, monaco: 0.8, silverstone: 0.5, suzuka: 0.4, interlagos: 0.7, austin: 1, montreal: 0.6, monza: 0.6, miami: 1 };

const warm = { value: Array.from({ length: most }, () => new T.Vector4()) };
const bends = { value: new Float32Array(most) };
const places = Array.from({ length: most }, () => ({ at: new T.Vector3(), wide: 1, high: 1, power: 0, sn: 0, cs: 0 }));
const calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)");
const seen = new T.Vector3();

// where the air is hot in this frame.
function heat(state, track) {
  for (const place of places) place.power = 0;
  if (state.phase === "menu" || calm.matches) return;
  const ahead = ({ s }) => Math.abs(gap(track, state.cars[0].s, s));
  const cars = state.cars.length < most ? state.cars : state.cars.toSorted((a, b) => ahead(a) - ahead(b)).slice(0, most - 1);
  cars.forEach((c, i) => {
    // pipes that end at the side blow under the car.
    const [[right, up, along]] = c.fire?.ends ?? [[1]];
    if (Math.abs(right) > 0.8 || c.finish < 0) return;
    const place = places[i], p = position(track, c.s, c.offset), sn = Math.sin(c.h), cs = Math.cos(c.h), back = along - 0.25;
    place.at.set(p.x + sn * back, p.y + up + 0.22 + p.grade * back, p.z - cs * back);
    place.wide = Math.abs(right) + 0.28;
    place.high = 0.46;
    place.sn = sn;
    place.cs = cs;
    // it rises behind a car that stands or crawls. the wind of the drive tears it away.
    place.power = Math.max(0, (0.35 + 0.65 * c.fire.warm) / (1 + (c.speed / 9) ** 2) - 0.05);
  });
  const road = places[most - 1], p = position(track, state.cars[0].s + 290, 0);
  road.at.set(p.x, p.y + 0.7, p.z);
  road.wide = 12;
  road.high = 1.5;
  road.power = noon[track.key];
}

// one sheet over each hot place, on the screen.
const shape = new T.BufferGeometry(), corners = new T.Float32BufferAttribute(new Float32Array(most * 12), 3);
shape.setAttribute("position", corners.setUsage(T.DynamicDrawUsage));
shape.setIndex(places.flatMap((_, i) => [0, 1, 2, 2, 1, 3].map((n) => 4 * i + n)));

// where that is on the screen, and whether there is any.
function look(camera) {
  const { elements: lens } = camera.projectionMatrix;
  let count = 0;
  places.forEach(({ at, wide, high, power, sn, cs }, i) => {
    bends.value[i] = 0;
    if (!power) return;
    seen.copy(at).applyMatrix4(camera.matrixWorldInverse);
    const far = -seen.z;
    if (far < 1.5) return;
    const road = i === most - 1, tall = (0.5 * lens[5] * high) / far;
    // the body of a car hides its own hot air from the front.
    const behind = road ? 1 : ((at.x - camera.position.x) * sn - (at.z - camera.position.z) * cs) / far;
    if (behind < 0.3) return;
    warm.value[i].set(0.5 + (0.5 * lens[0] * seen.x) / far, 0.5 + (0.5 * lens[5] * seen.y) / far, (2 * far) / (lens[0] * wide), 1 / tall);
    bends.value[i] = power * (road ? 0.0011 : 0.014 * tall) * Math.min(1, 2 * behind - 0.6);
    const { x, y, z, w } = warm.value[i];
    for (let n = 0; n < 4; n++) corners.setXY(4 * count + n, 2 * (x + (n & 1 ? 1 : -1) / z) - 1, 2 * (y + (n & 2 ? 1 : -1) / w) - 1);
    count++;
  });
  shape.setDrawRange(0, 6 * count);
  corners.needsUpdate = count > 0;
  return count > 0;
}

const shader = `
  uniform vec4 warm[${most}];
  uniform float bends[${most}], flutter;
  // threads of hot air rise and cross each other.
  vec2 swim(vec2 at) {
    vec2 sum = vec2(0.);
    for (int i = 0; i < ${most}; i++) {
      vec2 d = (at - warm[i].xy) * warm[i].zw;
      float part = 1. - dot(d, d), t = 9. * flutter;
      if (bends[i] > 0. && part > 0.)
        sum += bends[i] * min(1., 2. * part) * vec2(sin(9. * d.y - t + 2. * sin(7. * d.x + .3 * t)), .7 * sin(12. * d.x + 5. * d.y - .8 * t));
    }
    return sum;
  }`;

export const haze = { heat, look, shape, shader, uniforms: { warm, bends, flutter: wind.flutter } };
