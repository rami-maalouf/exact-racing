// city blocks: a house for each measured plan, with real windows, balconies, awnings and shops on its walls. all houses of
// a circuit are one mesh in one material, and each block of the city is a patch of it, so they take one draw.
//
//   import { blocks } from "./blocks.js";
//   blocks(ctx, houses, { range: 2500, night: 0, roofs: { map, box } });
//
// a house is { plan: [[x, z], ...], base, top, style, tone, shops }. the plan is a ring in metres of the game, in any
// direction. base and top are heights. style is a key of `styles` below, tone the colour of its paint, shops true
// when its ground floor sells something. holes: more rings, for courts. detail true gives the front real ledges, slabs and
// awnings, for a house beside the road. far true makes each wall one face with one kind of window. night runs from 0 to 1 and lights the windows and the shops. roofs is a picture of
// the city from above and its frame [west, north, 1 / width, 1 / depth]. without it a roof has the colour of gravel.
import * as T from "../three.js";
import { layers } from "../layers.js";
import { light } from "../light.js";

const BAY = 3.2; // metres, the width and the height of one picture of tools/city/bays.py.
const cell = {
  window: 0, french: 1, brow: 2, closed: 3, pipe: 4, glassy: 5, planted: 6, iron: 7, strip: 8, curtain: 9,
  boutique: 10, shop: 11, cafe: 12, shutter: 13, arch: 14, stone: 15, rail: 16, cornice: 17, plain: 18, roof: 19,
};
// for each kind of house: what its storeys show, one of them for each bay, then the ground floor without shops, and how
// far the slab of each storey stands out. the first storey and the last one can have a row of their own.
const styles = {
  epoque: { rows: [["french", "window", "window", "brow"], ["window", "window", "closed", "window"], ["window", "closed", "window", "french"]], first: ["french"], foot: ["arch", "window", "arch"], ledge: 0.35, crown: true },
  palace: { rows: [["brow", "french", "brow"], ["brow", "window", "brow"]], first: ["french"], foot: ["arch"], ledge: 0.5, crown: true },
  plain: { rows: [["window", "closed", "window", "plain"], ["window", "window", "pipe", "closed"]], foot: ["window", "shutter", "closed"], ledge: 0 },
  terrace: { rows: [["glassy"], ["glassy", "glassy", "iron"]], foot: ["strip", "shutter"], slab: 1.3 },
  garden: { rows: [["planted"], ["planted", "planted", "iron"]], foot: ["strip", "shutter"], slab: 1.25 },
  office: { rows: [["strip"]], foot: ["curtain"], ledge: 0 },
  glass: { rows: [["curtain"]], foot: ["curtain"], ledge: 0 },
  wall: { rows: [["stone"]], foot: ["stone"], ledge: 0 },
  bare: { rows: [["plain"]], foot: ["plain"], ledge: 0 },
  // far away: each wall is one face, and the roof has no low wall. a small house has windows on two of four sides.
  suburb: { rows: [["window"], ["plain"], ["closed"], ["plain"]], foot: ["plain"], ledge: 0, far: true },
  tower: { rows: [["glassy"], ["window"], ["plain"], ["window"], ["planted"]], foot: ["plain"], ledge: 0, far: true },
};
const shops = ["boutique", "cafe", "shop", "boutique", "shop", "cafe", "shutter"];

const vertexShader = `
  #include <light>
  attribute vec4 paint;
  attribute vec3 bay;
  varying vec2 coord;
  varying vec3 world, through, added;
  flat varying vec3 colour, facing;
  flat varying vec2 look;
  void main() {
    world = position;
    coord = bay.xy;
    look = vec2(bay.z, paint.a * 255.);
    colour = pow(paint.rgb, vec3(2.2));
    facing = normal;
    Air a = airTo(world);
    through = a.through;
    added = a.added;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
  }`;

