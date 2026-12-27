import * as T from "../../three.js";
import { brush, forgetPicture } from "../../brush.js";
import { nearest } from "../../lap.js";
import { ground, trees } from "./city.js";

const { x, z, step, wide, heights } = ground;
const rows = heights.length / wide;

export function floor(px, pz) {
  const c = Math.min(wide - 1.001, Math.max(0, (px - x) / step)),
    r = Math.min(rows - 1.001, Math.max(0, (pz - z) / step));
  const i = Math.floor(c),
    j = Math.floor(r),
    at = (a, b) => 600 + heights[b * wide + a] / 10;
  const low = at(i, j) + (at(i + 1, j) - at(i, j)) * (c - i),
    high = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * (c - i);
  return low + (high - low) * (r - j);
}

// the survey is older than the race. a plant or the corner of a house that stood where the cars now run off moves behind the
// barrier, because nothing stops a car before it.
export function outside(track) {
  const station = nearest(track.points);
  return (x, z) => {
    const p = track.points[station(x, z)],
      side = (x - p.x) * Math.cos(p.h) + (z - p.z) * Math.sin(p.h),
      inside = (side < 0 ? p.left : p.right).wall + 1.5 - Math.abs(side);
    return inside > 0 ? [x + Math.cos(p.h) * Math.sign(side) * inside, z + Math.sin(p.h) * Math.sign(side) * inside] : [x, z];
  };
}

// the picture from tools/vegas/city.py covers this frame. its light is in it already.
export function roofs(texture) {
  const map = texture("vegas-ground");
  return { map, frame: new T.Vector4(x, z + 2900 * (step / 25), 1 / (2500 * (step / 25)), -1 / (2900 * (step / 25))) };
}

export function land({ mesh }, { map, frame }) {
  const pos = [],
    uv = [],
    idx = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < wide; c++) {
      const px = x + c * step,
        pz = z + r * step;
      pos.push(px, 600 + heights[r * wide + c] / 10, pz);
      uv.push((px - frame.x) * frame.z, (pz - frame.y) * frame.w);
      if (r && c) {
        const k = r * wide + c;
        idx.push(k - wide - 1, k - 1, k, k - wide - 1, k, k - wide);
      }
    }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  mesh(geo, new T.MeshBasicMaterial({ map }));

  // behind the survey the city goes on to the mountains: a ring of lights, and the dark ridges over it.
  const far = document.createElement("canvas");
  far.width = 2048;
  far.height = 128;
  const c = brush(far);
  let seed = 5;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  c.fillStyle = "#040507";
  c.beginPath();
  c.moveTo(0, 128);
  for (let i = 0; i <= 2048; i += 4) {
    const a = (i / 2048) * 2 * Math.PI;
    // the highest ridges lie in the west.
    const ridge = 26 + 13 * Math.max(0, Math.cos(a - 4.6)) + 7 * Math.sin(3 * a + 1) + 4 * Math.sin(11 * a) + 2.4 * Math.sin(29 * a + 2) + 1.4 * Math.sin(67 * a);
    c.lineTo(i, 128 - ridge * 1.3);
  }
  c.lineTo(2048, 128);
  c.fill();
  for (let i = 0; i < 5200; i++) {
    const y = 128 - 17 * random() ** 1.6;
    c.fillStyle = `rgba(${random() < 0.7 ? "255,190,110" : "215,230,255"},${0.25 + 0.6 * random()})`;
    c.fillRect(2048 * random(), y, 1.4, 1);
  }
  const ring = new T.CanvasTexture(far);
  ring.colorSpace = T.SRGBColorSpace;
  ring.wrapS = T.RepeatWrapping;
  ring.onUpdate = forgetPicture;
  const card = new T.CylinderGeometry(6500, 6500, 900, 48, 1, true);
  card.translate(-400, 610 + 440, -900);
  mesh(card, new T.MeshBasicMaterial({ map: ring, side: T.BackSide, transparent: true, depthWrite: false, fog: false }));
}

// leaves are cards with holes: the frond of a palm, and a branch of any other tree.
function leaves(draw) {
  const image = document.createElement("canvas");
  image.width = image.height = 256;
  const c = brush(image);
  let seed = 11;
  draw(c, () => (seed = (seed * 16807) % 2147483647) / 2147483647);
  const map = new T.CanvasTexture(image);
  map.colorSpace = T.SRGBColorSpace;
  map.onUpdate = forgetPicture;
  // lamps in the ground shine through the leaves from below.
  return new T.MeshLambertMaterial({ map, alphaTest: 0.4, side: T.DoubleSide, emissive: 0x5a5230, emissiveMap: map });
}
const frond = (c, random) => {
  c.lineWidth = 5;
  for (let i = 0; i < 60; i++)
    for (const side of [-1, 1]) {
      const x = 4 + i * 4.1,
        long = 118 * Math.sin(Math.PI * Math.min(1, 0.16 + (i / 60) * 0.86)) * (0.85 + 0.15 * random());
      c.strokeStyle = `hsl(${78 + 16 * random()} 42% ${27 + 15 * random()}%)`;
      c.beginPath();
      c.moveTo(x, 128);
      c.lineTo(x + 26, 128 + side * long);
      c.stroke();
    }
  c.fillStyle = "#8a8450";
  c.fillRect(0, 124, 250, 8);
};
const branch = (c, random) => {
  for (let i = 0; i < 620; i++) {
    const a = 6.283 * random(),
      r = 116 * Math.sqrt(random());
    c.fillStyle = `hsl(${84 + 26 * random()} ${30 + 14 * random()}% ${15 + 22 * random()}%)`;
    c.save();
    c.translate(128 + r * Math.cos(a), 128 + r * Math.sin(a) * 0.9);
    c.rotate(6.283 * random());
    c.fillRect(-7, -3, 14, 6);
    c.restore();
  }
};

