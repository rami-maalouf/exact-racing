import * as T from "../../three.js";
import { light } from "../../light.js";
import { blocks } from "./city.js";
import { floor } from "./ground.js";

// how the houses look at night. wash is the colour of the light on the walls, rooms the colour of the windows with how
// many of them shine, and trim the line of light under the roof.
const looks = [
  // houses without a name of their own.
  { wash: [0.1, 0.085, 0.07], rooms: [1, 0.72, 0.42, 0.6], trim: [0, 0, 0] },
  { wash: [0.34, 0.22, 0.13], rooms: [1, 0.7, 0.38, 0.8], trim: [1.6, 0.9, 0.35] },
  { wash: [0.3, 0.29, 0.28], rooms: [1, 0.83, 0.6, 0.75], trim: [1.2, 1.2, 1.3] },
  { wash: [0.07, 0.11, 0.3], rooms: [0.85, 0.9, 1, 0.8], trim: [0.2, 0.5, 2.2] },
  { wash: [0.27, 0.07, 0.17], rooms: [1, 0.72, 0.5, 0.8], trim: [2.4, 0.3, 1.1] },
  { wash: [0.2, 0.13, 0.05], rooms: [1, 0.78, 0.36, 1.1], trim: [2, 1.3, 0.3] },
  { wash: [0.05, 0.06, 0.08], rooms: [0.95, 0.88, 0.75, 1.25], trim: [0.5, 0.9, 1.3] },
  { wash: [0.17, 0.08, 0.3], rooms: [0.95, 0.75, 1, 0.8], trim: [1.3, 0.3, 2.4] },
];
// which look belongs to which place: the middle in metres, how far it reaches, and the look.
const places = [
  [-871, -1763, 150, 2], [-1185, -1376, 190, 5], [-621, -1416, 130, 1], [-640, -1310, 90, 1], [-500, -1690, 130, 2],
  [-640, -2020, 150, 6], [-330, -2050, 220, 5], [-720, -1180, 90, 4], [-790, -1060, 90, 1], [-840, -900, 170, 4],
  [-870, -700, 70, 6], [-620, -590, 150, 3], [-740, -405, 160, 1], [-770, -140, 170, 7], [-1290, -470, 210, 1],
  [-1200, -870, 260, 2], [-1420, -870, 200, 2], [-1330, -200, 90, 6], [-1130, -80, 150, 6], [-1250, 130, 330, 6],
  [-600, 150, 110, 2], [-740, 250, 90, 1], [-360, 260, 200, 6], [-50, -550, 120, 3], [-280, -730, 110, 4],
];

const tones = [[1, 0.3, 0.2], [0.7, 0.4, 1], [0.2, 0.9, 0.8], [0.3, 0.55, 1], [1, 0.6, 0.25], [1, 0.35, 0.8]];

const lookAt = (x, z) => {
  let best = 0,
    near = 1;
  for (const [px, pz, wide, look] of places) {
    const away = Math.hypot(x - px, z - pz) / wide;
    if (away < near) [near, best] = [away, look];
  }
  return best;
};

