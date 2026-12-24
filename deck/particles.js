// everything that flies: smoke, dust, stones, blades of grass, sparks and flames. a
// particle is written once, when it is born. from then on the graphics card moves it, so
// a thousand of them cost the processor nothing. there is one pool and one draw call.
import * as T from "./three.js";
import { light } from "./light.js";
import { wind } from "./wind.js";

const room = 1536;
const kinds = { cloud: 0, chip: 1, spark: 2, flame: 3 };

const vertexShader = `
  #include <light>
  #include <wind>
  // the place and the moment of birth, speed and seconds to live, then metres across,
  // metres that it grows, its strength and the height of the ground, and its colour with
  // the kind in front of the point and a random number behind it.
  attribute vec4 birth, push, shape, tone;
  uniform float now;
  uniform vec3 eyePace;
  // metres that the ground rises on a metre to the east and to the south.
  uniform vec2 rise;
  // the player's car: its place, the sine and cosine of its heading.
  uniform vec3 carAt;
  uniform vec2 carWay;
  varying vec2 at, tile;
  varying vec3 toSun, shade, shine, haze, veil;
  varying vec4 tint;
  varying float kind, above;
  // metres to the right of the middle of that car, up and ahead.
  varying vec3 beside;
  void main() {
    float age = now - birth.w, t = age / push.w, seed = fract(tone.w);
    kind = floor(tone.w);
    at = uv * 2. - 1.;
    gl_Position = vec4(2., 2., 2., 1.);
    if (age < 0. || t >= 1.) return;
    vec3 place = birth.xyz, pace = push.xyz, view;
    float size = shape.x, ground = shape.w;
    tint = vec4(tone.rgb, shape.z);
    if (kind == 0. || kind == 3.) {
      // the air stops a cloud soon, and then it goes where the wind goes.
      float slow = kind == 0. ? 2.1 : .4, gone = (1. - exp(-slow * age)) / slow;
      size += shape.y * (1. - exp(-1.5 * age));
      place += pace * gone;
      if (kind == 0.) {
        place += windAt(birth.xyz) * (age - gone) + vec3(0., .16 * age, 0.);
        place += .11 * size * sin(age * vec3(2.1, 1.7, 1.9) + seed * vec3(41., 73., 97.));
        ground += dot(rise, place.xz - birth.xz);
        place.y = max(place.y + dot(rise, place.xz - birth.xz), ground + .36 * size);
      }
      vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
      vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
      vec3 ahead = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
      // a fast cloud is drawn out along its way. a slow one is round and turns.
      vec2 way = vec2(dot(right, pace), dot(up, pace));
      float drawn = kind == 0. ? min(.75, .07 * length(way)) : .5;
      float turn = (kind == 0. && drawn > .05 ? atan(way.y, way.x) + (seed - .5) : seed * 6.283) + age * (seed - .5) * 1.4;
      float sn = sin(turn), cs = cos(turn);
      vec3 across = cs * right + sn * up, high = cs * up - sn * right;
      toSun = vec3(dot(sun, across), dot(sun, high), dot(sun, ahead));
      float number = floor(seed * 4.);
      tile = (vec2(mod(number, 2.), floor(number / 2.)) + mix(vec2(.01), vec2(.99), uv)) / 2.;
      vec3 corner = place + (across * position.x * (1. + drawn) + high * position.y * (1. - .3 * drawn)) * size;
      view = (viewMatrix * vec4(corner, 1.)).xyz;
      // it ends softly on the ground, not on a line.
      above = (corner.y - ground) / (.2 * size);
      vec3 from = corner - carAt;
      beside = vec3(dot(from.xz, vec2(carWay.y, carWay.x)), from.y, dot(from.xz, vec2(carWay.x, -carWay.y)));
      // a flame is there at once, a cloud nearly. it thins out and never fills the whole picture.
      float far = length((viewMatrix * vec4(place, 1.)).xyz);
      tint.a *= (kind == 3. ? 1. : smoothstep(0., .07, age)) * pow(1. - t, 1.4) * smoothstep(.35, 1.1, far / size);
    } else {
      // up, down and once more up, lower. the road takes its speed.
      float drop = pace.y + sqrt(pace.y * pace.y + 19.62 * max(0., place.y - ground)), land = drop / 9.81;
      if (kind == 2.) pace.xz *= exp(-.5 * age);
      if (age < land) {
        place += pace * age - vec3(0., 4.905 * age * age, 0.);
        pace.y -= 9.81 * age;
      } else {
        // a drop of hot metal jumps higher than a stone and keeps more of its speed.
        float after = age - land, slow = kind == 2. ? 1.6 : 3.5, bounce = (kind == 2. ? .5 : .32) * (9.81 * land - pace.y), hop = min(after, bounce / 4.905);
        place.xz += pace.xz * (land + (1. - exp(-slow * after)) / slow);
        place.y = ground + dot(rise, place.xz - birth.xz) + bounce * hop - 4.905 * hop * hop + .3 * size;
        pace = vec3(pace.xz * exp(-slow * after), bounce - 9.81 * hop).xzy;
      }
      // the eye sees a fast thing as a line, because it looks for a moment.
      vec3 middle = (viewMatrix * vec4(place, 1.)).xyz;
      tile = vec2(seed);
      vec3 ray = normalize(middle), trail = mat3(viewMatrix) * (pace - eyePace) * (kind == 2. ? .02 : .008);
      trail -= ray * dot(ray, trail);
      float far = length(trail);
      vec3 along = far > 1e-4 ? trail / far : vec3(cos(seed * 6.3), sin(seed * 6.3), 0.);
      view = middle + along * position.y * (size + far) + cross(ray, along) * position.x * size;
      // a crumb right before the lens would look like a rock.
      if (kind == 1.) tint.a *= min(1., 1.6 * size / (size + far) + .25) * (1. - smoothstep(.8, 1., t)) * smoothstep(1., 3., -middle.z);
      else {
        // white at first, then yellow, orange and a dark red.
        float hot = 1. - t;
        tint.rgb *= mix(mix(vec3(.5, .07, .008), vec3(1., .42, .09), min(1., 2. * hot)), vec3(1.5, 1.25, .95), max(0., 2. * hot - 1.)) * hot * hot;
      }
    }
    if (kind < 1.5) {
      shade = ambient(vec3(0., 1., 0.));
      shine = sunlight * sunReach(place);
      Air between = airTo(place);
      haze = between.through;
      veil = between.added;
    }
    gl_Position = projectionMatrix * vec4(view, 1.);
  }`;

