import * as T from "../../three.js";

// what stands behind the island: the blocks of the city, the bridges over the river and the masts of the power line.
// where they stand and how high they are is measured in the open surface of 2023 and 2024. tools/montreal/city.py writes
// the city, and the numbers below come from sections through the same surface. what a bridge has below its road, and
// where its piers stand, is an estimate after photographs. nothing carries a name.
const green = 0x5f7a72,
  grey = 0x6d777a,
  dark = 0x4a5254,
  pale = 0xb4b1a6,
  stone = 0x8f8a7d;
const houses = [0xb3a694, 0x99705c, 0xc4c0b6, 0x8d8a84, 0xa98f78, 0x9aa3a8, 0x6f7f8b, 0x5b6872, 0xb8b4aa, 0x84594c, 0x515d66];

export async function loadCity() {
  const answer = await fetch(new URL("../../survey/montreal-city.bin", import.meta.url));
  if (!answer.ok) throw Error("The city did not load");
  return new Int16Array(await answer.arrayBuffer());
}

// a value between measured ones.
function table(...rows) {
  return (s) => {
    let i = 1;
    while (i < rows.length - 1 && rows[i][0] < s) i++;
    const [[a, from], [b, to]] = [rows[i - 1], rows[i]];
    return T.MathUtils.lerp(from, to, T.MathUtils.clamp((s - a) / (b - a), 0, 1));
  };
}

// a place on a line of corners: metres along it, metres to its right and the height.
function route(...corners) {
  const legs = corners.slice(1).map(([x, z], i) => {
    const [a, b] = corners[i],
      long = Math.hypot(x - a, z - b);
    return { a, b, long, u: (x - a) / long, v: (z - b) / long };
  });
  return (s, side, y) => {
    let k = 0;
    while (k < legs.length - 1 && s > legs[k].long) s -= legs[k++].long;
    const { a, b, u, v } = legs[k];
    return new T.Vector3(a + u * s - v * side, y, b + v * s + u * side);
  };
}

// all parts of one side of the horizon are one draw.
function frame(ctx) {
  const parts = [],
    up = new T.Vector3(0, 1, 0);
  const put = (right, top, back, middle, color) =>
    parts.push([new T.Matrix4().makeBasis(right, top, back).setPosition(middle), color]);
  // a bar from one place to the other, w wide and t thick.
  function bar(a, b, w, t, color) {
    const way = new T.Vector3().subVectors(b, a),
      long = way.length();
    way.divideScalar(long);
    const right = new T.Vector3().crossVectors(way, Math.abs(way.y) > 0.99 ? new T.Vector3(1, 0, 0) : up).normalize(),
      top = new T.Vector3().crossVectors(right, way);
    put(right.multiplyScalar(w), top.multiplyScalar(t), way.multiplyScalar(-long), a.clone().lerp(b, 0.5), color);
  }
  // something upright on a line, w across it and d along it.
  function post(at, s, side, foot, top, w, d, color) {
    const right = at(s, side + 1, 0).sub(at(s, side, 0));
    const back = new T.Vector3().crossVectors(right, up);
    put(right.multiplyScalar(w), new T.Vector3(0, top - foot, 0), back.multiplyScalar(d), at(s, side, (foot + top) / 2), color);
  }
  // steel triangles between a lower and an upper line. the road hides one of the two lines.
  function lattice(at, from, to, panel, sides, low, high, w, color, lines = [low, high]) {
    const count = Math.max(2, Math.round((to - from) / panel)),
      step = (to - from) / count;
    for (const side of sides)
      for (let i = 0; i < count; i++) {
        const [s, e] = [from + i * step, from + (i + 1) * step];
        for (const y of lines) bar(at(s, side, y(s)), at(e, side, y(e)), w, w, color);
        if (i % 2) bar(at(s, side, high(s)), at(e, side, low(e)), w * 0.8, w * 0.8, color);
        else bar(at(s, side, low(s)), at(e, side, high(e)), w * 0.8, w * 0.8, color);
        if (i) bar(at(s, side, low(s)), at(s, side, high(s)), w * 0.6, w * 0.6, color);
      }
  }
  function finish(name) {
    const mesh = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshLambertMaterial(), parts.length);
    parts.forEach(([matrix, color], i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, new T.Color(color));
    });
    mesh.name = name;
    ctx.structure(mesh, 1e5);
  }
  return { bar, post, lattice, finish };
}