function cards(rows) {
  const pos = [], uv = [], normal = [], idx = [];
  for (const [a, b, c, d] of rows) {
    const k = pos.length / 3;
    for (const [p, u, v] of [[a, 0, 0], [b, 1, 0], [c, 1, 1], [d, 0, 1]]) {
      pos.push(...p);
      uv.push(u, v);
      // a card has the light of the whole crown and not of its own flat side.
      const long = Math.hypot(p[0], p[1] + 0.7, p[2]) || 1;
      normal.push(p[0] / long, (p[1] + 0.7) / long, p[2] / long);
    }
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
  geo.setIndex(idx);
  return geo;
}
// each frond rises, bends over and hangs. three pieces of one card.
function crown() {
  const rows = [];
  for (let i = 0; i < 16; i++) {
    const turn = i * 2.4, rise = 0.75 - 0.085 * i, cs = Math.cos(turn), sn = Math.sin(turn);
    const at = (out, side) => [cs * out - sn * side, rise * out - 0.75 * out * out - 0.25 * Math.abs(side), sn * out + cs * side];
    for (const [from, to] of [[0, 0.4], [0.4, 0.75], [0.75, 1.05]])
      for (const side of [-0.27, 0.27]) rows.push([at(from, 0), at(to, 0), at(to, side), at(from, side), from, to, side]);
  }
  const geo = cards(rows),
    uv = geo.attributes.uv;
  rows.forEach(([, , , , from, to, side], i) =>
    [[from, 0], [to, 0], [to, side], [from, side]].forEach(([u, v], k) => uv.setXY(4 * i + k, u / 1.05, 0.5 + v * 1.8)));
  return geo;
}
function bush() {
  const rows = [];
  for (let i = 0; i < 9; i++) {
    const turn = i * 2.4, y = -0.22 + 0.055 * i, tip = 0.5 - 0.1 * (i % 4), r = 0.34 + 0.05 * (i % 3);
    const m = [0.2 * Math.cos(turn * 1.7), y, 0.2 * Math.sin(turn * 1.7)];
    const u = [Math.cos(turn) * r, 0, Math.sin(turn) * r], v = [-Math.sin(turn) * tip * r, r, Math.cos(turn) * tip * r];
    rows.push([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => m.map((n, k) => n + a * u[k] + b * v[k])));
  }
  return cards(rows);
}

export function palms(ctx) {
  const { solid, random, add, track } = ctx,
    behind = outside(track),
    trunk = new T.CylinderGeometry(0.36, 0.5, 1, 6, 1, true);
  const kinds = { palm: [crown(), leaves(frond)], tree: [bush(), leaves(branch)] };
  const cells = new Map(),
    axis = new T.Object3D();
  for (const [tx, tz, , height] of trees) {
    const h = height / 10,
      at = new T.Vector3(tx / 10, 0, tz / 10);
    [at.x, at.z] = behind(at.x, at.z);
    at.y = floor(at.x, at.z);
    const kind = h > 7 ? "palm" : "tree";
    solid(at.clone().setY(at.y + h * (h > 7 ? 0.48 : 0.2)), h > 7 ? 0.55 : 0.3, h * (h > 7 ? 0.96 : 0.4), h > 7 ? 0.55 : 0.3, 0x7d644a, random() * 6, 0, 0, 480, trunk);
    axis.position.copy(at).setY(at.y + h * (h > 7 ? 0.95 : 0.62));
    axis.scale.setScalar(h > 7 ? 2.3 + random() : h * 0.95);
    axis.rotation.set(0.1 * random(), 6.283 * random(), 0.1 * random());
    axis.updateMatrix();
    const key = kind + Math.floor(at.x / 250) + ":" + Math.floor(at.z / 250);
    if (!cells.has(key)) cells.set(key, { kind, rows: [] });
    cells.get(key).rows.push(axis.matrix.clone());
  }
  for (const { kind, rows } of cells.values()) {
    const group = new T.InstancedMesh(...kinds[kind], rows.length);
    rows.forEach((matrix, i) => group.setMatrixAt(i, matrix));
    group.computeBoundingSphere();
    add(group, 620, group.boundingSphere);
  }
}