const fragmentShader = `
  precision highp sampler2DArray;
  #include <light>
  uniform sampler2DArray bays, shapes;
  uniform sampler2D above;
  uniform vec4 frame;
  uniform float night;
  varying vec2 coord;
  varying vec3 world, through, added;
  flat varying vec3 colour, facing;
  flat varying vec2 look;
  // the second paint: shutters, awnings and signs.
  const vec3 seconds[8] = vec3[8](vec3(.14, .25, .19), vec3(.34, .43, .45), vec3(.5, .46, .36), vec3(.36, .2, .15),
    vec3(.22, .27, .34), vec3(.62, .6, .55), vec3(.24, .34, .27), vec3(.42, .33, .22));
  float dice(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.7))) * 43758.5); }
  float deep(vec2 at, float layer, float lod) { return (textureLod(shapes, vec3(at.x, -at.y, layer), lod).r - .5) * ${(3.2 / BAY).toFixed(4)}; }
  void main() {
    vec3 n = normalize(facing);
    float layer = floor(look.x + .5), house = look.y;
    vec3 colours = texture(bays, vec3(coord.x, -coord.y, layer)).rgb;
    vec3 paint = colour, lit;
    if (layer == ${cell.roof}.) {
      // a roof: its own picture from above, or gravel.
      vec2 at = (world.xz - frame.xy) * frame.zw;
      vec3 seen = colours * colour;
      if (frame.z > 0. && min(at.x, at.y) > 0. && max(at.x, at.y) < 1.) seen = texture2D(above, at).rgb;
      lit = seen * (ambient(n) + sunlight * max(dot(n, sun), 0.) * cloudReach(world));
    } else {
      float mark = texture(shapes, vec3(coord.x, -coord.y, layer + 20.)).r;
      float wall = smoothstep(.86, .97, mark), second = (1. - wall) * smoothstep(.62, .68, mark);
      float lamp = 1. - smoothstep(.06, .11, abs(mark - .25)), glass = 1. - smoothstep(.05, .16, mark);
      vec2 which = floor(coord);
      // behind most panes hangs a curtain, and a room is never black.
      colours = mix(colours, vec3(.13, .135, .14) * (.45 + 1.1 * dice(vec3(which, house + 9.))), glass * .7);
      colours *= mix(vec3(1.), paint, wall);
      colours *= mix(vec3(1.), seconds[int(house) & 7] * 1.2, second);
      // the shadow of what stands out of the wall. the ray to the sun climbs over the picture of the depth.
      vec3 along = abs(n.y) > .95 ? vec3(1., 0., 0.) : normalize(cross(vec3(0., 1., 0.), n));
      vec3 ray = vec3(dot(sun, along), sun.y, dot(sun, n));
      float share = 0.;
      if (ray.z > 0.) {
        share = 1.;
        float fine = 256. * max(length(dFdx(coord)), length(dFdy(coord)));
        if (fine < 40.) {
          float lod = max(0., log2(fine)), here = deep(coord, layer, lod);
          vec2 way = ray.xy / max(ray.z, .12);
          for (int i = 0; i < 6; i++) {
            float up = .012 + .42 * float(i * i) / 25., high = here + up;
            float over = deep(coord + way * up, layer, lod + float(i) * .35) - high;
            share *= 1. - smoothstep(.004, .03 + .02 * float(i), over);
            if (high > .5) break;
          }
        } else share = .72;
      }
      // the street between two rows of houses sees a small part of the sky.
      float open = mix(.62, 1., smoothstep(0., 5., coord.y));
      lit = colours * (ambient(n) * open + sunlight * max(ray.z, 0.) * share * cloudReach(world));
      if (glass > 0.) {
        // no two panes hang straight, so each one mirrors another part of the sky.
        vec3 v = normalize(world - cameraPosition);
        vec3 lean = vec3(dice(vec3(which, house)), dice(vec3(which.yx, house + 3.)), dice(vec3(which, house + 7.))) - .5;
        vec3 pane = normalize(n + lean * .06), r = reflect(v, pane);
        float mirror = .05 + .95 * pow(1. - max(dot(-v, pane), 0.), 5.);
        vec3 seen = r.y > 0. ? skyLight(r, .15) : ambient(vec3(0., -1., 0.)) * .5;
        lit += glass * mirror * open * seen;
      }
      // at night most rooms are dark, and each lit one has a light of its own.
      float on = coord.y < 1. ? 1. : step(.62, dice(vec3(which, house + 1.)));
      vec3 warm = mix(vec3(1., .62, .3), vec3(.95, .9, .8), dice(vec3(which, house + 5.)));
      lit += night * on * warm * (lamp * 1.6 + glass * .35);
      lit += (1. - night) * lamp * .12 * vec3(1., .8, .55) * step(coord.y, 1.);
    }
    gl_FragColor = vec4(lit * through + added, 1.);
    #include <colorspace_fragment>
  }`;

const here = (name) => new URL(name, import.meta.url).href;

// the sign of twice the area tells which way the ring runs.
const turned = (ring) => ring.reduce((sum, [x, z], i) => {
  const [u, v] = ring[(i + 1) % ring.length];
  return sum + x * v - u * z;
}, 0);

