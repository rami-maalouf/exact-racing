import { guardrails } from "./armco.js";
import { pavement, kerbs } from "./surface.js";
import * as T from "./three.js";
import { coast } from "./coast.js";
import { light, sun } from "./light.js";

function offset(p, side, ahead = 0) {
  const c = Math.cos(p.h),
    s = Math.sin(p.h);
  return [p.x + side * c + ahead * s, p.z + side * s - ahead * c];
}

function banner(label, background, text, ratio) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = Math.round(1024 / ratio);
  const c = canvas.getContext("2d");
  c.fillStyle = background;
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = text;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = "italic 900 " + Math.round(canvas.height * 0.75) + "px Arial, sans-serif";
  c.fillText(label, 512, canvas.height * 0.55, 960);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return new T.MeshBasicMaterial({ map });
}

// a builder waits for its turn between two blocks, so that the page never stops.
export async function buildCircuit(scene, track, texture, turn = async () => {}) {
  let seed = 873;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  function mesh(geometry, material) {
    const result = new T.Mesh(geometry, material);
    scene.add(result);
    return result;
  }

  // batch repeated solids by shape, tinting per instance. smaller batches of
  // foliage disappear at the fog limit or when the camera turns away.
  const batches = new Map();
  const unit = new T.BoxGeometry(1, 1, 1);
  const rock = new T.IcosahedronGeometry(0.5, 0);
  const leaves = new T.PlaneGeometry(1, 1);
  const brush = new T.PlaneGeometry(1, 1);
  function canopy(name) {
    const map = texture(name);
    return new T.MeshBasicMaterial({ map, alphaTest: 0.37, side: T.DoubleSide, alphaToCoverage: true });
  }
  const foliage = new Map([
    [leaves, canopy("tree_small_02")],
    [brush, canopy("island_tree_02")],
  ]);
  const transform = new T.Object3D();
  const paint = new T.MeshLambertMaterial();
  function solid(shape, x, y, z, w, h, d, colour, heading = 0, roll = 0) {
    // keep the high-density seating and landscape patches separately cullable.
    const index = shape !== rock ? Math.floor((x + 70) / 185) * 10 + Math.floor((z + 375) / 180) : 0;
    const key = shape.id * 1000 + index;
    if (!batches.has(key)) batches.set(key, { shape, group: [] });
    const { group } = batches.get(key);
    transform.position.set(x, y, z);
    transform.scale.set(w, h, d);
    transform.rotation.set(0, -heading, roll, "YXZ");
    transform.updateMatrix();
    group.push([transform.matrix.clone(), new T.Color(colour)]);
  }
  const box = (...args) => solid(unit, ...args);
  const stone = (...args) => solid(rock, ...args);
  function block(p, side, ahead, y, w, h, d, color, roll = 0) {
    const [x, z] = offset(p, side, ahead);
    box(x, y, z, w, h, d, color, p.h, roll);
  }
  function finish() {
    for (const { shape, group } of batches.values()) {
      const batch = new T.InstancedMesh(shape, foliage.get(shape) ?? paint, group.length);
      group.forEach(([matrix, colour], i) => {
        batch.setMatrixAt(i, matrix);
        batch.setColorAt(i, colour);
      });
      scene.add(batch);
    }
  }

  // one static projection shades the track, verges and infield at every distance.
  const shade = document.createElement("canvas");
  shade.width = shade.height = 2048;
  const ink = shade.getContext("2d");
  ink.fillStyle = "#fff";
  ink.fillRect(0, 0, 2048, 2048);
  ink.setTransform(2.56, 0, 0, 2.56, 256, 1024);
  ink.fillStyle = "#959595";
  function shadow(p, side, ahead, w, d, y) {
    const [x, z] = offset(p, side, ahead);
    ink.save();
    ink.translate(x - (y * sun.x) / sun.y, z - (y * sun.z) / sun.y);
    ink.rotate(p.h);
    ink.fillRect(-w / 2, -d / 2, w, d);
    ink.restore();
  }
  const shadows = new T.CanvasTexture(shade);
  shadows.flipY = false;
  scene.userData.projection = { shade: shadows, atlas: new T.Vector4(-100, -400, 1 / 800, 1 / 800) };
  function groundMaterial(opts) {
    const mat = new T.MeshLambertMaterial({ side: T.DoubleSide, ...opts });
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, light, { shadowPlan: { value: shadows } });
      shader.vertexShader =
        "varying vec2 vGround;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          `
        #include <begin_vertex>
        vGround = ((modelMatrix*vec4(position,1.)).xz + vec2(100.,400.))/800.;`,
        );
      shader.fragmentShader =
        "uniform sampler2D shadowPlan; varying vec2 vGround;\n" +
        shader.fragmentShader.replace(
          "#include <opaque_fragment>",
          `
          float cover = 1. - texture2D(shadowPlan, vGround).r;
          outgoingLight *= vec3(1.) - cover * vec3(1.57,1.31,.92);
          #include <opaque_fragment>`,
        );
    };
    return mat;
  }

  const updateSea = coast(scene, { mesh, box, stone, random, texture });
  await turn();
  const land = mesh(
    new T.PlaneGeometry(880, 910),
    groundMaterial({ color: 0xbcc188, map: texture("grass_path_2_Diffuse", 55) }),
  );
  land.rotation.x = -Math.PI / 2;
  land.position.set(410, -0.074, -62);
  box(410, -2.12, -62, 880, 4, 910, 0xb0a78a);

  const white = 0xe3dfd6,
    red = 0xb63121,
    steel = 0x676d6d,
    black = 0x171f25,
    blue = 0x22333d;
  pavement(track, { texture, mesh, offset, shadows });
  await turn();
  kerbs(track, { mesh, offset, texture, groundMaterial });
  await turn();
  // continuous safety rail and braking distance boards.
  guardrails(track, { offset, mesh, block, shadow, steel, red, white, black });
  await turn();
  const boards = [50, 100, 150].map((n) => banner(String(n), "#fffbed", "#131922", 1.65));
  for (const [corner, side, count] of [
    [250, -1, 3],
    [493, -1, 2],
    [740, 1, 2],
    [1096, -1, 3],
    [1575, -1, 2],
    [1745, 1, 1],
    [1870, -1, 1],
    [2240, -1, 2],
  ]) {
    for (let i = 0; i < count; i++) {
      const spot = track.at(corner - (i + 1) * 50);
      // cantilever the board above the runoff, clear of fence posts.
      block(spot, side * 12.56, 0, 1.66, 0.11, 3.4, 0.16, steel);
      block(spot, side * 11.78, 0, 3.26, 1.66, 0.15, 0.14, steel);
      block(spot, side * 11.1, 0, 3.26, 2.33, 1.43, 0.08, black);
      const [x, z] = offset(spot, side * 11.1, -0.12);
      const board = mesh(new T.PlaneGeometry(2.24, 1.36), boards[i]);
      board.rotation.y = -spot.h;
      board.position.set(x, 3.26, z);
    }
  }
  const kit = {
    mesh,
    box,
    solid,
    block,
    shadow,
    random,
    ink,
    white,
    red,
    steel,
    blue,
    black,
    leaves,
    brush,
  };
  const updateLights = paddock(track, kit);
  await turn();
  landscape(track, kit);
  await turn();
  finish();
  shadows.needsUpdate = true;
  return (time, _camera, state) => {
    updateSea(time);
    updateLights(state);
  };
}

