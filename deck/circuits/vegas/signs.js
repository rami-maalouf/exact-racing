import * as T from "../../three.js";
import { brush, forgetPicture } from "../../brush.js";
import { light } from "../../light.js";
import { local } from "../kit.js";

// sixteen pictures for all the screens of the strip, painted when the circuit comes up. every name is invented.
const cell = 512,
  tall = 256;
const arts = [
  ["MIRADOR", "#3a0a12", "#8f1a24", "#ffd9a0", "HOTEL  ·  CASINO"],
  ["CASA LUNA", "#1a0b3c", "#5a2ba8", "#ffe9c2", "OPEN ALL NIGHT"],
  ["NEON PALM", "#012b2c", "#04807a", "#ff8ad2", "POOL  ·  BAR  ·  DANCE"],
  ["THE COMET", "#020824", "#0c3c9c", "#bfe6ff", "HIGH ABOVE THE CITY"],
  ["COYOTE CLUB", "#3b1700", "#c4590a", "#fff0c0", "LIVE MUSIC AT 11"],
  ["STARLIGHT", "#0a0a0c", "#2c2c38", "#ffd24a", "THE LATE SHOW"],
  ["OASIS", "#00241c", "#0f7f4c", "#e9ffd6", "DINNER BY THE LAKE"],
  ["SILVER DUNE", "#26262c", "#8d94a6", "#ffffff", "ROOMS  &  SUITES"],
  ["NIGHT RACE", "#4a0006", "#d3121f", "#ffffff", "LAS VEGAS"],
  ["OPEN GRAND PRIX", "#080e24", "#263e92", "#ceff35", "6201 METRES"],
  ["VELA SPORT", "#00203a", "#0a8bd0", "#ffffff", "FASTER AT NIGHT"],
  ["LAS VEGAS", "#2a0030", "#a30f86", "#ffe27a", "NEVADA"],
];

