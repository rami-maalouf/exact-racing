import * as T from "../three.js";
import { light } from "../light.js";
import { layers } from "../layers.js";
import { lay } from "./plan.js";
import { tubes } from "../tubes.js";
import { PAN } from "./saltworks.js";

const here = (name) => new URL(name, import.meta.url).href;

// one material for all that is built: it picks a cell of the sheet for each bay
// of each storey, paints it, and lights it with the picture of the light. `mirror` makes a second one from it, for what
// stands upside down in the still water of the salt pans.
function plaster(size) {
  const lamp = new T.TextureLoader().load(new URL("lamp.webp", import.meta.url).href, undefined, undefined, () => {
    lamp.image = new ImageData(1, 1);
    lamp.needsUpdate = true;
  });
  lamp.flipY = lamp.generateMipmaps = false;
  lamp.minFilter = T.LinearFilter;
  const material = new T.ShaderMaterial({
    uniforms: {
      ...light,
      fronts: { value: layers(here("fronts.webp"), 128, 61, T.SRGBColorSpace) },
      relief: { value: layers(here("relief.webp"), 128, 61) },
      lamp: { value: lamp },
      lampSize: { value: new T.Vector2(...size) },
    },
    vertexShader: `
      #include <light>
      #ifdef STILL
        #include <sink>
      #endif
      attribute vec4 paint, skin;
      attribute vec2 coord, spot;
      uniform vec2 lampSize;
      varying vec2 bay, lampAt;
      varying vec3 world, through, added;
      flat varying vec4 look;
      flat varying vec3 colour, beam, facing;
      flat varying float shutter, turned, ahead;
      vec3 linear(vec3 c) { return pow(c, vec3(2.2)); }
      void main() {
        world = position;
        #ifdef STILL
          world.y = 2. * STILL - max(world.y, STILL);
        #endif
        bay = coord;
        lampAt = spot / lampSize;
        look = skin * 255.;
        // the sheet holds plaster that sends back four fifths of the light. the evening sun is deep gold, so the paint gives a little of its own warmth back.
        colour = linear(paint.rgb) * vec3(1.16, 1.18, 1.42);
        shutter = paint.a * 255.;
        facing = normalize(normal);
        beam = sunlight * max(dot(facing, sun), 0.);
        // the sheet knows the sun from the left and from straight ahead. from the right is the left in a mirror.
        vec3 right = abs(facing.y) > .9 ? vec3(1., 0., 0.) : normalize(cross(vec3(0., 1., 0.), facing));
        ahead = step(.77, dot(facing, sun));
        turned = step(0., dot(sun, right)) == ahead ? 1. : -1.;
        Air a = airTo(world);
        through = a.through;
        added = a.added;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
        #ifdef STILL
          sink(world);
        #endif
      }`,
    fragmentShader: `
      precision highp sampler2DArray;
      #include <light>
      #ifdef STILL
        #include <brine>
      #endif
      varying vec2 bay, lampAt;
      varying vec3 world, through, added;
      flat varying vec4 look;
      flat varying vec3 colour, beam, facing;
      flat varying float shutter, turned, ahead;
      uniform sampler2DArray fronts, relief;
      uniform sampler2D lamp;

      // the paint of shutters: greens of this coast first, then brown, cream, blue, olive and white.
      const vec3 tones[8] = vec3[8](vec3(.07, .25, .13), vec3(.13, .36, .27), vec3(.22, .45, .46), vec3(.33, .15, .08),
        vec3(.70, .64, .52), vec3(.10, .24, .42), vec3(.27, .36, .18), vec3(.90, .87, .80));
      const int windows[32] = int[32](0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 3, 4, 5, 5, 6, 6, 7, 7);

      uint dice(uint a, uint b, uint c) {
        uint h = a * 374761393u + b * 668265263u + c * 2246822519u;
        h = (h ^ (h >> 13)) * 1274126177u;
        return h ^ (h >> 16);
      }
      // which cell of the sheet this bay shows.
      float cell(ivec2 at) {
        int skin = int(look.x + .5);
        if (skin > 31) return float(skin);
        uint house = uint(look.y + .5);
        uint column = dice(house, uint(at.x + 64), 7u);
        uint here = dice(house, uint(at.x + 64), uint(at.y + 64));
        if (at.y == 0 && look.z > .5) {
          uint k = column % 12u;
          return k < 4u ? 40. + float(k % 3u) : k < 5u ? 43. : k < 8u ? 44. : k < 9u ? 45. : k < 10u ? 46. : 47.;
        }
        // a stair or a neighbour behind the wall leaves a whole column without windows.
        if (column % 7u == 0u) return column % 5u == 0u ? 33. : 32.;
        if (column % 13u == 1u) return 35.;
        return float(skin + windows[here % 32u]);
      }

      void main() {
        ivec2 which = ivec2(floor(bay));
        float layer = cell(which);
        vec3 at = vec3(bay.x * turned, -bay.y, layer);
        vec3 c = texture(fronts, at).rgb;
        vec3 r = texture(relief, at).rgb;
        vec3 l = texture2D(lamp, lampAt).rgb;
        float wall = smoothstep(.74, .92, r.b);
        float leaf = 1. - smoothstep(.1, .18, abs(r.b - .66));
        // the ground floor is darker where hands and rain reach it, with a course of stone above.
        vec3 plaster = colour;
        if (look.x < 31.5) plaster *= which.y == 0 ? .74 : 1. - .16 * (1. - smoothstep(0., .5, bay.y - 1.));
        if (look.x < 31.5 && abs(bay.y - 1.02) < .035) plaster = vec3(.95, .86, .70);
        c *= mix(vec3(1.), plaster, wall) * mix(vec3(1.), tones[int(shutter + .5) & 7] * 1.7, leaf);
        float share = mix(r.r, r.g, ahead) * 2.;
        float open = l.g * l.g;
        vec3 lit = c * (skyAbove * open + beam * share * l.r + sunlight * vec3(1., .82, .62) * l.b * l.b * .5);
        // awnings, parasols and flags let a part of the sun through.
        lit += c * sunlight * (look.w / 255.);
        float glass = 1. - smoothstep(.06, .26, r.b);
        if (glass > 0.) {
          // no two panes hang quite straight, so each shows another piece of the sky.
          uint h = dice(uint(look.y + .5), uint(which.x + 64), uint(which.y + 80));
          vec3 lean = vec3(float(h & 255u), float((h >> 8) & 255u), float((h >> 16) & 255u)) / 255. - .5;
          vec3 way = normalize(world - cameraPosition);
          vec3 n = normalize(facing + lean * .05);
          vec3 ray = reflect(way, n);
          float mirror = .06 + .94 * pow(1. - max(dot(-way, n), 0.), 5.);
          float blaze = pow(max(dot(ray, sun), 0.), 900.) * 30.;
          lit += glass * mirror * (skyLight(ray, .1) + sunlight * blaze * l.r) * min(1., open * 2.);
        }
        lit = lit * through + added;
        #ifdef STILL
          vec4 w;
          float reach;
          vec3 spot = mix(cameraPosition, world, (cameraPosition.y - STILL) / (cameraPosition.y - world.y));
          vec4 own = brine(spot.xz, normalize(cameraPosition - world), w, reach);
          lit = own.rgb + lit * own.a;
        #endif
        gl_FragColor = vec4(lit, 1.);
        #include <colorspace_fragment>
      }`,
  });
  const mirror = (ripples) => {
    const still = material.clone();
    Object.assign(still, { uniforms: { ...material.uniforms, ...ripples }, defines: { STILL: `(${PAN})` }, side: T.BackSide, transparent: true, depthWrite: false });
    return still;
  };
  return { material, mirror };
}