// atlas of seated spectators. each occupies a cutout within its own row.
export function spectators(mesh, random) {
  const atlas = document.createElement("canvas");
  atlas.width = 1024;
  atlas.height = 512;
  const c = atlas.getContext("2d");
  const pick = (colours) => colours[Math.floor(random() * colours.length)];
  const oval = (x, y, w, h, paint) => {
    c.fillStyle = paint;
    c.beginPath();
    c.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
    c.fill();
  };
  for (let i = 0; i < 64; i++) {
    c.save();
    c.translate((i % 16) * 64, Math.floor(i / 16) * 128);
    const shirt = pick([
      "#967737",
      "#802e22",
      "#9c4636",
      "#bcb9b1",
      "#375369",
      "#9d9fa3",
      "#25262b",
      "#303640",
      "#252537",
      "#55595c",
    ]);
    const skin = pick(["#805642", "#cc8c5a", "#c99375", "#6f4c39"]);
    const hair = pick(["#332821", "#6d412a", "#302824", "#e2b070"]);
    const fill = (path, paint) => {
      c.fillStyle = paint;
      c.fill(new Path2D(path));
    };
    c.beginPath();
    c.rect(0, 0, 64, 128);
    c.clip();
    const lean = Math.sin(i * 5.1);
    c.translate(-4 * lean, 0);
    c.rotate(-0.05 * lean);
    const fabric = c.createLinearGradient(7, 0, 53, 0);
    fabric.addColorStop(0, shirt);
    fabric.addColorStop(0.55, shirt);
    fabric.addColorStop(1, "#1b2025");
    fill("M10 127 L10 95 Q10 89 23 89 L47 89 Q54 89 54 99 L52 128 L38 128 L31 100 L26 128 Z", "#131c24");
    fill("M9 62 L18 62 L13 77 L29 88 L24 94 L5 83 Z M48 60 L56 60 L59 82 L41 93 L38 86 L51 77 Z", skin);
    fill("M4 65 L10 40 L25 35 L39 35 L54 42 L60 63 L49 66 L46 60 L49 87 L14 87 L17 59 L15 66 Z", fabric);
    fill("M26 28 L25 36 L33 41 L39 35 L37 27 Z", skin);
    oval(31, 19, 11, 13, hair);
    oval(32, 23, 9, 11, skin);
    fill("M14 49 L25 71 L39 66 L17 75 Z M29 45 L42 46 L48 60 Z M13 85 L44 78 L48 85 Z", "#13141d48");
    fill("M23 15 L39 18 L36 21 L24 20 Z", "#47271599");
    if (i % 3) {
      oval(31, 12, 12, 7, shirt);
      oval(i % 2 ? 27 : 35, 17, 14, 2, shirt);
    }
    if (i % 5) oval(31, 22, 9, 2, "#191b25");
    if (i % 4 === 1) fill("M17 47 L44 47 L43 51 L18 51 Z", "#e2dfce77");
    c.restore();
  }
  const map = new T.CanvasTexture(atlas);
  map.colorSpace = T.SRGBColorSpace;
  const light = [],
    pos = [],
    uv = [],
    idx = [];
  return {
    seat(p, side, ahead, y, h, sun) {
      const a = offset(p, side, ahead - 0.39),
        b = offset(p, side, ahead + 0.39);
      if (sun !== undefined) {
        const shade = sun ? 243 : 79;
        for (let i = 0; i < 4; i++) {
          const l = i < 2 ? Math.round(shade * 0.75) : shade;
          light.push(l, l + 3, l + 11);
        }
      }
      const j = pos.length / 3;
      pos.push(a[0], y, a[1], b[0], y, b[1], b[0], y + h, b[1], a[0], y + h, a[1]);
      const x = Math.floor(random() * 16) / 16,
        v = Math.floor(random() * 4) / 4;
      uv.push(x, v, x + 0.0625, v, x + 0.0625, v + 0.25, x, v + 0.25);
      idx.push(j, j + 1, j + 2, j, j + 2, j + 3);
    },
    finish(range) {
      const geometry = new T.BufferGeometry();
      geometry.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
      geometry.setIndex(idx.slice());
      if (light.length) geometry.setAttribute("color", new T.Uint8BufferAttribute(light, 3, true));
      mesh(
        geometry,
        new T.MeshBasicMaterial({ map, vertexColors: light.length > 0, alphaTest: 0.38, side: T.DoubleSide }),
        range,
      );
      light.length = pos.length = uv.length = idx.length = 0;
    },
  };
}

