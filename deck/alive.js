// what lives around the road: the helicopter of the television, which follows the car, and
// birds that sit beside the road and leave when a car comes. the processor moves one point
// for each of them, the graphics card does the rest.
import { haze } from "./haze.js";
import { light } from "./light.js";
import * as T from "./three.js";
import { position } from "./track.js";
import { wind } from "./wind.js";

const { clamp, lerp } = T.MathUtils;

// where the helicopter flies: ahead of the car and beside the road, so that its camera sees
// the car come. it is late like everything heavy that hangs in the air.
export function flight() {
  const at = new T.Vector3(), pace = new T.Vector3(), goal = new T.Vector3(), push = new T.Vector3();
  let known = null;
  function step(state, track, dt) {
    const car = state.cars[0], p = position(track, car.s + 230 + 2.2 * Math.max(0, car.speed), 105);
    goal.set(p.x, p.y + 46, p.z);
    if (known !== track || at.distanceToSquared(goal) > 700 ** 2) {
      known = track;
      at.copy(goal);
      pace.set(0, 0, 0);
    }
    // a soft spring without a swing. it reaches its place after some four seconds.
    push.subVectors(goal, at).multiplyScalar(0.5).addScaledVector(pace, -1.42).clampLength(0, 11);
    pace.addScaledVector(push, dt);
    at.addScaledVector(pace, dt);
    return at;
  }
  return { at, pace, push, step };
}

const paint = (geometry, r, g, b) => {
  geometry.deleteAttribute("uv");
  const { count } = geometry.attributes.position, colours = new Float32Array(3 * count);
  for (let i = 0; i < count; i++) colours.set([r, g, b], 3 * i);
  return geometry.setAttribute("color", new T.BufferAttribute(colours, 3));
};