// 32 by 32 rooms. red is the light behind the glass and green the glass itself, so that a wall far away gets its mean.
// most rooms are dim behind their curtains, and only a few are bright. a corridor of glass runs up between the rooms.
function rooms(random) {
  const wide = 1024,
    cell = 32,
    data = new Uint8Array(wide * wide * 4);
  for (let r = 0; r < 32; r++)
    for (let c = 0; c < 32; c++) {
      const luck = random();
      const lit = c % 16 === 7 ? 96 : luck < 0.07 ? 165 + 90 * random() : luck < 0.55 ? 34 + 44 * random() : 7 + 8 * random();
      const curtain = 0.25 + 0.6 * random();
      for (let y = 6; y < 26; y++)
        for (let x = 3; x < 29; x++) {
          const at = 4 * ((r * cell + y) * wide + c * cell + x);
          const side = Math.abs(x - 15.5) / 13,
            frame = Math.abs(x - 15.5) < 1 || y === 6 || y === 25 ? 0.35 : 1;
          data[at] = lit * frame * (side > 1 - curtain * 0.6 ? 0.55 : 1) * (0.7 + 0.018 * y);
          data[at + 1] = 255;
        }
    }
  const map = new T.DataTexture(data, wide, wide);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

function facade(random, roofs) {
  return new T.ShaderMaterial({
    uniforms: {
      ...light,
      panes: { value: rooms(random) },
      roofs: { value: roofs.map },
      frame: { value: roofs.frame },
      washes: { value: looks.map(({ wash }) => new T.Vector3(...wash)) },
      glows: { value: looks.map(({ rooms }) => new T.Vector4(...rooms)) },
      trims: { value: looks.map(({ trim }) => new T.Vector3(...trim)) },
    },
    vertexShader: `
      // metres along the wall and above its foot, the height of the wall, and the look with the luck of this house.
      attribute vec4 wall;
      uniform vec3 washes[${looks.length}], trims[${looks.length}];
      uniform vec4 glows[${looks.length}];
      varying vec4 place;
      varying vec3 world, through, added;
      flat varying vec3 wash, trim;
      flat varying vec4 glow;
      flat varying vec2 luck;
      #include <light>
      void main() {
        world = position;
        place = vec4(wall.xyz, normal.y);
        int look = int(wall.w);
        float own = fract(wall.w);
        luck = floor(vec2(own * 32., fract(own * 17.) * 32.)) / 32.;
        // the walls of a house do not all get the same light.
        wash = washes[look] * (.75 + .25 * dot(normal.xz, vec2(.6, .8)));
        glow = glows[look]; trim = trims[look];
        Air thin = airTo(world);
        through = thin.through; added = thin.added;
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      #include <light>
      uniform sampler2D panes, roofs;
      uniform vec4 frame;
      varying vec4 place;
      varying vec3 world, through, added;
      flat varying vec3 wash, trim;
      flat varying vec4 glow;
      flat varying vec2 luck;
      void main() {
        vec3 colour;
        if (place.w > .5) colour = texture2D(roofs, (world.xz - frame.xy) * frame.zw).rgb * .2;
        else {
          float up = place.y, under = place.z - up, tall = smoothstep(18., 45., place.z);
          vec4 room = texture2D(panes, vec2(place.x / 4.1, up / 3.4) / 32. + luck);
          // lamps in the garden shine up the wall, and others down from the edge of the roof.
          float flood = .3 + 1.1 * exp(-up / 14.) + .5 * tall * exp(-under / 16.);
          colour = wash * flood * (1. - .8 * room.g);
          colour += glow.rgb * glow.a * room.r * tall;
          // a low house has no rooms but a row of tall niches, with light in each one and a pillar between them. a lamp at
          // the foot of each pillar throws a cone of light on it.
          float bays = place.x / 6.5, mid = abs(fract(bays) - .5) * 6.5, top = under - 2.6, thin = max(fwidth(place.x), .02);
          float arch = length(vec2(mid, max(0., 2.1 - top))) - 2.1, niche = clamp(.5 - arch / thin, 0., 1.) * step(5.2, up);
          float pillar = exp(-pow((3.25 - mid) / (.35 + .07 * max(0., up - 4.)), 2.)) * exp(-max(0., up - 4.) / 6.);
          vec3 plain = wash * (.2 + 3. * pillar + .25 * exp(-under / 3.));
          float inner = .25 + .9 * exp(-(up - 5.) / 4.) + .15 * step(.5, fract(place.x / 1.3));
          plain = mix(plain, mix(glow.rgb, wash * 3., .35) * inner * .5, niche * step(.3, fract(floor(bays) * .618 + luck.x)));
          // the cornice under the roof catches the light from below.
          plain += wash * 1.4 * clamp((.35 - abs(under - 1.7)) / thin + .5, 0., 1.);
          colour = mix(plain, colour, tall);
          // shops and doors fill the first floor with light.
          float shop = 1. - smoothstep(4.2, 4.8, up), bay = texture2D(panes, vec2(place.x / 9., .5) / 32. + luck).r;
          // posts between the panes, and over the door a sign of its own colour for each shop.
          float unit = floor(place.x / 9.) + luck.x * 64., pane = smoothstep(.03, .06, abs(fract(place.x / 3.) - .5));
          vec3 tint = mix(vec3(1., .85, .6), .5 + .5 * cos(6.283 * (fract(unit * .618) + vec3(0., .33, .67))), .6);
          float board = step(abs(fract(place.x / 9.) - .5), .14 + .2 * fract(unit * .73)) * step(.45, fract(unit * .377)) * step(3.3, up) * step(up, 4.15);
          vec3 front = mix(vec3(1., .74, .45) * (.16 + .9 * bay) * (.55 + .45 * up / 3.), wash * .6 + tint * tint * 1.2 * board, smoothstep(3.1, 3.2, up));
          colour = mix(colour, front * (.35 + .65 * pane), shop * step(.5, up));
          float edge = max(fwidth(up), .001);
          colour += trim * max(tall, step(.6, luck.y)) * clamp((1.2 - abs(under - 1.6)) / edge + .5, 0., 1.);
        }
        gl_FragColor = vec4(colour * through + added, 1.);
        #include <colorspace_fragment>
      }`,
  });
}

// every house of the survey, in one mesh. what is low goes when it is far away, a tower stays.
export function hotels(ctx, roofs, { screen }) {
  const { spread, random, track } = ctx;
  const lap = track.points.filter((_, i) => i % 8 === 0);
  const cells = new Map();
  for (const [foot, roof, ...line] of blocks) {
    const corners = [];
    for (let i = 0; i < line.length; i += 2) corners.push(new T.Vector2(line[i] / 10, line[i + 1] / 10));
    if (T.ShapeUtils.area(corners) < 0) corners.reverse();
    const x = corners.reduce((sum, p) => sum + p.x, 0) / corners.length,
      z = corners.reduce((sum, p) => sum + p.y, 0) / corners.length;
    const tall = roof - foot > 250 || roof > 6900;
    const key = [Math.floor(x / 500), Math.floor(z / 500), tall].join();
    if (!cells.has(key)) cells.set(key, { range: tall ? 6000 : 1000, houses: [] });
    cells.get(key).houses.push({ foot: foot / 10, roof: roof / 10, corners, look: lookAt(x, z) + 0.99 * random() });
  }
  const pos = [], normal = [], wall = [], idx = [], patches = [];
  const put = (x, y, z, n, w) => {
    pos.push(x, y, z);
    normal.push(...n);
    wall.push(...w);
    return pos.length / 3 - 1;
  };
  for (const { range, houses } of cells.values()) {
    const start = idx.length;
    for (const { foot, roof, corners, look } of houses) {
      const height = roof - foot,
        // the pattern of a wall counts from the street, also on the upper terraces.
        up = Math.max(0, foot - floor(corners[0].x, corners[0].y)),
        whole = up + height;
      let along = 0;
      corners.forEach((a, i) => {
        const b = corners[(i + 1) % corners.length],
          long = a.distanceTo(b),
          n = [(b.y - a.y) / long, 0, (a.x - b.x) / long];
        const k = put(a.x, foot, a.y, n, [along, up, whole, look]);
        put(b.x, foot, b.y, n, [along + long, up, whole, look]);
        put(b.x, roof, b.y, n, [along + long, whole, whole, look]);
        put(a.x, roof, a.y, n, [along, whole, whole, look]);
        idx.push(k, k + 2, k + 1, k, k + 3, k + 2);
        along += long;
        // a house beside the road shows a screen on each long wall that looks at it.
        if (long < 14 || height < 8 || random() < 0.35) return;
        const mx = (a.x + b.x) / 2,
          mz = (a.y + b.y) / 2;
        const p = lap.reduce((best, q) => (Math.hypot(q.x - mx, q.z - mz) < Math.hypot(best.x - mx, best.z - mz) ? q : best));
        const away = Math.hypot(p.x - mx, p.z - mz);
        if (away > 75 || (p.x - mx) * n[0] + (p.z - mz) * n[2] < away * 0.25) return;
        const wide = Math.min(30, long * 0.7) / long / 2,
          low = foot + Math.max(6.5, Math.min(12, height * 0.3)),
          high = Math.min(roof - 1, low + (5 + 9 * random())),
          page = Math.floor(16 * random());
        if (high - low < 3) return;
        const at = (t) => ({ x: a.x + (b.x - a.x) * t + n[0] * 0.5, z: a.y + (b.y - a.y) * t + n[2] * 0.5 });
        screen(at(0.5 + wide), at(0.5 - wide), low, high, page, (page * 5 + 3) % 16, 1.5, tones[page % tones.length]);
      });
      const first = pos.length / 3;
      for (const p of corners) put(p.x, roof, p.y, [0, 1, 0], [0, 0, 0, look]);
      for (const [a, b, c] of T.ShapeUtils.triangulateShape(corners, [])) idx.push(first + a, first + c, first + b);
    }
    patches.push({ start, count: idx.length - start, range });
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
  geo.setAttribute("wall", new T.Float32BufferAttribute(wall, 4));
  geo.setIndex(idx);
  spread(geo, facade(random, roofs), patches);
}