const pairs = (row) => row.slice(1).map((v, i) => [row[i], v]);
const steps = (from, to, step) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);

// the high steel bridge behind the hairpin: two peaks over the main river, then a long way on tall piers, and one more
// arch over the channel for the ships.
function highBridge({ bar, post, lattice }) {
  const at = route([-2325, -2780], [-1858, -2509], [-973, -2284], [227, -2425]);
  const road = table([0, 31.8], [100, 34.5], [300, 44.1], [560, 52.9], [696, 58.6], [798, 61.2], [900, 62], [968, 60.5], [1104, 55], [1300, 47], [1400, 43.2], [1800, 39.8], [1900, 41.3], [2000, 44.9], [2100, 48.8], [2160, 51.1], [2196, 52], [2232, 50.9], [2300, 48], [2661, 33]),
    middle = table([0, 5], [600, 3.5], [1200, 3.5], [1600, 1], [2200, 0], [2661, -1.5]);
  const peaks = table([570, 58], [594, 70], [628, 78], [645, 85], [662, 90], [679, 98], [694, 104.4], [713, 97], [730, 91], [747, 87], [764, 83], [781, 80], [798, 77.5], [832, 75], [866, 75], [900, 75.7], [934, 79], [951, 83], [968, 86.8], [985, 91], [1002, 96], [1024, 105], [1036, 99.5], [1053, 92.5], [1070, 85.5], [1087, 79.5], [1104, 74], [1138, 66], [1150, 58]),
    arch = table([2156, 52], [2167, 59], [2184, 61], [2208, 61], [2225, 58.8], [2236, 51.8]);
  const west = steps(45, 570, 75),
    east = [...steps(1150, 2156, 1006 / 13), ...steps(2236, 2661, 85)];
  const deck = (a, b) => bar(at(a, middle(a), road(a) - 0.5), at(b, middle(b), road(b) - 0.5), 24.5, 2.6, dark);
  for (const [a, b] of [...pairs(west), ...pairs(east)]) {
    deck(a, b);
    if (a === 2156 || Math.abs(a - 2156) < 1) continue;
    const c = middle((a + b) / 2),
      low = (s) => road(s) - 11.5;
    lattice(at, a + 2, b - 2, 12.5, [c - 8, c + 8], low, (s) => road(s) - 1.5, 1, green, [low]);
  }
  for (const s of [...west, ...east]) post(at, s, middle(s), 4, road(s) - 11.5, 19, 5, pale);
  for (const [a, b] of pairs(steps(570, 1150, 58))) deck(a, b);
  for (const s of [694, 1024]) post(at, s, 3.5, 4, road(s) - 15, 30, 10, pale);
  // the lower line hangs down to the two main piers.
  const belly = table([570, 51], [640, 50], [694, 43], [748, 53], [860, 60], [970, 53], [1024, 43], [1080, 48], [1150, 48]);
  lattice(at, 570, 1150, 17, [-5.5, 12.5], belly, peaks, 1.5, green);
  for (const s of steps(587, 1133, 34)) bar(at(s, -5.5, peaks(s)), at(s, 12.5, peaks(s)), 1, 1, green);
  lattice(at, 2156, 2236, 11.4, [-9, 9], road, arch, 1, green, [arch]);
}

