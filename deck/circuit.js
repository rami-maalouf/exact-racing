import * as T from "./three.js";
import { coast, sun } from "./coast.js";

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

// noise at three scales keeps leaf clusters legible without geometric leaves.
function foliageTexture() {
  let seed = 996;
  const random = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const c = canvas.getContext("2d");
  c.fillStyle = "#a19d9b";
  c.fillRect(0, 0, 256, 256);
  for (const spread of [24, 9, 3]) {
    for (let i = 0; i < 58000 / (spread * spread); i++) {
      const x = random() * 256,
        y = random() * 256;
      c.fillStyle = random() < 0.54 ? "#60675b88" : "#ffffde99";
      c.beginPath();
      c.ellipse(x, y, spread, spread * (0.3 + random() * 0.58), random() * Math.PI, 0, Math.PI * 2);
      c.fill();
    }
  }
  const texture = new T.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.repeat.set(2, 1);
  return texture;
}

export function buildCircuit(scene, track) {
  let seed = 873;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  function mesh(geometry, material) {
    const result = new T.Mesh(geometry, material);
    scene.add(result);
    return result;
  }
  const textures = new Map();
  function texture(name, repeat = 1) {
    if (!textures.has(name)) {
      const image = new T.TextureLoader().load(new URL("./coast/" + name + ".jpg", import.meta.url).href);
      image.wrapS = image.wrapT = T.RepeatWrapping;
      image.colorSpace = T.SRGBColorSpace;
      image.anisotropy = 4;
      if (repeat !== 1) image.repeat.setScalar(repeat);
      textures.set(name, image);
    }
    return textures.get(name);
  }

  // batch repeated solids by shape, tinting per instance. smaller batches of
  // foliage disappear at the fog limit or when the camera turns away.
  const batches = new Map();
  const unit = new T.BoxGeometry(1, 1, 1);
  const rock = new T.IcosahedronGeometry(0.5, 0);
  const frond = new T.IcosahedronGeometry(0.53, 1);
  const needle = new T.LatheGeometry(
    [
      [0, -0.5],
      [0.36, -0.47],
      [0.5, -0.28],
      [0.46, 0.07],
      [0.32, 0.34],
      [0, 0.5],
    ].map(([x, y]) => new T.Vector2(x, y)),
    6,
  );
  const trunk = new T.CylinderGeometry(0.34, 0.5, 1, 6);
  const transform = new T.Object3D();
  const paint = new T.MeshLambertMaterial();
  const foliage = new T.MeshLambertMaterial({ map: foliageTexture(), color: new T.Color(1.74, 1.69, 1.55) });
  function solid(shape, x, y, z, w, h, d, colour, heading = 0, roll = 0) {
    // keep the high-density seating and landscape patches separately cullable.
    const index =
      shape === unit || shape === frond || shape === needle
        ? Math.floor((x + 70) / 185) * 10 + Math.floor((z + 375) / 180)
        : 0;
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
      const batch = new T.InstancedMesh(
        shape,
        shape === needle || shape === frond ? foliage : paint,
        group.length,
      );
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
  ink.fillStyle = "#999999";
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
  function groundMaterial(opts) {
    const mat = new T.MeshLambertMaterial({ side: T.DoubleSide, ...opts });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.shadowPlan = { value: shadows };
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
  const land = mesh(
    new T.PlaneGeometry(880, 910),
    groundMaterial({ color: 0xa4e49b, map: texture("grass_path_2_Diffuse", 55) }),
  );
  land.rotation.x = -Math.PI / 2;
  land.position.set(410, -0.074, -62);
  box(410, -2.12, -62, 880, 4, 910, 0xb0a78a);

  // one strip per material. lateral offsets stay perpendicular to the racing surface.
  const n = track.points.length;
  function ribbon(material, bands, uvLength = 12) {
    const positions = [],
      uvs = [],
      indices = [],
      colours = [];
    for (const band of bands) {
      const [left, right, y, colour] = band;
      for (let i = 0; i <= n; i++) {
        const p = track.points[i % n];
        const hue = new T.Color(typeof colour === "function" ? colour(p, i) : colour);
        const k = positions.length / 3;
        for (const [edge, u] of [
          [left, 0],
          [right, 1],
        ]) {
          const [x, z] = offset(p, edge);
          positions.push(x, y, z);
          uvs.push(u, (i / n) * Math.round(track.length / uvLength));
          colours.push(hue.r, hue.g, hue.b);
        }
        if (i) indices.push(k - 2, k - 1, k + 1, k - 2, k + 1, k);
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
    geo.setAttribute("color", new T.Float32BufferAttribute(colours, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    material.vertexColors = true;
    mesh(geo, material);
  }
  const white = 0xf8f4e8,
    red = 0xef3a20,
    steel = 0x808783,
    black = 0x15212b,
    blue = 0x104156;
  ribbon(groundMaterial({ map: texture("asphalt_02_Diffuse") }), [[-7.5, 7.5, 0, 0xacafb2]], 22);

  const verge = [];
  for (const side of [-1, 1]) {
    const band = (a, b, y, c) => verge.push(side < 0 ? [-b, -a, y, c] : [a, b, y, c]);
    band(7.03, 7.22, 0.012, white);
    band(7.5, 8.8, -0.01, 0x80837c);
    band(8.8, 11.6, -0.025, 0x52756a);
    band(9.05, 9.18, -0.013, white);
    band(11.6, 12.4, -0.033, 0x817c65);
  }
  ribbon(groundMaterial({}), verge);

  // independently coloured kerb sections have sharp transitions at speed.
  const kerbs = [],
    curbColours = [];
  for (let i = 0; i < n; i++) {
    const p = track.points[i],
      q = track.points[(i + 1) % n];
    if (Math.abs(p.bend) < 0.0024 && Math.abs(track.at(i * track.step + 24).bend) < 0.006) continue;
    for (const side of [-1, 1]) {
      const a = offset(p, side * 7.34),
        b = offset(p, side * 8.74),
        c = offset(q, side * 8.74),
        d = offset(q, side * 7.34);
      const colour = new T.Color(i % 2 ? white : red);
      for (const [x, z] of [a, b, c, a, c, d]) {
        kerbs.push(x, 0.018, z);
        curbColours.push(colour.r, colour.g, colour.b);
      }
    }
  }
  const kerb = new T.BufferGeometry();
  kerb.setAttribute("position", new T.Float32BufferAttribute(kerbs, 3));
  kerb.setAttribute("color", new T.Float32BufferAttribute(curbColours, 3));
  kerb.computeVertexNormals();
  mesh(kerb, groundMaterial({ vertexColors: true }));

  // dark rubber in pairs, broader on the braking approaches.
  const wear = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i <= n; i++) {
      const p = track.points[i % n];
      const s = i * track.step;
      const line = 132 * p.bend - 96 * track.at(s + 45).bend + 0.35 * Math.sin(s * 0.053);
      const width = 0.34 + Math.abs(p.bend) * 9;
      for (const edge of [-1, 1]) {
        const [x, z] = offset(p, line + side * 0.98 + edge * width);
        wear.push(x, 0.003, z);
      }
    }
  }
  const rubber = new T.BufferGeometry();
  const faces = [];
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < n; i++) {
      const k = j * (n + 1) * 2 + i * 2;
      faces.push(k, k + 1, k + 3, k, k + 3, k + 2);
    }
  rubber.setAttribute("position", new T.Float32BufferAttribute(wear, 3));
  rubber.setIndex(faces);
  mesh(
    rubber,
    new T.MeshBasicMaterial({ color: 0x0e0f13, transparent: true, opacity: 0.14, depthWrite: false }),
  );

  // continuous safety rail and braking distance boards.
  const railCount = Math.ceil(track.length / 6);
  for (let i = 0; i < railCount; i++) {
    const a = track.at((track.length * i) / railCount),
      b = track.at((track.length * (i + 1)) / railCount);
    for (const side of [-1, 1]) {
      const [x, z] = offset(a, side * 12.2),
        [u, v] = offset(b, side * 12.2);
      const length = Math.hypot(u - x, v - z),
        h = Math.atan2(u - x, z - v);
      const centre = { x: (x + u) / 2, z: (z + v) / 2, h };
      const rail = Math.abs(a.bend) > 0.009 && side * a.bend < 0;
      block(centre, 0, 0, 0.42, 0.45, 1.04, length + 0.075, rail ? (i % 3 ? white : red) : steel);
      block(centre, -side * 0.22, 0, 0.87, 0.12, 0.15, length + 0.05, white);
      block(centre, -side * 0.225, 0, 0.29, 0.065, 0.1, length + 0.03, 0x434a4d);
      block(centre, side * 0.26, length * 0.5, 0.54, 0.14, 1.4, 0.14, black);
      shadow(centre, 0, 0, 0.87, length + 0.1, 0.46);
    }
  }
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
      block(spot, side * 10.7, 0, 1, 0.11, 2.5, 0.16, steel);
      const [x, z] = offset(spot, side * 10.7, -0.12);
      const board = mesh(new T.PlaneGeometry(2.24, 1.36), boards[i]);
      board.rotation.y = -spot.h;
      board.position.set(x, 1.95, z);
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
    trunk,
    needle,
    frond,
  };
  const updateLights = paddock(track, kit);
  landscape(track, kit);
  finish();
  shadows.needsUpdate = true;
  return (time, _camera, state) => {
    updateSea(time);
    updateLights(state);
  };
}

// atlas of seated spectators. each occupies a cutout within its own row.
function spectators(mesh, random) {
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
    const shirt = pick(["#ffc64b", "#ad3924", "#fc6546", "#ecd7bc", "#386580", "#e5e3dd", "#29272a"]);
    const skin = pick(["#805642", "#cc8c5a", "#c99375", "#6f4c39"]);
    const hair = pick(["#332821", "#6d412a", "#302824", "#e2b070"]);
    oval(31, 107, 20, 30, "#1c2635");
    oval(14, 79, 6, 26, skin);
    oval(49, 79, 6, 26, skin);
    oval(31, 65, 20, 37, shirt);
    oval(31, 53, 24, 17, shirt);
    oval(31, 33, 7, 11, skin);
    oval(31, 21, 12, 14, hair);
    oval(31, 25, 10, 13, skin);
    if (i % 3) {
      oval(31, 14, 13, 9, shirt);
      oval(i % 2 ? 27 : 35, 20, 15, 3, shirt);
    }
    if (i % 5) oval(31, 25, 10, 3, "#191b25");
    c.restore();
  }
  const map = new T.CanvasTexture(atlas);
  map.colorSpace = T.SRGBColorSpace;
  const pos = [],
    uv = [],
    idx = [];
  const geometry = new T.BufferGeometry();
  return {
    seat(p, side, ahead, y, h) {
      const a = offset(p, side, ahead - 0.39),
        b = offset(p, side, ahead + 0.39);
      const j = pos.length / 3;
      pos.push(a[0], y, a[1], b[0], y, b[1], b[0], y + h, b[1], a[0], y + h, a[1]);
      const x = Math.floor(random() * 16) / 16,
        v = Math.floor(random() * 4) / 4;
      uv.push(x, v, x + 0.0625, v, x + 0.0625, v + 0.25, x, v + 0.25);
      idx.push(j, j + 1, j + 2, j, j + 2, j + 3);
    },
    finish() {
      geometry.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
      geometry.setIndex(idx);
      mesh(geometry, new T.MeshBasicMaterial({ map, alphaTest: 0.38, side: T.DoubleSide }));
    },
  };
}

// upload the signal once per countdown tick, and once more on the green.
function startLights() {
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
  block(start, 19, 24, 0.005, 13.2, 0.035, 164, 0x44464b);
  block(start, 13.4, 24, 0.037, 0.18, 0.02, 164, white);
  block(start, 22, 24, 0.043, 0.1, 0.024, 164, 0xe9ae22);
  block(start, 32, 24, 2.8, 14, 5.8, 168, 0x5e6264);
  block(start, 31.8, 24, 6, 15, 0.83, 170, white);
  block(start, 32, 24, 8, 14, 3.6, 168, 0x274254);
  block(start, 31.3, 24, 10.2, 16, 0.82, 171, white);
  block(start, 23.8, 24, 7.03, 2.8, 0.17, 169, steel);
  block(start, 22.45, 24, 7.96, 0.09, 0.12, 169, white);
  for (let i = 0; i < 21; i++) {
    const s = -56 + i * 8;
    block(start, 24.93, s, 2.4, 0.27, 4.7, 7.3, 0x202636);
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
    sign(track.at(s), 11.78, 0, 0.43, 15.8, 0.97, -Math.PI / 2, [circuitName, sponsor, marque][i % 3]);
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
      block(p, side * 10, 0, 3.8, 0.7, 7.7, 1.07, black);
      block(p, side * 10, -0.59, 3.9, 0.52, 6.6, 0.1, red);
      block(p, side * 10, 0, 0.5, 1.4, 1.14, 1.55, white);
    }
    block(p, 0, 0, 7.47, 21, 2.7, 0.88, black);
    block(p, 0, 0, 6.15, 20.8, 0.1, 1, white);
    sign(p, 0, -0.46, 7.47, 20.64, 2.31, 0, material);
    shadow(p, 0, 0, 21, 4.7, 7.5);
  }

  const audience = spectators(mesh, random);
  function terrace(s, side, width) {
    const p = track.at(s);
    const part = (x, y, z, w, h, d, color, tilt = 0) => block(p, x * side, z, y, w, h, d, color, tilt * side);
    for (let row = 0; row < 10; row++) {
      const height = 1.38 + row * 0.66;
      part(16.6 + row, height / 2, 0, 1, height, width, steel);
      part(16.6 + row, height + 0.075, 0, 0.97, 0.15, width, row % 2 ? blue : black);
      for (let j = 0; j < width - 1; j++) {
        if (j % 11 === 0 || random() < 0.12) continue;
        const z = j - width * 0.5 + 0.8 + random() * 0.3;
        audience.seat(p, (16.6 + row) * side, z, height + 0.12, 1.18 + random() * 0.36);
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

function landscape(track, { random, solid, box, block, ink, trunk, needle, frond, red, white, blue, steel }) {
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
    if (x < 48 && z > -120 && z < 67) return false;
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

  function tree(x, z) {
    if (!clear(x, z)) return;
    const height = 7 + random() * 8;
    const cypress = random() < 0.43;
    solid(trunk, x, height * 0.32, z, 0.46, height * 0.64, 0.46, 0x4f4032);
    const shadowX = x - (height * 0.68 * sun.x) / sun.y,
      shadowZ = z - (height * 0.68 * sun.z) / sun.y;
    ink.beginPath();
    ink.ellipse(shadowX, shadowZ, cypress ? 7 : 5, cypress ? 1.43 : 4.7, 0.62, 0, Math.PI * 2);
    ink.fill();
    if (cypress) {
      solid(needle, x, height * 0.57, z, 2.65, height, 2.66, 0x203e31, random() * 3);
      solid(needle, x + 0.68, height * 0.45, z + 0.4, 1.77, height * 0.67, 2, 0x2d4c28, random() * 3);
    } else {
      for (let j = 0; j < 4; j++) {
        const angle = j * 1.86 + height;
        const width = height * (0.34 + random() * 0.19);
        if (j % 2 === 0)
          solid(
            trunk,
            x + Math.cos(angle),
            height * 0.59,
            z + Math.sin(angle),
            0.26,
            height * 0.39,
            0.29,
            0x503e2e,
            angle,
            -0.55,
          );
        solid(
          frond,
          x + Math.cos(angle) * 2,
          height * (0.69 + 0.052 * j),
          z + Math.sin(angle) * 2,
          width,
          0.48 * width,
          width * 1.16,
          [0x283e26, 0x344d27, 0x50682d, 0x61763d][j],
          angle,
          0.12,
        );
      }
    }
  }
  for (let i = 0; i < 620; i++) tree(-20 + random() * 576, -313 + random() * 681);
  for (let s = 0; s < track.length; s += 12 + random() * 16) {
    const p = track.at(s);
    if (s < 210 || (s > 1560 && s < 2100)) continue;
    for (const side of [-1, 1]) {
      if (random() < 0.25) continue;
      tree(...offset(p, side * (21 + random() * 4)));
    }
  }

  // lean advertising pennants and isolated light masts punctuate the fast sections.
  for (let s = 0; s < track.length; s += 49) {
    const p = track.at(s);
    for (const side of [-1, 1]) {
      if (s > 1440 && s < 2080 && side === -1) continue;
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
