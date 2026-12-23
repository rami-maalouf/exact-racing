import * as T from "../three.js";
import { light } from "../light.js";
import { Mason } from "./built.js";

const here = (name) => new URL(name, import.meta.url).href;

// a tall strip of square cells becomes the layers of one texture. each cell
// repeats on its own, so neither a wall nor a far mip level sees its neighbour.
function layers(name, colorSpace = T.NoColorSpace) {
  const side = 128;
  const map = new T.DataArrayTexture(null, side, side, 60);
  map.colorSpace = colorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  new T.ImageBitmapLoader().setOptions({ colorSpaceConversion: "none" }).load(here(name), (picture) => {
    map.image.data = picture;
    map.needsUpdate = true;
  });
  return map;
}

// one material for all that is built: it picks a cell of the sheet for each bay
// of each storey, paints it, and lights it with the picture of the light.
function plaster() {
  const lamp = new T.DataTexture(new Uint8Array([255, 128, 40, 255]), 1, 1);
  lamp.needsUpdate = true;
  return new T.ShaderMaterial({
    uniforms: {
      ...light,
      fronts: { value: layers("fronts.webp", T.SRGBColorSpace) },
      relief: { value: layers("relief.webp") },
      lamp: { value: lamp },
      lampSize: { value: new T.Vector2(1, 1) },
    },
    vertexShader: `
      #include <light>
      attribute vec4 paint, skin;
      attribute vec2 coord, spot;
      uniform vec2 lampSize;
      varying vec2 bay, lampAt;
      varying vec3 world, through, added;
      flat varying vec4 look;
      flat varying vec3 colour, sky, beam, facing;
      flat varying float shutter, turned, ahead;
      vec3 linear(vec3 c) { return pow(c, vec3(2.2)); }
      void main() {
        world = position;
        bay = coord;
        lampAt = spot / lampSize;
        look = skin * 255.;
        // the sheet holds plaster that sends back four fifths of the light.
        colour = linear(paint.rgb) * 1.25;
        shutter = paint.a * 255.;
        facing = normalize(normal);
        sky = ambient(facing);
        beam = sunlight * max(dot(facing, sun), 0.);
        // the sheet knows the sun from the left and from straight ahead. from the right is the left in a mirror.
        vec3 right = abs(facing.y) > .9 ? vec3(1., 0., 0.) : normalize(cross(vec3(0., 1., 0.), facing));
        ahead = step(.77, dot(facing, sun));
        turned = step(0., dot(sun, right)) == ahead ? 1. : -1.;
        Air a = airTo(position);
        through = a.through;
        added = a.added;
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      precision highp sampler2DArray;
      #include <light>
      varying vec2 bay, lampAt;
      varying vec3 world, through, added;
      flat varying vec4 look;
      flat varying vec3 colour, sky, beam, facing;
      flat varying float shutter, turned, ahead;
      uniform sampler2DArray fronts, relief;
      uniform sampler2D lamp;

      const vec3 tones[8] = vec3[8](vec3(.075, .135, .095), vec3(.16, .27, .22), vec3(.24, .38, .39), vec3(.24, .13, .07),
        vec3(.48, .45, .38), vec3(.10, .19, .28), vec3(.26, .33, .22), vec3(.60, .58, .53));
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
        c *= mix(vec3(1.), colour, wall) * mix(vec3(1.), tones[int(shutter + .5) & 7] * 1.25, leaf);
        float share = mix(r.r, r.g, ahead) * 2.;
        vec3 lit = c * (sky * l.g * 2. + beam * share * l.r);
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
          lit += glass * mirror * (skyLight(ray, .1) + sunlight * blaze * l.r) * min(1., l.g * 2.);
        }
        gl_FragColor = vec4(lit * through + added, 1.);
        #include <colorspace_fragment>
      }`,
  });
}

export function town(scene, { houses }) {
  const mason = new Mason();
  for (const house of houses) mason.house(house);
  const built = mason.finish(512);
  const shape = new T.BufferGeometry();
  const put = (name, array, size, normalized = false) => shape.setAttribute(name, new T.BufferAttribute(array, size, normalized));
  put("position", built.position, 3);
  put("normal", built.normal, 4, true);
  put("coord", built.coord, 2);
  put("spot", built.spot, 2);
  put("paint", built.paint, 4, true);
  put("skin", built.skin, 4, true);
  shape.setIndex(new T.BufferAttribute(built.index, 1));
  const mesh = new T.Mesh(shape, plaster());
  mesh.frustumCulled = false;
  scene.add(mesh);
}