// upload the signal once per countdown tick, and once more on the green.
export function startLights() {
  const panel = document.createElement("canvas");
  panel.width = 500;
  panel.height = 100;
  const c = panel.getContext("2d");
  const map = new T.CanvasTexture(panel);
  map.colorSpace = T.SRGBColorSpace;
  let last;
  function update(state) {
    const green = state?.phase === "racing" && state.time < 0.85;
    const signal = green ? 6 : state?.phase === "grid" ? 7 - 2 * state.countdown : 0;
    if (signal === last) return;
    last = signal;
    c.fillStyle = "#0e141a";
    c.fillRect(0, 0, 500, 100);
    for (let i = 0; i < 5; i++) {
      const x = 50 + 100 * i;
      const lens = c.createRadialGradient(x, 50, 0, x, 50, 46);
      lens.addColorStop(0, i >= signal ? "#4a3435" : green ? "#c2ffb1" : "#ffdbb2");
      lens.addColorStop(0.65, i >= signal ? "#2f2224" : green ? "#00ff62" : "#ff1807");
      lens.addColorStop(0.69, i >= signal ? "#202127" : green ? "#009340" : "#bd1a0a");
      lens.addColorStop(1, "#0e141a");
      c.fillStyle = lens;
      c.fillRect(x - 50, 0, 100, 100);
    }
    map.needsUpdate = true;
  }
  update();
  return { material: new T.MeshBasicMaterial({ map }), update };
}

