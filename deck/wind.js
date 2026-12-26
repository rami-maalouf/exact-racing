// one wind for everything that can move: smoke, dust, leaves, grass, flags and cloth.
//
// a shader writes `#include <wind>` and takes `uniforms: { ...wind }`. gusts are a pattern
// that travels over the land with the air, so a row of trees bends one after another. each
// car drags the air behind it along, so smoke rolls and grass shakes when it has passed.
import * as T from "./three.js";

// how many cars move the air and the crowd: the nearest ones. every leaf and every blade of grass asks all of them.
const strong = 6;

export const wind = {
  // which way the air moves and how hard it pushes. one is a fresh breeze of 8 m/s.
  breeze: { value: new T.Vector2(0.33, 0.27) },
  // how far the pattern of the gusts has travelled, and the clock of the small motion.
  drift: { value: new T.Vector2() },
  flutter: { value: 0 },
  // x and z of these cars, and the way it moves in metres per second.
  windCars: { value: Array.from({ length: strong }, () => new T.Vector4()) },
};

// the pattern repeats after this many metres, the clock after this many seconds.
const lap = 1000, day = 200 * Math.PI;

T.ShaderChunk.wind = `
#ifndef WIND
#define WIND
  uniform vec2 breeze, drift;
  uniform float flutter;
  uniform vec4 windCars[${strong}];

  // the push of the air at a place, between nothing and twice its mean.
  float gust(vec2 ground) {
    vec2 p = (ground - drift) * ${((2 * Math.PI) / lap).toFixed(8)};
    float slow = sin(p.x * 10. + p.y * 5.) * sin(p.y * 10. - p.x * 3. + 1.3);
    return 1. + .5 * slow + .3 * sin(p.x * 25. - p.y * 15. + 2. * slow);
  }

  // the air that the cars drag along and push aside, in metres per second. a wake grows
  // wider and dies within two seconds. reach: square metres beside the car.
  vec2 wake(vec2 ground, float reach) {
    vec2 air = vec2(0.);
    for (int i = 0; i < ${strong}; i++) {
      float speed = length(windCars[i].zw);
      if (speed < 4.) continue;
      vec2 ahead = windCars[i].zw / speed, side = vec2(-ahead.y, ahead.x), away = ground - windCars[i].xy;
      float since = -dot(away, ahead) / speed, across = dot(away, side), later = max(0., since);
      float left = smoothstep(-.06, .04, since) * exp(-1.3 * later - across * across / (reach * (1. + 5. * later)));
      air += speed * left * (.45 * ahead + .16 * sign(across) * side);
    }
    return air;
  }

  // the air at a place in metres per second.
  vec3 windAt(vec3 world) {
    vec2 air = 8. * breeze * gust(world.xz) + wake(world.xz, 5.);
    return vec3(air.x, 0., air.y);
  }

  // how far a thing moves that stands on the ground and is this high. it leans with the
  // gust, swings back in its own time and shakes when a car has passed. a stiff one of that
  // many metres bends by a tenth.
  vec2 bend(vec2 root, float high, float stiff, float phase) {
    float part = high * high / stiff * .1;
    float swing = .3 * sin(flutter * 1.7 + phase) + .13 * sin(flutter * 2.9 + phase * 1.7);
    vec2 air = breeze * gust(root) * (1. + swing) + vec2(-breeze.y, breeze.x) * .3 * sin(flutter * 1.3 + phase * 2.);
    return part * (air + .16 * wake(root, 70.) * (.7 + .5 * sin(flutter * 11. + phase)));
  }
#endif
`;

const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)");
const mean = wind.breeze.value.clone();
// move the air on.
export function blow(dt) {
  const { breeze, drift, flutter } = wind;
  breeze.value.copy(mean).multiplyScalar(still.matches ? 0.25 : 1);
  drift.value.addScaledVector(breeze.value, 11 * dt);
  drift.value.set(drift.value.x % lap, drift.value.y % lap);
  flutter.value = (flutter.value + dt) % day;
}