function atlas() {
  const image = document.createElement("canvas");
  image.width = 4 * cell;
  image.height = 4 * tall;
  const c = brush(image);
  arts.forEach(([name, low, high, ink, line], i) => {
    const x = (i % 4) * cell,
      y = Math.floor(i / 4) * tall;
    const shade = c.createLinearGradient(x, y + tall, x + cell, y);
    shade.addColorStop(0, low);
    shade.addColorStop(1, high);
    c.fillStyle = shade;
    c.fillRect(x, y, cell, tall);
    c.save();
    c.beginPath();
    c.rect(x, y, cell, tall);
    c.clip();
    // rays or rings behind the name, so that no two boards look alike from far away.
    c.globalAlpha = 0.22;
    c.strokeStyle = c.fillStyle = ink;
    for (let k = 0; k < 12; k++) {
      c.lineWidth = 7;
      c.beginPath();
      if (i % 3 === 0) c.arc(x + cell * 0.82, y + tall * 0.2, 16 + 26 * k, 0, 7);
      else if (i % 3 === 1) {
        c.moveTo(x + cell / 2, y + tall * 1.2);
        c.lineTo(x + cell / 2 + 700 * Math.cos(k * 0.27 + 0.1), y + tall * 1.2 - 700 * Math.sin(k * 0.27 + 0.1));
      } else c.rect(x + k * 48 - 20, y + 200 - 60 * Math.abs(Math.sin(k * 1.7)), 26, 200);
      if (i % 3 === 2) c.fill();
      else c.stroke();
    }
    c.globalAlpha = 1;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = ink;
    c.font = `900 ${name.length > 9 ? 68 : 84}px Archivo,Arial,sans-serif`;
    c.fillText(name, x + cell / 2, y + tall * 0.44, cell - 40);
    c.font = "700 30px Archivo,Arial,sans-serif";
    c.fillText(line, x + cell / 2, y + tall * 0.74, cell - 60);
    c.restore();
  });
  // the last row holds four pictures without words: cards, a glass, a palm before the sun and a racing car.
  const wash = (...tones) => {
    const shade = c.createLinearGradient(0, 0, 0, tall);
    tones.forEach((tone, k) => shade.addColorStop(k / (tones.length - 1), tone));
    c.fillStyle = shade;
    c.fillRect(0, 0, cell, tall);
  };
  const shape = (tone, ...path) => {
    c.fillStyle = tone;
    c.beginPath();
    path.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.fill();
  };
  const disc = (tone, x, y, r) => {
    c.fillStyle = tone;
    c.beginPath();
    c.arc(x, y, r, 0, 7);
    c.fill();
  };
  const pictures = [
    () => {
      wash("#5a0614", "#a30f22", "#3a0410");
      for (let k = 0; k < 5; k++) {
        c.save();
        c.translate(256, 330);
        c.rotate((k - 2) * 0.27);
        c.fillStyle = "#f6f0e2";
        c.beginPath();
        c.roundRect(-46, -290, 92, 140, 10);
        c.fill();
        c.lineWidth = 4;
        c.strokeStyle = "#5a0614";
        c.stroke();
        c.fillStyle = k % 2 ? "#15151a" : "#c8102a";
        c.translate(0, -220);
        c.rotate(Math.PI / 4);
        c.fillRect(-19, -19, 38, 38);
        c.restore();
      }
    },
    () => {
      wash("#0a0530", "#2b0f6e", "#0a0530");
      disc("#3d1d94", 256, 128, 118);
      c.strokeStyle = "#ff5fc4";
      c.lineWidth = 9;
      c.stroke(new Path2D("M170 48 L342 48 L256 140 L256 214 M206 216 L306 216"));
      shape("#39e0d0", [193, 74], [319, 74], [256, 140]);
      disc("#ffb02e", 330, 44, 21);
    },
    () => {
      wash("#1b0f4a", "#c22a68", "#ff9a3c");
      disc("#ffe08a", 330, 168, 62);
      c.fillStyle = "#12071f";
      c.fillRect(0, 212, cell, 44);
      shape("#12071f", [158, 216], [180, 216], [196, 96], [186, 94]);
      for (let k = 0; k < 7; k++) {
        const a = -Math.PI * (0.02 + 0.16 * k), x = 191 + 92 * Math.cos(a), y = 116 + 62 * Math.sin(a) + 14 * Math.abs(k - 3);
        shape("#12071f", [191, 88], [(191 + x) / 2, (88 + y) / 2 - 22], [x, y], [(191 + x) / 2, (88 + y) / 2 - 4]);
      }
    },
    () => {
      wash("#07131f", "#0d3a5c", "#07131f");
      for (let k = 0; k < 9; k++) {
        c.fillStyle = `rgb(80 190 255 / ${0.12 + 0.07 * (k % 4)})`;
        c.fillRect(((k * 137) % 300) - 40, 34 + k * 21, 230, 5);
      }
      shape("#ff4a2e", [96, 168], [104, 104], [130, 104], [150, 142], [214, 132], [246, 104], [282, 108], [312, 140], [440, 158], [470, 172], [470, 180], [96, 182]);
      shape("#ffd9c8", [250, 112], [278, 114], [300, 138], [240, 138]);
      for (const x of [150, 392]) {
        disc("#0b0c10", x, 172, 34);
        disc("#8b98a8", x, 172, 14);
      }
      c.fillStyle = "#dfeaf5";
      c.fillRect(448, 180, 44, 7);
    },
  ];
  pictures.forEach((draw, i) => {
    c.save();
    c.beginPath();
    c.rect(i * cell, 3 * tall, cell, tall);
    c.clip();
    c.translate(i * cell, 3 * tall);
    draw();
    c.restore();
  });
  const map = new T.CanvasTexture(image);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  map.onUpdate = forgetPicture;
  return map;
}