// the paddock sits on the inside of the main straight, under a long ribbon of glass.
function paddock(track, { mesh, block, shadow, random, white, red, steel, blue, black }) {
  const ink = "#141e28",
    chalk = "#fff8e7",
    flame = "#f13f24";
  function sign(p, side, ahead, y, width, height, turn, material) {
    const [x, z] = offset(p, side, ahead);
    const face = mesh(new T.PlaneGeometry(width, height), material);
    face.position.set(x, y, z);
    face.rotation.y = turn - p.h;
    return face;
  }

  const start = track.at(0);
  const lights = startLights();
  block(start, 0, -0.35, 5.72, 4.5, 0.9, 0.33, black);
  sign(start, 0, -0.54, 5.72, 4.48, 0.89, 0, lights.material);
  block(start, 19, 24, 0.005, 13.2, 0.035, 164, 0x3f4344);
  block(start, 13.4, 24, 0.037, 0.18, 0.02, 164, white);
  block(start, 22, 24, 0.043, 0.1, 0.024, 164, 0xe9ae22);
  block(start, 32, 24, 2.8, 14, 5.8, 168, 0x414447);
  block(start, 31.8, 24, 6, 15, 0.83, 170, white);
  block(start, 32, 24, 8, 14, 3.6, 168, 0x405561);
  block(start, 31.3, 24, 10.2, 16, 0.82, 171, white);
  block(start, 23.8, 24, 7.03, 2.8, 0.17, 169, steel);
  block(start, 22.45, 24, 7.96, 0.09, 0.12, 169, white);
  for (let i = 0; i < 21; i++) {
    const s = -56 + i * 8;
    block(start, 24.93, s, 2.4, 0.27, 4.7, 7.3, 0x141922);
    block(start, 24.69, s, 4.92, 0.2, 0.57, 7.55, [red, white, blue][i % 3]);
    block(start, 24.41, s - 4, 3, 1.26, 6, 0.48, white);
    for (const k of [-4, -2, 0, 2]) {
      block(start, 24.96, s + k, 8, 0.21, 3.88, 0.11, steel);
      block(start, 22.43, s + k, 7.53, 0.11, 0.84, 0.06, steel);
    }
    block(start, 23, s, 2.3, 1, 0.7, 0.18, red);
    block(start, 23.6, s, 1.14, 0.14, 2.3, 0.12, steel);
  }
  const circuitName = banner("COSTA   AURELIA", ink, chalk, 9);
  const marque = banner("EXACT   /   RACING", flame, chalk, 9);
  const sponsor = banner("V E L A    SPORT", chalk, ink, 8);
  for (let i = 0; i < 10; i++) {
    const s = -48 + i * 16;
    sign(start, 23.2, s, 10, 15.8, 1.8, -Math.PI / 2, [marque, circuitName, sponsor][i % 3]);
    sign(track.at(s), 11.85, 0, 0.43, 15.8, 0.97, -Math.PI / 2, [circuitName, sponsor, marque][i % 3]);
  }

  // two staggered files of painted grid boxes and a checked timing stripe.
  for (let i = 0; i < 14; i++) {
    const x = i % 2 ? 2.8 : -2.8,
      s = -3 - i * 6;
    block(track.at(s), x, 0, 0.021, 3, 0.016, 0.16, white);
    for (const side of [-1, 1]) block(track.at(s), x + 1.42 * side, -0.8, 0.021, 0.16, 0.016, 1.6, white);
    block(track.at(s), x, -0.4, 0.02, 1.1, 0.015, 0.11, 0xffbf3e);
  }
  for (let i = 0; i < 36; i++)
    for (let j = 0; j < 2; j++)
      block(start, (i - 17.5) * 0.4, j * 0.4, 0.021, 0.401, 0.018, 0.401, (i + j) % 2 ? black : white);

  for (const [s, material] of [
    [0, marque],
    [659, circuitName],
    [1004, sponsor],
    [1372, marque],
    [2064, circuitName],
  ]) {
    const p = track.at(s);
    for (const side of [-1, 1]) {
      block(p, side * 12.96, 0, 3.8, 0.7, 7.7, 1.07, black);
      block(p, side * 12.96, -0.59, 3.9, 0.52, 6.6, 0.1, red);
      block(p, side * 12.96, 0, 0.5, 1.4, 1.14, 1.55, white);
    }
    block(p, 0, 0, 7.47, 26.8, 2.7, 0.88, black);
    block(p, 0, 0, 6.15, 26.8, 0.1, 1, white);
    sign(p, 0, -0.46, 7.47, 26.38, 2.31, 0, material);
    shadow(p, 0, 0, 26.8, 4.7, 7.5);
  }

  const audience = spectators(mesh, random);
  function terrace(s, side, width) {
    const p = track.at(s);
    const part = (x, y, z, w, h, d, color, tilt = 0) => block(p, x * side, z, y, w, h, d, color, tilt * side);
    for (let row = 0; row < 10; row++) {
      const height = 1.38 + row * 0.66;
      part(16.6 + row, height / 2, 0, 1, height, width, steel);
      part(16.6 + row, height + 0.075, 0, 0.97, 0.15, width, row % 2 ? blue : black);
      for (let j = 0; j < width * 1.23 - 1; j++) {
        if (j % 11 === 0 || random() < 0.055) continue;
        const z = j / 1.23 - width * 0.5 + 0.8 + random() * 0.3;
        audience.seat(p, (16.6 + row) * side, z, height + 0.12, 1.04 + random() * 0.24);
      }
    }
    part(21, 10.64, 0, 14, 0.26, width + 1, white, -0.125);
    part(13.95, 11.46, 0, 0.15, 0.62, width + 1, red);
    part(27, 9.6, 0, 0.14, 0.95, width + 1, black);
    part(16, 0.82, 0, 0.1, 1.76, width, blue);
    for (let i = -width / 2; i <= width / 2; i += width / 4) {
      part(26.3, 4.96, i, 0.25, 10.22, 0.33, steel);
      part(15.8, 5.6, i, 0.19, 11.2, 0.22, white);
      part(20.65, 10.3, i, 13.72, 0.37, 0.22, black, -0.125);
    }
    shadow(p, 21 * side, 0, 14, width, 10.7);
  }
  terrace(-26, -1, 48);
  terrace(24, -1, 48);
  terrace(368, -1, 55);
  terrace(677, 1, 44);
  terrace(998, 1, 46);
  terrace(1360, -1, 66);
  terrace(2065, 1, 52);
  audience.finish();
  return lights.update;
}