// lay one house. put() takes the four corners of a face with their bays, and the direction that it looks in.
function raise({ plan, holes = [], base, top, style = "plain", tone = [232, 222, 200], shops: sells, detail, far }, put, seed) {
  const kind = styles[style], tall = Math.max(2.4, top - base), storeys = Math.max(1, Math.round(tall / BAY));
  const rings = [plan, ...holes].map((ring, i) => (turned(ring) > 0 === (i === 0) ? ring : ring.toReversed()));
  const pick = (list, n) => cell[list[((n % list.length) + list.length) % list.length]];
  const step = tall / storeys, second = seed % 8;
  const flat = [0, 1, 0];
  // each ring runs with the house on its left, seen from above, so the wall looks to the right.
  for (const ring of rings) {
    ring.forEach(([ax, az], k) => {
      const [bx, bz] = ring[(k + 1) % ring.length], long = Math.hypot(bx - ax, bz - az);
      if (long < 0.05) return;
      const ux = (bx - ax) / long, uz = (bz - az) / long, out = [uz, 0, -ux];
      const count = Math.max(1, Math.round(long / BAY)), narrow = long < 1.7;
      const at = (along, away, y) => [ax + ux * along + out[0] * away, y, az + uz * along + out[2] * away];
      const face = (from, to, low, high, layer, u, v, w, h, away = 0) =>
        put([at(to, away, low), at(from, away, low), at(from, away, high), at(to, away, high)], out, layer, [u, v, w, h], tone, second);
      if (far) return void face(0, long, base, top, narrow ? cell.plain : cell[kind.rows[seed % kind.rows.length][0]], 0, 0, count, storeys);
      const show = (floor) => narrow ? ["plain"]
        : floor === 0 ? (sells && ring === rings[0] ? shops.map((_, i) => shops[(seed + i * 3) % shops.length]) : kind.foot)
        : floor === 1 && kind.first ? kind.first
        : kind.rows[(seed + (kind.slab ? 0 : k)) % kind.rows.length];
      // bays with the same picture beside and above each other are one face.
      for (let floor = 0, next; floor < storeys; floor = next) {
        const row = show(floor);
        for (next = floor + 1; kind.far && next < storeys && show(next)[0] === row[0]; ) next++;
        for (let i = 0; i < count; ) {
          const layer = pick(row, i + seed);
          let j = i + 1;
          while (j < count && pick(row, j + seed) === layer) j++;
          face((i * long) / count, (j * long) / count, base + floor * step, base + next * step, layer, i, floor, j - i, next - floor);
          i = j;
        }
      }
      if (!detail || narrow || ring !== rings[0]) return;
      const shelf = (y, away, thick, layer = cell.plain) => {
        const paint = [238, 234, 224];
        const [a, b, c, d] = [at(-away, 0, y), at(long + away, 0, y), at(long + away, away, y), at(-away, away, y)];
        const lower = ([x, h, z]) => [x, h - thick, z];
        put([d, c, b, a], flat, layer, [0, 0, count, 0.3], paint, second);
        put([lower(a), lower(b), lower(c), lower(d)], [0, -1, 0], layer, [0, 0, count, 0.3], paint, second);
        put([lower(c), lower(d), d, c], out, layer, [0, 0, count, 0.1], paint, second);
      };
      if (kind.slab) for (let floor = 1; floor <= storeys; floor++) shelf(base + floor * step + 0.05, kind.slab * 0.55, 0.2);
      if (kind.ledge) for (const floor of [1, storeys]) shelf(base + floor * step + 0.1, kind.ledge * (floor === 1 ? 0.6 : 1), 0.22);
      // an awning in front of each second shop.
      if (sells) for (let i = seed % 2; i < count; i += 2) {
        const [from, to] = [((i + 0.08) * long) / count, ((i + 0.92) * long) / count], y = base + Math.min(step, 3.1);
        const cloth = [[176, 30, 38], [236, 232, 220], [28, 74, 62], [34, 52, 92], [214, 176, 112]][(seed + i) % 5];
        const slope = [at(from, 1.3, y - 0.75), at(to, 1.3, y - 0.75), at(to, 0.02, y - 0.05), at(from, 0.02, y - 0.05)];
        put(slope.toReversed(), [out[0] * 0.55, 0.83, out[2] * 0.55], cell.plain, [0, 0, 1, 0.5], cloth, second, true);
        put([at(to, 1.3, y - 0.98), at(from, 1.3, y - 0.98), slope[0], slope[1]], out, cell.plain, [0, 0, 1, 0.1], cloth, second);
      }
    });
  }
  // the roof, and a low wall around it.
  const lift = !far && !kind.far && (detail || tall > 9) ? 0.7 : 0;
  if (lift) for (const [ax, az, bx, bz] of rings[0].map((p, k) => [...p, ...rings[0][(k + 1) % rings[0].length]])) {
    const long = Math.hypot(bx - ax, bz - az);
    if (long < 0.05) continue;
    const out = [(bz - az) / long, 0, -(bx - ax) / long];
    const corners = [[bx, top, bz], [ax, top, az], [ax, top + lift, az], [bx, top + lift, bz]];
    put(corners, out, kind.crown ? cell.cornice : cell.plain, [0, 0, Math.max(1, Math.round(long / BAY)), kind.crown ? 0.99 : 0.2], tone, second);
    put(corners.toReversed(), out.map((v) => -v), cell.plain, [0, 0, 1, 0.2], tone, second);
  }
  const vectors = rings.map((ring) => ring.map(([x, z]) => new T.Vector2(x, z)));
  const spots = rings.flat();
  for (const [a, b, c] of T.ShapeUtils.triangulateShape(vectors[0], vectors.slice(1)))
    put([a, b, c].map((i) => [spots[i][0], top, spots[i][1]]), flat, cell.roof, null, [150, 146, 138], second);
}