// what a screen shows changes every few seconds with a wipe, and a slow wave of light runs over it.
export function screens(ctx) {
  const time = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: { ...light, time, art: { value: atlas() } },
    side: T.DoubleSide,
    vertexShader: `
      attribute vec4 show;
      varying vec2 at;
      varying vec3 through, added;
      flat varying vec4 plan;
      #include <light>
      void main() {
        at = uv; plan = show;
        Air thin = airTo(position);
        through = thin.through; added = thin.added;
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform sampler2D art;
      uniform float time;
      varying vec2 at;
      varying vec3 through, added;
      flat varying vec4 plan;
      vec3 page(float i, vec2 dx, vec2 dy) {
        vec2 cell = vec2(mod(i, 4.), floor(i / 4.)), p = clamp(at, .008, .992);
        return textureGrad(art, vec2(cell.x + p.x, 4. - cell.y - 1. + p.y) / 4., dx, dy).rgb;
      }
      void main() {
        if (!gl_FrontFacing) {
          gl_FragColor = vec4(vec3(.012, .013, .016) * through + added, 1.);
          return;
        }
        vec2 dx = dFdx(at) / 4., dy = dFdy(at) / 4.;
        float beat = time / 7. + plan.z, turn = fract(beat), swap = step(.5, fract(beat * .5));
        float wipe = smoothstep(0., .03, turn * 1.3 - at.x * .1 - .02);
        vec3 colour = mix(page(mix(plan.x, plan.y, swap), dx, dy), page(mix(plan.y, plan.x, swap), dx, dy), 1. - wipe);
        colour *= plan.w * (.85 + .3 * pow(.5 + .5 * sin(at.x * 5. + at.y * 2. - time * 1.4 + plan.z * 9.), 4.));
        gl_FragColor = vec4(colour * through + added, 1.);
        #include <colorspace_fragment>
      }`,
  });
  const lights = [];
  const pos = [], uv = [], show = [], idx = [], patches = [];
  // a screen between two points on the ground, from one height to another. a and b are pages of the atlas.
  function screen(from, to, low, high, a, b = a, gain = 1.5, tone = [1, 0.8, 0.7]) {
    const k = pos.length / 3,
      start = idx.length,
      luck = (k * 0.137) % 1;
    for (const [p, y, u, v] of [[from, low, 0, 0], [to, low, 1, 0], [to, high, 1, 1], [from, high, 0, 1]]) {
      pos.push(p.x, y, p.z);
      uv.push(u, v);
      show.push(a, b, luck, gain);
    }
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    patches.push({ start, count: 6, range: 1400 });
    lights.push({ x: (from.x + to.x) / 2, z: (from.z + to.z) / 2, tone, power: Math.hypot(to.x - from.x, to.z - from.z) * (high - low) * gain });
  }
  // beside the road at s, side metres to the right, and turned towards the cars that come.
  function board(s, side, up, wide, high, a, b, tone, turn = 0.45) {
    const p = ctx.track.at(s),
      facing = { ...p, h: p.h + turn * Math.sign(side) };
    const c = local(p, side);
    const across = (d) => local({ ...facing, x: c.x, z: c.z }, d);
    screen(across(-wide / 2), across(wide / 2), p.y + up, p.y + up + high, a, b, 1.5, tone);
    return across;
  }
  function finish() {
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    geo.setAttribute("show", new T.Float32BufferAttribute(show, 4));
    geo.setIndex(idx);
    ctx.spread(geo, material, patches);
  }
  return { screen, board, finish, lights, time };
}

const red = [1, 0.2, 0.15], violet = [0.7, 0.3, 1], teal = [0.1, 1, 0.8], blue = [0.2, 0.5, 1], amber = [1, 0.55, 0.15], pink = [1, 0.25, 0.75], green = [0.2, 1, 0.4], white = [0.9, 0.95, 1];
// metres of the lap, metres to the right, the foot, width and height, two pages and the colour of the light.
const boards = [
  [30, -96, 8, 26, 12, 9, 8, white], [430, 30, 5, 18, 8, 8, 10, red], [760, 26, 9, 16, 9, 10, 12, blue], [1010, -30, 8, 18, 10, 2, 13, teal],
  [1300, 28, 8, 16, 9, 5, 14, amber], [1560, 40, 7, 24, 12, 8, 9, red], [2120, 34, 6, 16, 9, 11, 15, pink], [2480, -32, 9, 20, 11, 4, 12, amber],
  [2760, -34, 10, 20, 12, 3, 13, blue], [3060, 34, 9, 22, 13, 0, 14, red],
  // the pylons of the hotels on the strip stand close together.
  [3330, 31, 6, 13, 24, 1, 12, violet], [3420, -30, 7, 14, 22, 0, 14, red], [3560, 32, 7, 16, 26, 2, 13, teal], [3650, -33, 6, 14, 20, 5, 14, amber],
  [3790, -29, 8, 14, 26, 7, 1, white], [3880, 34, 6, 16, 22, 3, 15, blue], [3990, -28, 7, 15, 20, 4, 12, amber], [4080, 33, 7, 15, 28, 6, 13, green],
  [4170, -28, 6, 18, 16, 11, 12, pink], [4260, 34, 7, 16, 26, 0, 5, red], [4340, -28, 7, 14, 24, 1, 15, violet], [4440, 34, 6, 18, 20, 7, 3, white],
  [4520, -29, 8, 16, 24, 2, 12, pink], [4700, -30, 7, 15, 20, 5, 14, amber], [4880, -29, 8, 18, 26, 3, 13, blue], [4990, 34, 6, 18, 30, 4, 15, amber],
  [5060, -31, 7, 22, 26, 11, 12, pink], [5150, 40, 6, 26, 24, 8, 9, red], [5190, -34, 5, 30, 30, 11, 8, pink], [5350, 34, 8, 20, 14, 10, 13, blue],
  [5520, 32, 8, 18, 14, 6, 13, green], [5700, -30, 8, 16, 18, 1, 15, violet], [5900, 32, 8, 18, 12, 9, 8, white],
];
// foot bridges cross the lap here. each one is a lit hall of glass with a screen towards the cars.
const bridges = [[2573, 12], [3148, 9], [3563, 11], [4453, 8], [4568, 13], [5128, 9], [5283, 10], [5733, 11]];