function helicopter(scene) {
  const white = [0.72, 0.73, 0.75], red = [0.5, 0.02, 0.025], dark = [0.02, 0.022, 0.026];
  const box = (w, h, d, x, y, z, tone) => paint(new T.BoxGeometry(w, h, d).translate(x, y, z), ...tone);
  const tube = (a, b, length, x, y, z, tone) =>
    paint(new T.CylinderGeometry(a, b, length, 8).rotateX(-Math.PI / 2).translate(x, y, z), ...tone);
  const cabin = paint(new T.SphereGeometry(1, 16, 12).scale(0.88, 0.95, 2.1).translate(0, 0, 0.7), ...white);
  // the glass of the nose, and a red belt around the cabin.
  const { position: point, color } = cabin.attributes;
  for (let i = 0; i < point.count; i++) {
    const y = point.getY(i), z = point.getZ(i);
    if (z > 1.35 && y > -0.35) color.setXYZ(i, ...dark);
    else if (y < -0.2 && y > -0.6) color.setXYZ(i, ...red);
  }
  const parts = [
    cabin, box(0.75, 0.55, 2.1, 0, 0.95, -0.05, white), tube(0.3, 0.14, 4.7, 0, 0.42, -3.4, white),
    box(0.08, 1.35, 0.62, 0, 0.98, -5.65, red), box(1.8, 0.05, 0.42, 0, 0.45, -4.9, red),
    tube(0.045, 0.045, 3.2, -0.98, -1.36, 0.45, dark), tube(0.045, 0.045, 3.2, 0.98, -1.36, 0.45, dark),
    ...[-0.5, 1.3].map((z) => box(1.96, 0.05, 0.07, 0, -1.05, z, dark)), box(0.12, 0.45, 0.12, 0, 1.4, 0.1, dark),
    paint(new T.SphereGeometry(0.27, 10, 8).translate(0, -1.02, 2.0), ...dark),
  ];
  const body = new T.Mesh(
    T.mergeGeometries(parts.map((part) => (part.index ? part.toNonIndexed() : part))),
    new T.ShaderMaterial({
      uniforms: { ...light },
      vertexShader: `
        #include <light>
        attribute vec3 color;
        varying vec3 lit, haze, veil;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.);
          vec3 n = normalize(mat3(modelMatrix) * normal);
          lit = color * (ambient(n) + sunlight * max(0., dot(n, sun)));
          lit += .05 * skyLight(reflect(normalize(world.xyz - cameraPosition), n));
          Air between = airTo(world.xyz);
          haze = between.through;
          veil = between.added;
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: `
        varying vec3 lit, haze, veil;
        void main() {
          gl_FragColor = vec4(lit * haze + veil, 1.);
          #include <colorspace_fragment>
        }`,
    }),
  );
  // the blades turn too fast to be seen: a thin veil with a few darker lines.
  const rotor = new T.Mesh(
    new T.CircleGeometry(5.3, 40).rotateX(-Math.PI / 2).translate(0, 1.62, 0.1),
    new T.ShaderMaterial({
      uniforms: { ...wind }, transparent: true, depthWrite: false, side: T.DoubleSide,
      blending: T.CustomBlending, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneMinusSrcAlphaFactor,
      vertexShader: `
        varying vec2 at;
        void main() {
          at = position.xz + vec2(0., -.1);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        #include <wind>
        varying vec2 at;
        void main() {
          float line = abs(sin(1.5 * atan(at.y, at.x) + 23. * flutter));
          gl_FragColor = vec4(vec3(.03), .2 + .55 * pow(line, 30.));
          #include <colorspace_fragment>
        }`,
    }),
  );
  const group = new T.Group();
  group.add(body, rotor);
  group.visible = false;
  scene.add(group);
  const { at, pace, push, step } = flight(), nose = new T.Vector3();
  let turn = 0;
  return (state, track, dt) => {
    const car = state.cars[0];
    step(state, track, dt);
    group.position.copy(at);
    group.visible = true;
    // it looks where it flies, and at the car when it hangs still. it leans into what pushes it.
    const speed = pace.length(), p = position(track, car.s, car.offset);
    nose.set(p.x - at.x, 0, p.z - at.z).normalize().multiplyScalar(4).add(pace);
    const want = Math.atan2(nose.x, nose.z), off = Math.atan2(Math.sin(want - turn), Math.cos(want - turn));
    turn += off * (dt > 0 ? 1 - Math.exp(-1.6 * dt) : 1);
    const sn = Math.sin(turn), cs = Math.cos(turn);
    group.rotation.set(clamp(0.04 * (push.x * sn + push.z * cs) + 0.0028 * speed, -0.3, 0.35), turn, clamp(-0.05 * (push.x * cs - push.z * sn), -0.4, 0.4), "YXZ");
    return at;
  };
}

// one flock that waits ahead of the car. when the car has passed, it waits at the next place.
function birds(scene) {
  const many = 18, every = 640;
  // the nose, the tail, two sides and the back, then the two wings.
  const points = [0, 0.02, 0.2, 0, 0.03, -0.25, -0.055, 0, 0, 0.055, 0, 0, 0, 0.07, 0.02, -0.04, 0.035, 0.1, -0.04, 0.035, -0.1, -0.4, 0.035, -0.06, 0.04, 0.035, 0.1, 0.04, 0.035, -0.1, 0.4, 0.035, -0.06];
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geometry.setIndex([0, 4, 2, 0, 3, 4, 1, 2, 4, 1, 4, 3, 5, 7, 6, 8, 9, 10]);
  geometry.setAttribute("own", new T.InstancedBufferAttribute(Float32Array.from({ length: 4 * many }, () => Math.random()), 4));
  geometry.instanceCount = many;
  const uniforms = { ...light, home: { value: new T.Vector3() }, away: { value: new T.Vector2(1, 0) }, since: { value: -1 } };
  const flock = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      uniforms,
      side: T.DoubleSide,
      vertexShader: `
        #include <light>
        attribute vec4 own;
        uniform vec3 home;
        uniform vec2 away;
        // seconds since a car scared them. below zero they sit.
        uniform float since;
        varying vec3 ink, haze, veil;
        void main() {
          float t = max(0., since - .4 * own.x), open = smoothstep(0., .14, t);
          vec2 side = vec2(-away.y, away.x), way = normalize(away + side * (own.z - .5) * .8);
          // each one starts from its own place, slowly at first.
          vec3 place = home + vec3(6. * (own.x - .5), 0., 6. * (own.y - .5));
          place.xz += way * (9. + 5. * own.w) * (t - (1. - exp(-1.7 * t)) / 1.7);
          place.y += (2.9 + 2.6 * own.y) * (t - (1. - exp(-2.5 * t)) / 2.5) + .5 * sin(t * 1.4 + own.z * 6.) * min(1., .5 * t);
          float turn = own.w * 6.283, beat = sin(t * (43. + 14. * own.y) + turn);
          vec2 nose = mix(vec2(cos(turn), sin(turn)), way, open);
          vec3 p = position;
          float wing = step(.2, abs(p.x));
          p.x *= mix(1. - .8 * wing, 1. - .13 * wing * abs(beat), open);
          p.y += wing * open * (.22 * beat + .04) + .06;
          p *= 1.3 + .4 * own.z;
          vec3 world = place + vec3(nose.x * p.z - nose.y * p.x, p.y, nose.y * p.z + nose.x * p.x);
          // pigeons: grey, and pale below the wings.
          ink = (.06 + .3 * own.x * own.x + .3 * wing * open * step(0., beat)) * (ambient(vec3(0., 1., 0.)) + .6 * sunlight);
          Air between = airTo(world);
          haze = between.through;
          veil = between.added;
          gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
        }`,
      fragmentShader: `
        varying vec3 ink, haze, veil;
        void main() {
          // nothing of a bird stays where it was in the last frame.
          gl_FragColor = vec4(ink * haze + veil, .3);
          #include <colorspace_fragment>
        }`,
    }),
  );
  flock.frustumCulled = false;
  scene.add(flock);
  let nest = null, seen = 0;
  const gap = (track, from, to) => ((to - from + 1.5 * track.length) % track.length) - 0.5 * track.length;
  // a free strip beside the road, the same for every lap.
  function settle(track, s) {
    const count = Math.floor(track.length / every);
    for (let i = 0; i <= count; i++) {
      const k = (Math.floor(s / every) + i) % count, own = Math.sin(12.9898 * (k + 1)) * 43758.5453, luck = own - Math.floor(own);
      const at = (k + 0.2 + 0.6 * luck) * every, p = track.at(at), side = luck > 0.5 ? 1 : -1;
      if (gap(track, s, at) < 90) continue;
      const room = ((side < 0 ? p.left?.wall : p.right?.wall) ?? p.half + 6) - p.half;
      if (room < 5) continue;
      const q = position(track, at, side * (p.half + Math.min(11, room - 3)));
      uniforms.home.value.set(q.x, q.y, q.z);
      // they flee along the road and a little away from it, so the driver sees them in the sky.
      uniforms.away.value.set(0.4 * side * Math.cos(p.h) + Math.sin(p.h), 0.4 * side * Math.sin(p.h) - Math.cos(p.h)).normalize();
      uniforms.since.value = -1;
      nest = { track, s: at };
      return;
    }
    nest = { track, s: NaN };
  }
  return (state, track, dt) => {
    const { since } = uniforms, car = state.cars[0];
    // they sit at the next place when the car has passed. while that is far away, or after a
    // jump of the car, there may be a nearer one.
    let ahead = nest ? gap(track, car.s, nest.s) : 0;
    const far = ahead < -30 || (ahead > 330 && Math.abs(gap(track, seen, car.s)) > 20);
    if (nest?.track !== track || since.value > 9 || (since.value < 0 && far)) {
      settle(track, car.s);
      seen = car.s;
      ahead = gap(track, car.s, nest.s);
    }
    if (since.value >= 0) since.value += dt;
    else for (const c of state.cars) if (Math.abs(gap(track, c.s, nest.s)) < 20 + 1.3 * Math.abs(c.speed)) since.value = 0;
    // on the grid too, so that their shader is ready before the race.
    flock.visible = state.phase === "grid" || Math.abs(ahead) < 330;
  };
}

export function life(scene) {
  const fly = helicopter(scene), flutter = birds(scene);
  // after the picture knows where the cars are. the sound finds the helicopter in the state.
  return (state, track, dt) => {
    haze.heat(state, track);
    // the garage can draw before the simulation has a car.
    if (!state.cars.length) return;
    if (state.paused) dt = 0;
    state.helicopter = fly(state, track, dt);
    flutter(state, track, dt);
  };
}