const fragmentShader = `
  uniform sampler2D puffs;
  varying vec2 at, tile;
  varying vec3 toSun, shade, shine, haze, veil;
  varying vec4 tint;
  varying float kind, above;
  varying vec3 beside;
  // the box that the body of the player's car fills: half the width, the height and half the length.
  uniform vec3 hull;
  void main() {
    float r = dot(at, at);
    vec3 colour = tint.rgb;
    float cover = tint.a;
    if (kind < .5) {
      vec4 puff = texture2D(puffs, tile);
      vec2 side = puff.xy * 2. - 1.;
      // light from the side falls on one flank. with the sun behind it, a thin edge glows
      // and a thick middle is dark.
      float body = puff.b * mix(1.9 - 1.7 * puff.a, 1.25, smoothstep(-.25, .25, toSun.z));
      float lit = max(0., .55 * puff.b + .9 * dot(side, toSun.xy) + abs(toSun.z) * (body - puff.b));
      // light that goes through many grains also reaches the side in the shade.
      colour *= shine * (.13 + lit) + shade * (.62 + .6 * puff.b * puff.b);
      // a flat puff must not cut through the body, so it thins out on the last half metre before it.
      vec3 away = abs(beside - vec3(0., .5 * hull.y, 0.)) - hull * vec3(1., .5, 1.);
      cover *= smoothstep(0., .5, max(away.x, max(away.y, away.z)));
      // light adds up before the eye sees it, so a thin veil counts for less.
      cover = pow(cover * puff.a * smoothstep(0., 1., above), 1.35);
    } else if (kind < 1.5) {
      // no stone is round.
      r *= 1. + .4 * sin(3. * atan(at.y, at.x) + 40. * tile.x);
      colour *= shade + shine * (.45 + .35 * at.y);
      cover *= 1. - smoothstep(.6, 1., r);
    } else if (kind < 2.5) {
      colour *= exp(-3. * at.x * at.x) * (1. - smoothstep(.5, 1., at.y * at.y));
    } else {
      float gas = texture2D(puffs, tile).a;
      colour *= max(0., 1. - r) * gas * gas * 1.6;
    }
    if (cover < .004) discard;
    if (kind < 1.5) colour = colour * haze + veil;
    gl_FragColor = vec4(colour, 1.);
    #include <colorspace_fragment>
    // smoke covers what is behind it. fire adds its light, and covers a little, because the
    // alpha also tells the picture that nothing of the last frame may stay here.
    gl_FragColor *= cover;
    if (kind > 1.5) gl_FragColor.a = min(.6, dot(colour, vec3(.3)) * cover);
  }`;

