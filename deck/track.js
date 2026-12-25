import { grandsPrix } from "./gp.js";

// coordinates are metres east and south of the timing stripe.
const knots = [
  [0, 0],
  [0, -140],
  [3, -204],
  [24, -251],
  [82, -280],
  [171, -275],
  [242, -248],
  [265, -195],
  [252, -146],
  [183, -91],
  [160, -45],
  [183, 6],
  [242, 21],
  [301, -21],
  [335, -120],
  [367, -171],
  [430, -192],
  [492, -161],
  [522, -62],
  [514, 53],
  [464, 136],
  [374, 175],
  [320, 233],
  [309, 303],
  [269, 352],
  [208, 349],
  [170, 312],
  [156, 234],
  [112, 187],
  [57, 180],
  [15, 159],
  [0, 115],
];

function sample(i, t) {
  const p = (j) => knots[(i + j + knots.length) % knots.length];
  return [0, 1].map((k) => {
    const [a, b, c, d] = [-1, 0, 1, 2].map((j) => p(j)[k]);
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  });
}
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function makeTrack() {
  const arc = [{ x: 0, z: 0, s: 0 }];
  let length = 0;
  for (let i = 0; i < knots.length; i++) {
    for (let j = 1; j <= 80; j++) {
      const [x, z] = sample(i, j / 80),
        prev = arc.at(-1);
      length += Math.hypot(x - prev.x, z - prev.z);
      arc.push({ x, z, s: length });
    }
  }
  const n = Math.ceil(length / 2),
    step = length / n;
  let j = 1;
  const plan = Array.from({ length: n }, (_, i) => {
    const s = i * step;
    while (arc[j].s < s) j++;
    const a = arc[j - 1],
      b = arc[j],
      t = (s - a.s) / (b.s - a.s);
    return [a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t];
  });
  return course(
    {
      key: "aurelia",
      name: "Costa Aurelia",
      country: "Riviera",
      start: 0,
      sectors: [length / 3, (2 * length) / 3],
      corners: [],
    },
    n,
    step,
    () => plan,
  );
}

// all side offsets are positive distances measured from the centre.
function verge(profile, s, half, bend, room = 1.7) {
  const { walls, kerbs, runoff, closest = room } = profile;
  const j = walls.findIndex(([station]) => station > s);
  const [start, a] = walls[j - 1],
    [end, b] = walls[j];
  const f = (s - start) / (end - start);
  // clip the inside of the tightest turns before adjacent normals intersect.
  const wall = Math.max(half + closest, Math.min(a + (b - a) * f, bend > 0 ? 0.8 / bend : Infinity));
  const slab = kerbs.find(([from, to]) => s >= from && s < to);
  const kerb = slab ? (slab[2] ?? 1.25) : 0;
  let rise = slab ? (slab[3] ?? 0.052) : 0;
  if (slab?.[4]) {
    const t = Math.min(1, (s - slab[0]) / slab[4]);
    rise *= t * t * (3 - 2 * t);
  }
  let strip = 0;
  for (const [start, entry, exit, end, depth] of profile.strips ?? []) {
    if (s > start && s < end) {
      strip = depth * Math.min(1, (s - start) / (entry - start), (end - s) / (end - exit));
    }
  }
  const apron = runoff.find(([from, to]) => s >= from && s < to);
  const [from, to, width, gravel = 0, endWidth = width] = apron ?? [0, 1, 0.45];
  const pavement = width + ((endWidth - width) * (s - from)) / (to - from);
  return { wall, kerb, rise, paved: Math.min(wall, half + kerb + pavement), gravel, strip };
}

const beach = { wall: 11.9, kerb: 1.3, rise: 0.052, paved: 9.4, gravel: 1, strip: 0 };
// plan() gives the middle of the road as [east, south], and more(i) what the survey knows about station i beside it.
function course(data, n, step, plan, more = () => ({})) {
  const length = n * step;
  // the garage shows every circuit, but a visitor drives one. so a road is worked out when somebody first asks for it.
  let points;
  function road() {
    if (points) return points;
    points = plan().map(([x, z], i) => ({ x, z, ...more(i) }));
    const p = (i) => points[(i + n) % n];
    points.forEach((v, i) => (v.h = Math.atan2(p(i + 2).x - p(i - 2).x, p(i - 2).z - p(i + 2).z)));
    points.forEach((v, i) => (v.bend = wrap(p(i + 2).h - p(i - 2).h) / (4 * step)));
    points.forEach((v, i) => {
      v.y ??= 0;
      v.bank ??= 0;
      v.half ??= 7.5;
      v.grade = data.stations ? (p(i + 2).y - p(i - 2).y) / (4 * step) : 0;
      v.sag = data.stations ? (p(i + 5).y - 2 * v.y + p(i - 5).y) / (5 * step) ** 2 : 0;
      v.left = data.left ? verge(data.left, i * step, v.half, -v.bend, data.room) : beach;
      v.right = data.right ? verge(data.right, i * step, v.half, v.bend, data.room) : beach;
    });
    return points;
  }
  const side = (a, b, t) => ({
    wall: a.wall + (b.wall - a.wall) * t,
    kerb: a.kerb + (b.kerb - a.kerb) * t,
    rise: a.rise + (b.rise - a.rise) * t,
    paved: a.paved + (b.paved - a.paved) * t,
    gravel: t < 0.5 ? a.gravel : b.gravel,
    strip: a.strip + (b.strip - a.strip) * t,
  });
  function at(s) {
    const index = (((s % length) + length) % length) / step,
      i = Math.floor(index),
      t = index - i;
    const a = road()[i % n],
      b = road()[(i + 1) % n];
    return {
      x: a.x + (b.x - a.x) * t,
      z: a.z + (b.z - a.z) * t,
      y: a.y + (b.y - a.y) * t,
      h: a.h + wrap(b.h - a.h) * t,
      bend: a.bend + (b.bend - a.bend) * t,
      half: a.half + (b.half - a.half) * t,
      grade: a.grade + (b.grade - a.grade) * t,
      bank: a.bank + (b.bank - a.bank) * t,
      sag: a.sag + (b.sag - a.sag) * t,
      left: side(a.left, b.left, t),
      right: side(a.right, b.right, t),
    };
  }
  // the pits lie to the right of the road, or to the left at -1. concrete stands round the lap of a street circuit.
  // room is the least space between the road and a barrier, where a circuit has less than the others.
  const { key, name, country, start, corners, sectors, room, pits = 1, street = false, ease = 0, cut = 1, wide = false } = data;
  return {
    get points() {
      return road();
    },
    plan, at, step, length, key, name, country, start, corners, sectors, room, pits, street, ease, cut, wide,
  };
}

export const track = makeTrack();
export const circuits = [
  track,
  ...grandsPrix.map((data) => {
    const values = data.stations,
      n = values.length / 5;
    const plan = () => Array.from({ length: n }, (_, i) => [values[i * 5] / 1000, values[i * 5 + 1] / 1000]);
    const more = (i) => ({ y: values[i * 5 + 2] / 1000, half: values[i * 5 + 3] / 100, bank: values[i * 5 + 4] / 10000 });
    // an odd official length needs a step beside two metres.
    return course(data, n, data.length ? data.length / n : 2, plan, more);
  }),
];

export const circuit = (key) => circuits.find((t) => t.key === key) ?? track;

export function position(track, s, offset = 0) {
  const p = track.at(s);
  p.x += Math.cos(p.h) * offset;
  p.z += Math.sin(p.h) * offset;
  p.y += p.bank * offset;
  return p;
}