// the triangles in eight groups that lie together, so that the graphics card skips the houses beside and behind the eye.
// three times each group falls apart in the middle of its longer side.
async function quarters(index, position, turn) {
  const count = index.length / 3;
  const middle = [0, 2].map((axis) => Float32Array.from({ length: count }, (_, i) => {
    const at = (k) => position[index[i * 3 + k] * 3 + axis];
    return (at(0) + at(1) + at(2)) / 3;
  }));
  let groups = [Uint32Array.from({ length: count }, (_, i) => i)];
  for (let round = 0; round < 3; round++) {
    await turn();
    groups = groups.flatMap((group) => {
      const sides = middle.map((values) => Float32Array.from(group, (i) => values[i]).sort());
      const width = sides.map((values) => values.at(-1) - values[0]);
      const axis = width[0] > width[1] ? 0 : 1;
      const edge = sides[axis][group.length >> 1];
      return [group.filter((i) => middle[axis][i] < edge), group.filter((i) => middle[axis][i] >= edge)];
    });
  }
  const sorted = new index.constructor(index.length), spot = new T.Vector3();
  let to = 0;
  return groups.map((group) => {
    const box = new T.Box3(), start = to;
    for (const i of group)
      for (let k = 0; k < 3; k++, to++) {
        sorted[to] = index[i * 3 + k];
        box.expandByPoint(spot.fromArray(position, sorted[to] * 3));
      }
    return { sorted, start, count: to - start, ball: box.getBoundingSphere(new T.Sphere()) };
  });
}