export function particles(scene) {
  const plane = new T.PlaneGeometry(1, 1), geometry = new T.InstancedBufferGeometry();
  geometry.index = plane.index;
  geometry.setAttribute("position", plane.attributes.position);
  geometry.setAttribute("uv", plane.attributes.uv);
  const parts = ["birth", "push", "shape", "tone"].map((name) => {
    const part = new T.InstancedBufferAttribute(new Float32Array(4 * room), 4).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute(name, part);
    return part;
  });
  const puffs = new T.TextureLoader().load(new URL("./puffs.webp", import.meta.url).href, undefined, undefined, () => {
    puffs.image = new ImageData(1, 1);
    puffs.needsUpdate = true;
  });
  const uniforms = {
    ...light, ...wind, now: { value: 0 }, eyePace: { value: new T.Vector3() }, rise: { value: new T.Vector2() }, puffs: { value: puffs },
    carAt: { value: new T.Vector3() }, carWay: { value: new T.Vector2() }, hull: { value: new T.Vector3() },
  };
  const material = new T.ShaderMaterial({
    uniforms, vertexShader, fragmentShader,
    transparent: true, depthWrite: false, premultipliedAlpha: true,
    blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.ZeroFactor,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 1;
  scene.add(mesh);
  const lastEye = new T.Vector3(), way = new T.Vector3();
  let next = 0, fresh = 0, until = 0, span = 0;

  function clear() {
    geometry.instanceCount = next = fresh = until = 0;
    uniforms.now.value = 0;
    mesh.visible = false;
    parts[0].array.fill(-1e6);
  }
  clear();

  return {
    clear,
    begin(dt) {
      uniforms.now.value += dt;
    },
    // the player's car stands here, with the sine and cosine of its heading, and fills this box.
    body(x, y, z, sn, cs, hull) {
      uniforms.carAt.value.set(x, y, z);
      uniforms.carWay.value.set(sn, cs);
      uniforms.hull.value.copy(hull);
    },
    // what a moving car throws was born on its way since the last picture, not all at its end.
    along(vx, vy, vz, seconds) {
      way.set(vx, vy, vz);
      span = seconds;
    },
    // ground: the height of the ground below. size and more: metres now, and metres that it
    // grows. strength: how much it covers. tone: a linear colour, above one if it glows.
    add(kind, x, y, z, vx, vy, vz, life, size, more, strength, ground, tone) {
      const back = span * Math.random(), now = uniforms.now.value - back, k = 4 * next, [birth, push, shape, tint] = parts;
      birth.array[k] = x - way.x * back;
      birth.array[k + 1] = y - way.y * back;
      birth.array[k + 2] = z - way.z * back;
      birth.array[k + 3] = now;
      // who keeps half of the speed of the car also keeps half of its climb.
      const share = (vx * way.x + vz * way.z) / Math.max(1, way.x * way.x + way.z * way.z);
      push.array[k] = vx;
      push.array[k + 1] = vy + way.y * share;
      push.array[k + 2] = vz;
      push.array[k + 3] = life;
      shape.array[k] = size;
      shape.array[k + 1] = more;
      shape.array[k + 2] = strength;
      shape.array[k + 3] = ground - way.y * back;
      tint.array[k] = tone.r;
      tint.array[k + 1] = tone.g;
      tint.array[k + 2] = tone.b;
      tint.array[k + 3] = kinds[kind] + 0.998 * Math.random();
      next = (next + 1) % room;
      fresh++;
      geometry.instanceCount = Math.min(room, Math.max(geometry.instanceCount, next || room));
      until = Math.max(until, now + life);
    },
    // after the births of a frame. it sends only the new ones. road: the ground at the player.
    draw(dt, camera, { h, grade, bank }) {
      uniforms.rise.value.set(grade * Math.sin(h) + bank * Math.cos(h), bank * Math.sin(h) - grade * Math.cos(h));
      if (dt > 0) uniforms.eyePace.value.subVectors(camera.position, lastEye).divideScalar(dt);
      lastEye.copy(camera.position);
      mesh.visible = uniforms.now.value < until;
      if (!fresh) return;
      const from = next - fresh;
      for (const part of parts) {
        part.clearUpdateRanges();
        if (fresh < room) {
          part.addUpdateRange(4 * Math.max(0, from), 4 * (next - Math.max(0, from)));
          if (from < 0) part.addUpdateRange(4 * (room + from), -4 * from);
        }
        part.needsUpdate = true;
      }
      fresh = 0;
    },
  };
}