function landscape(track, { random, solid, box, block, ink, leaves, brush, red, white, blue, steel }) {
  // protect every part of the real circuit, including adjacent return straights.
  const borders = new Map();
  const cell = (x, z) => Math.floor(x / 20) * 1000 + Math.floor(z / 20);
  for (const p of track.points) {
    const k = cell(p.x, p.z);
    if (!borders.has(k)) borders.set(k, []);
    borders.get(k).push(p);
  }
  function clear(x, z) {
    if (x < -26 || x > 563 || z < -332 || z > 387) return false;
    if (x < 48 && z > -120 && z < 75) return false;
    for (const [s, w] of [
      [368, 52],
      [677, 46],
      [998, 48],
      [1360, 59],
      [2065, 49],
    ]) {
      const p = track.at(s);
      if ((x - p.x) ** 2 + (z - p.z) ** 2 < w * w) return false;
    }
    const key = cell(x, z);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const group = borders.get(key + i * 1000 + j);
        if (group?.some((p) => (x - p.x) ** 2 + (z - p.z) ** 2 < 20 * 20)) return false;
      }
    return true;
  }

  // two intersecting cuts from a shaded high-resolution tree. keep the planes
  // fixed in world space so the trunk never pivots with the driver's head.
  function tree(x, z) {
    if (!clear(x, z)) return;
    const scrub = random() < 0.33;
    const height = scrub ? 3.5 + random() * 6 : 8 + random() * 11;
    const width = height * (scrub ? 1.21 : 0.67) * (0.91 + random() * 0.23);
    const angle = random() * Math.PI;
    const tint = new T.Color(0.93 + random() * 0.34, 0.98 + random() * 0.29, 0.87 + random() * 0.23);
    for (let i = 0; i < 2; i++)
      solid(
        scrub ? brush : leaves,
        x,
        height * 0.5 - 0.16,
        z,
        width,
        height,
        1,
        tint,
        angle + i * Math.PI * 0.5,
      );
    ink.save();
    ink.translate(x, z);
    ink.rotate(Math.atan2(-sun.z, -sun.x));
    const length = (height * Math.hypot(sun.x, sun.z)) / sun.y;
    ink.beginPath();
    ink.ellipse(0, 0, width * 0.24, width * 0.22, 0, 0, Math.PI * 2);
    ink.fill();
    ink.fillRect(0, -0.22, length * 0.61, 0.44);
    ink.beginPath();
    for (let i = 0; i <= 21; i++) {
      const theta = (i / 21) * Math.PI * 2;
      const r = 0.93 + 0.13 * Math.sin(i * 8.3 + x);
      ink.lineTo(length * (0.71 + 0.32 * r * Math.cos(theta)), width * 0.48 * r * Math.sin(theta));
    }
    ink.fill();
    ink.restore();
  }
  for (let i = 0; i < 840; i++) tree(-20 + random() * 576, -313 + random() * 681);
  for (let x = 0; x < 560; x += 8) tree(x, -323 + random() * 14);
  for (let z = -310; z < 219; z += 8) tree(552 + random() * 6, z);
  for (let s = 0; s < track.length; s += 12 + random() * 16) {
    const p = track.at(s);
    if (s < 90 || (s > 1560 && s < 2100)) continue;
    for (const side of [-1, 1]) {
      if (random() < 0.25) continue;
      tree(...offset(p, side * (21 + random() * 4)));
    }
  }

  // cast the masts across the verge with the same sun vector as the trees.
  function lampShadow(p, side) {
    const [x, z] = offset(p, side * 13.17);
    ink.save();
    ink.beginPath();
    ink.moveTo(x, z);
    ink.lineTo(x - (10.4 * sun.x) / sun.y, z - (10.4 * sun.z) / sun.y);
    ink.strokeStyle = "#aeaeae";
    ink.lineWidth = 0.36;
    ink.stroke();
    ink.restore();
  }
  // lean advertising pennants and isolated light masts punctuate the fast sections.
  for (let s = 0; s < track.length; s += 49) {
    const p = track.at(s);
    for (const side of [-1, 1]) {
      if (s > 1440 && s < 2080 && side === -1) continue;
      lampShadow(p, side);
      block(p, side * 13.17, 0, 5.15, 0.16, 10.5, 0.16, steel);
      block(p, side * 12.3, 0, 10.4, 1.94, 0.12, 0.14, steel);
      block(p, side * 11.4, 0, 10.25, 0.89, 0.33, 0.86, 0x374046);
      block(p, side * 11.4, 0, 10.06, 0.86, 0.06, 0.82, white);
    }
  }
  for (const [s, side] of [
    [86, -1],
    [435, -1],
    [846, 1],
    [1167, -1],
    [1552, 1],
    [2020, -1],
    [2170, 1],
  ]) {
    for (let i = 0; i < 6; i++) {
      const p = track.at(s + i * 8);
      block(p, side * 13.65, 0, 3.67, 0.11, 7.5, 0.11, steel);
      const [x, z] = offset(p, side * 13.65);
      box(x + 0.89, 6.8, z + 0.31, 1.85, 1.18, 0.036, [red, white, blue][i % 3], 0.36);
    }
  }
}
