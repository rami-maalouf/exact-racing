// one wind for everything that can move: smoke, dust, leaves, grass, flags and cloth.
// gusts travel over the land, and each car drags the air behind it along.
import * as T from "./three.js";

export const wind = {
  // seconds, and metres per second between two gusts.
  windTime: { value: 0 },
  windPace: { value: new T.Vector3(2.9, 0, 1.6) },
  // x and z of each car, and the way it moves in metres per second.
  windCars: { value: Array.from({ length: 4 }, () => new T.Vector4()) },
};

T.ShaderChunk.wind = `
  uniform float windTime;
  uniform vec3 windPace;
  uniform vec4 windCars[4];
  // how strong the gusts are at a place, around one.
  float gust(vec3 world) {
    vec2 p = (world.xz - windPace.xz * windTime) / 23.;
    float a = sin(p.x * 1.7 + 1.3 * sin(p.y * 1.1)) + sin(p.y * 2.3 + 1.7 * sin(p.x * .9 + 2.));
    return 1. + .3 * a + .12 * sin(p.x * 7.1 + p.y * 5.3);
  }
  // the air at a place in metres per second.
  vec3 windAt(vec3 world) {
    vec3 air = windPace * gust(world);
    for (int i = 0; i < 4; i++) {
      vec2 away = world.xz - windCars[i].xy, pace = windCars[i].zw;
      float speed = length(pace);
      if (speed < 4.) continue;
      vec2 ahead = pace / speed;
      // most of it moves in the wake, a little is pushed aside at the nose.
      float along = dot(away, ahead), across = dot(away, vec2(-ahead.y, ahead.x));
      float wake = (1. - smoothstep(0., 4., along)) * exp(along * .06 - across * across * .12);
      air.xz += pace * .5 * wake + vec2(-ahead.y, ahead.x) * sign(across) * speed * .14 * wake;
    }
    return air;
  }`;

export function blow(dt) {
  wind.windTime.value += dt;
}