// all faces of the houses, and the part of the index that belongs to each square of the city.
export async function masonry(houses, { range = 0, size = 130, turn = async () => {} } = {}) {
  const lots = new Map();
  for (const [i, house] of houses.entries()) {
    const [x, z] = house.plan[0], key = Math.floor(x / size) + ":" + Math.floor(z / size);
    if (!lots.has(key)) lots.set(key, []);
    lots.get(key).push([house, i]);
  }
  const position = [], normal = [], paint = [], bay = [], index = [], patches = [];
  // a town has a hundred thousand corners, so nothing here makes a list of its own.
  const put = (corners, out, layer, spans, tone, second, leans) => {
    const first = position.length / 3;
    const nx = Math.round(out[0] * 127), ny = Math.round(out[1] * 127), nz = Math.round(out[2] * 127);
    for (let i = 0; i < corners.length; i++) {
      const corner = corners[i];
      position.push(corner[0], corner[1], corner[2]);
      normal.push(nx, ny, nz, 0);
      paint.push(tone[0], tone[1], tone[2], second);
      if (spans) bay.push(spans[0] + (i === 1 || i === 2 ? spans[2] : 0), spans[1] + (i > 1 ? spans[3] : 0), layer);
      else bay.push(corner[0] / BAY, corner[2] / BAY, layer);
    }
    // the first three corners tell which side is the front.
    const [a, b, c] = corners;
    const front =
      ((b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1])) * out[0] +
      ((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])) * out[1] +
      ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * out[2] > 0;
    for (let k = 2; k < corners.length; k++) index.push(first, first + (front ? k - 1 : k), first + (front ? k : k - 1));
    if (leans) for (let k = 2; k < corners.length; k++) index.push(first, first + (front ? k : k - 1), first + (front ? k - 1 : k));
  };
  let n = 0;
  for (const lot of lots.values()) {
    const start = index.length;
    for (const [house, i] of lot) {
      if (n++ % 40 === 0) await turn();
      raise(house, put, (i * 7919 + 13) % 997);
    }
    patches.push({ start, count: index.length - start, range });
  }
  await turn();
  const shape = new T.BufferGeometry();
  shape.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  shape.setAttribute("normal", new T.BufferAttribute(new Int8Array(normal), 4, true));
  shape.setAttribute("paint", new T.BufferAttribute(new Uint8Array(paint), 4, true));
  shape.setAttribute("bay", new T.Float32BufferAttribute(bay, 3));
  shape.setIndex(index);
  return { shape, patches };
}

export async function blocks(ctx, houses, { range, size, night = 0, roofs } = {}) {
  const { shape, patches } = await masonry(houses, { range, size, turn: ctx.turn });
  const material = new T.ShaderMaterial({
    uniforms: {
      ...light,
      bays: { value: layers(here("bays.webp"), 256, 20, T.SRGBColorSpace) },
      shapes: { value: layers(here("shapes.webp"), 256, 40) },
      above: { value: roofs?.map ?? null },
      frame: { value: new T.Vector4(...(roofs?.box ?? [0, 0, 0, 0])) },
      night: { value: night },
    },
    vertexShader,
    fragmentShader,
  });
  const mesh = ctx.spread(shape, material, patches);
  mesh.name = "blocks";
  return mesh;
}