export function strip(ctx, wall) {
  const { track, block, beam } = ctx;
  for (const [s, side, up, wide, high, a, b, tone] of boards) {
    const across = wall.board(s, side, up, wide, high, a, b, tone),
      { y } = track.at(s);
    for (const d of [-wide * 0.3, wide * 0.3]) {
      const foot = local({ ...track.at(s), ...across(d), h: track.at(s).h + 0.45 * Math.sign(side) }, 0, 0, 0.8).setY(y - 3);
      beam(foot, foot.clone().setY(y + up + high), 0.7, 0x2a2c33, false, 700);
    }
  }
  for (const [s, art] of bridges) {
    const p = track.at(s),
      left = -p.left.wall - 5,
      right = p.right.wall + 5,
      middle = (left + right) / 2,
      wide = right - left;
    block(p, middle, 0, 5.7, wide, 0.5, 4.6, 0x55585f, 0, 900);
    block(p, middle, 0, 9.1, wide + 1, 0.35, 5.4, 0x3c3f47, 0, 900);
    for (const d of [left, right]) block(p, d, 0, -2, 3.4, 11.3, 4.8, 0x6a6660, 0, 900);
    for (let d = left; d <= right; d += 3) for (const a of [-2.2, 2.2]) block(p, d, a, 6.2, 0.12, 2.9, 0.12, 0x2c2f35, 0, 500);
    const count = Math.max(1, Math.round(wide / 11));
    for (let i = 0; i < count; i++)
      wall.screen(local(p, left + 2 + (i * (wide - 4)) / count, 0, -2.35), local(p, left + 2 + ((i + 1) * (wide - 4)) / count, 0, -2.35), p.y + 6.4, p.y + 9, art, 8, 1.3, white);
  }
}

// what the wet shine of the asphalt mirrors: for each place of the lap the lights beyond the left and the right wall. alpha
// holds the way to the right of the road, east in the first row and south in the second.
export function mirror({ track }, lights) {
  const wide = 1024,
    data = new Uint16Array(wide * 2 * 4),
    { toHalfFloat } = T.DataUtils;
  for (let i = 0; i < wide; i++) {
    const p = track.at((i / wide) * track.length),
      cs = Math.cos(p.h),
      sn = Math.sin(p.h);
    const sum = [[0, 0, 0], [0, 0, 0]];
    for (const { x, z, tone, power } of lights) {
      const dx = x - p.x,
        dz = z - p.z,
        side = dx * cs + dz * sn,
        along = dx * sn - dz * cs;
      if (Math.abs(along) > 60 || Math.abs(side) > 260) continue;
      const share = (power * Math.exp(-((along / 14) ** 2))) / (30 + Math.abs(side)) / 14;
      tone.forEach((v, k) => (sum[side < 0 ? 0 : 1][k] += v * share));
    }
    sum.forEach((colour, row) => colour.forEach((v, k) => (data[4 * (row * wide + i) + k] = toHalfFloat(1 - Math.exp(-v * 0.7)))));
    data[4 * i + 3] = toHalfFloat(cs);
    data[4 * (wide + i) + 3] = toHalfFloat(sn);
  }
  const map = new T.DataTexture(data, wide, 2, T.RGBAFormat, T.HalfFloatType);
  map.wrapS = T.RepeatWrapping;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  // the levels only blur along the lap, or the left side would end up on the right.
  map.generateMipmaps = false;
  map.minFilter = T.LinearFilter;
  return map;
}