export async function town(scene, lists, turn) {
  const mason = lay(lists);
  await turn();
  const built = mason.finish(512);
  await turn();
  const shape = new T.BufferGeometry();
  const put = (name, array, size, normalized = false) => shape.setAttribute(name, new T.BufferAttribute(array, size, normalized));
  put("position", built.position, 3);
  put("normal", built.normal, 4, true);
  put("coord", built.coord, 2);
  put("spot", built.spot, 2);
  put("paint", built.paint, 4, true);
  put("skin", built.skin, 4, true);
  const { material, mirror } = plaster(built.size);
  let order;
  for (const { sorted, start, count, ball } of await quarters(built.index, built.position, turn)) {
    order ??= new T.BufferAttribute(sorted, 1);
    const group = new T.BufferGeometry();
    for (const name in shape.attributes) group.setAttribute(name, shape.attributes[name]);
    group.setIndex(order).setDrawRange(start, count);
    group.boundingSphere = ball;
    const mesh = new T.Mesh(group, material);
    mesh.name = "town";
    scene.add(mesh);
  }
  tubes(scene, [...mason.tubes, ...mason.flock]);
  // the same faces and birds once more, upside down in the salt pans.
  const upturned = ([x, y, z, r]) => [x, 2 * PAN - Math.max(y, PAN), z, r];
  const reflect = (ripples) => {
    // the pans lie north of the pits and the lagoon south of them, so the eye seldom needs both.
    const south = built.sunk.findIndex((corner) => built.position[corner * 3 + 2] > 30),
      order = new T.BufferAttribute(built.sunk, 1),
      material = mirror(ripples);
    for (const [from, to, ball] of [[0, south, [130, 0, -140, 150]], [south, built.sunk.length, [270, 0, 70, 90]]]) {
      const sunk = new T.BufferGeometry();
      for (const name in shape.attributes) sunk.setAttribute(name, shape.attributes[name]);
      sunk.setIndex(order).setDrawRange(from, to - from);
      sunk.boundingSphere = new T.Sphere(new T.Vector3(...ball), ball[3]);
      const still = new T.Mesh(sunk, material);
      still.name = "sunk town";
      still.renderOrder = 1;
      scene.add(still);
    }
    tubes(scene, mason.flock.map(([a, b, paint]) => [upturned(a), upturned(b), paint]), true);
  };
  return { afloat: mason.afloat, reflect };
}