// the long low railway bridge behind the first two corners, with a road on both sides. a branch turns away from it, and
// both have a part that goes up for the ships. the survey found it at the top.
function lowBridge({ bar, post, lattice }) {
  const at = route([-1392, 1361], [401, 495]);
  const road = table([0, 21], [100, 22], [500, 24.4], [900, 27.2], [1000, 27.8], [1200, 26.8], [1500, 24.4], [1700, 22.7], [1940, 21]),
    crown = table([0, 31.7], [900, 38.9], [959, 39], [961, 46], [1059, 46], [1061, 39.2], [1300, 37.5], [1500, 36.2], [1940, 32.6]);
  const spans = pairs([...steps(0, 960, 80), ...steps(1060, 1940, 80)]);
  for (const [a, b] of spans) {
    bar(at(a, 0, road(a) - 0.7), at(b, 0, road(b) - 0.7), 25, 2.2, dark);
    const high = (s) => T.MathUtils.lerp(road(s), crown((a + b) / 2), T.MathUtils.clamp(Math.min(s - a - 2, b - 2 - s) / 11, 0, 1));
    lattice(at, a + 2, b - 2, 12.7, [-5.5, 5.5], road, high, 0.9, grey, [high]);
    post(at, a, 0, 5, road(a) - 1.5, 27, 7, stone);
  }
  const branch = route([-181, 776], [-25, 757], [13, 761], [99, 798], [185, 836], [272, 865], [353, 872], [437, 858], [493, 844], [584, 824], [675, 778]);
  const joints = [0, 157, 195, 289, 383, 475, 556, 641],
    rail = table([0, 28], [157, 27], [383, 26], [641, 24.7]);
  for (const [a, b] of pairs(joints)) {
    bar(branch(a, 0, rail(a) - 0.7), branch(b, 0, rail(b) - 0.7), 11, 2, dark);
    if (b - a < 60) continue;
    const high = (s) => rail(s) + 9.3 * T.MathUtils.clamp(Math.min(s - a - 2, b - 2 - s) / 12, 0, 1);
    lattice(branch, a + 2, b - 2, 13, [-4.5, 4.5], rail, high, 0.8, grey, [high]);
    post(branch, a, 0, 5, rail(a) - 1.5, 13, 6, stone);
  }
  bar(branch(699, 0, 24), branch(792, 0, 24), 11, 2, dark);
  // the two parts that go up between their towers.
  for (const [line, a, b, deck, top, wide] of [[at, 1942, 1992, 50, 66, 22], [branch, 642, 698, 61, 73, 11]]) {
    bar(line(a, 0, deck - 1), line(b, 0, deck - 1), wide, 2, dark);
    lattice(line, a + 1, b - 1, 9, [-5.5, 5.5], () => deck, () => top - 3, 1, grey);
    for (const s of [a - 3, b + 3]) {
      for (const side of [-6, 6]) lattice(line, s - 3, s + 3, 3, [side], () => 13, () => top + 1, 0.7, grey);
      for (let y = 20; y < top; y += 13) {
        bar(line(s, -6, y), line(s, 6, y + 9), 0.7, 0.7, grey);
        bar(line(s, 6, y), line(s, -6, y + 9), 0.7, 0.7, grey);
      }
      bar(line(s - 4, 0, top), line(s + 4, 0, top), 14, 5, grey);
    }
  }
}

// the road bridge of concrete to the city. the part over the lap is in island.js.
function roadBridge({ bar, post }) {
  const at = route([-1651, -476], [-1172, -725], [-852, -890], [-800, -926]);
  const road = table([0, 21.3], [120, 22.1], [300, 23.6], [420, 23.9], [600, 23.2], [720, 22], [900, 21.4], [963, 20.2]);
  for (const [a, b] of pairs([0, 90, 180, 270, 360, 450, 540, 630, 720, 810, 900, 963])) {
    bar(at(a, 0, road(a) - 0.3), at(b, 0, road(b) - 0.3), 27, 1.8, pale);
    bar(at(a, 0, road(a) - 2.4), at(b, 0, road(b) - 2.4), 17, 2.8, pale);
    post(at, a, 0, 4, road(a) - 3.6, 15, 4, pale);
  }
}

// the masts carry the power line over the river: place, foot, top and the way of the line.
function masts({ bar }) {
  const line = (x, z, foot, top, way, wide) => {
    const at = (side, along, y) => new T.Vector3(x + side * Math.cos(way) + along * Math.sin(way), foot + y * (top - foot), z + side * Math.sin(way) - along * Math.cos(way));
    const half = (y) => (y < 0.7 ? T.MathUtils.lerp(wide / 2, wide / 11, y / 0.7) : wide / 11),
      w = wide > 12 ? 0.55 : 0.3;
    const levels = [0, 0.2, 0.38, 0.54, 0.7, 0.85, 1];
    for (const [a, b] of pairs(levels))
      for (const [i, k, m, n] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) {
        const [p, q] = [half(a), half(b)];
        bar(at(i * p, k * p, a), at(i * q, k * q, b), w, w, grey);
        bar(at(i * p, k * p, a), at(m * q, n * q, b), w * 0.6, w * 0.6, grey);
        bar(at(i * q, k * q, b), at(m * q, n * q, b), w * 0.6, w * 0.6, grey);
      }
    for (const [y, out] of [[0.74, 0.62], [0.85, 0.75], [0.96, 0.55]])
      for (const side of [-1, 1]) {
        bar(at(0, 0, y), at(side * wide * out, 0, y), w, w, grey);
        bar(at(0, 0, y + 0.035), at(side * wide * out, 0, y), w * 0.7, w * 0.7, grey);
      }
  };
  for (const [x, z, foot, top] of [[304, 462, 14.7, 121], [-561, 856, 6, 101.7], [-1441, 1263, 13.9, 102.2]]) line(x, z, foot, top, -1.14, 22);
  for (const [x, z, foot, top] of [[444, 1217, 9.3, 84], [-5, 1298, 9.2, 65.6], [-556, 1413, 9.1, 72.5], [-998, 1489, 8.7, 64.3]]) line(x, z, foot, top, -1.4, 14);
  for (const [x, z, foot, top] of [[280, 446, 14.8, 54.3], [632, 509, 11.1, 56.1], [627, 169, 12, 52], [619, -70, 12, 52.4], [820, -83, 12, 51.6], [558, -99, 12, 50.5]]) line(x, z, foot, top, 0.1, 9);
}

// the bridge with one tower and its cables, two miles down the river. the top of the tower is what four metres a sample
// have found.
function cableBridge({ bar, post }) {
  const line = [[-1325, 3309, 26], [-725, 3319, 31], [-65, 3349, 44], [695, 3429, 53.5], [1335, 3519, 57], [1674, 3575, 54.7], [2274, 3689, 35]];
  const spots = line.map(([x, z, y]) => new T.Vector3(x, y - 1, z));
  for (const [a, b] of pairs(spots)) bar(a, b, 60, 4, pale);
  const at = route([695, 3429], [1335, 3519], [1674, 3575]);
  for (const s of [-7, 7]) post(at, 646, s, 5, 141, 4, 5, pale);
  for (const s of [-1, 1])
    for (let i = 1; i < 9; i++) bar(at(646, 0, 70 + i * 8.5), at(646 + s * (s < 0 ? 30 : 15) * i, 0, 58), 0.8, 0.8, 0xd8d8d2);
  for (const s of [0, 160, 320, 480]) post(at, s, 0, 5, 52, 40, 4, pale);
}

function city(ctx, rows) {
  const shape = new T.BoxGeometry();
  // nobody sees a house from below.
  shape.setIndex([...shape.index.array].filter((_, i) => i < 18 || i > 23));
  shape.clearGroups();
  const mesh = new T.InstancedMesh(shape, new T.MeshLambertMaterial(), rows.length / 8),
    spot = new T.Object3D();
  for (let i = 0; i < mesh.count; i++) {
    const [x, z, wide, deep, way, foot, top, tone] = rows.subarray(i * 8, i * 8 + 8);
    spot.position.set(x, (foot + top) / 20 - 1, z);
    spot.rotation.y = (-way / 18000) * Math.PI;
    spot.scale.set(wide / 10, (top - foot) / 10 + 2, deep / 10);
    spot.updateMatrix();
    mesh.setMatrixAt(i, spot.matrix);
    mesh.setColorAt(i, new T.Color(houses[tone]));
  }
  mesh.name = "city";
  ctx.structure(mesh, 1e5);
}

export function horizon(ctx, rows) {
  const north = frame(ctx),
    south = frame(ctx);
  highBridge(north);
  roadBridge(north);
  north.finish("bridges in the north");
  lowBridge(south);
  masts(south);
  cableBridge(south);
  south.finish("bridges in the south");
  city(ctx, rows);
}
