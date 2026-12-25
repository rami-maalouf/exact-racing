import * as T from "../../three.js";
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
  geo.computeVertexNormals();
  mesh(geo, new T.MeshBasicMaterial({ map }));

  // behind the survey the city goes on to the mountains: a ring of lights, and the dark ridges over it.
  const far = document.createElement("canvas");
  far.width = 2048;
  far.height = 128;
  const c = far.getContext("2d");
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
  const card = new T.CylinderGeometry(6500, 6500, 900, 48, 1, true);
  card.translate(-400, 610 + 440, -900);
  mesh(card, new T.MeshBasicMaterial({ map: ring, side: T.BackSide, transparent: true, depthWrite: false, fog: false }));
}

// palms with a crown of hanging fronds. every other tree is a dark ball of leaves.
function crown() {
  const pos = [],
    idx = [];
  for (let i = 0; i < 13; i++) {
    const turn = i * 2.4,
      rise = 0.55 - 0.085 * i;
    const cs = Math.cos(turn),
      sn = Math.sin(turn);
    const first = pos.length / 3;
    for (const [out, wide] of [[0, 0.02], [0.34, 0.12], [0.72, 0.1], [1, 0.01]]) {
      const y = rise * out - 0.62 * out * out;
      for (const s of [-1, 1]) pos.push(cs * out - sn * s * wide, y - 0.04 * Math.abs(s), sn * out + cs * s * wide);
    }
    for (let k = 0; k < 3; k++) {
      const a = first + 2 * k;
      idx.push(a, a + 1, a + 3, a, a + 3, a + 2, a, a + 3, a + 1, a, a + 2, a + 3);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export function palms(ctx) {
  const { solid, random, stone } = ctx,
    fronds = crown(),
    trunk = new T.CylinderGeometry(0.36, 0.5, 1, 6, 1, true);
  for (const [tx, tz, foot, height] of trees) {
    const h = height / 10,
      at = new T.Vector3(tx / 10, 0, tz / 10);
    at.y = floor(at.x, at.z);
    if (h > 7) {
      solid(at.clone().setY(at.y + h / 2 - 0.3), 0.55, h, 0.55, 0x6b5238, random() * 6, 0, 0, 480, trunk);
      const wide = 2.1 + random();
      solid(at.clone().setY(at.y + h - 0.6), wide, wide, wide, random() < 0.5 ? 0x47602a : 0x55702f, random() * 6, 0, 0, 480, fronds);
    } else
      for (let i = 0; i < 4; i++) {
        const wide = h * (0.32 + 0.2 * random()),
          to = at.clone().add(new T.Vector3((random() - 0.5) * h * 0.55, h * (0.45 + 0.35 * random()), (random() - 0.5) * h * 0.55));
        solid(to, wide, wide * 0.8, wide, [0x35491f, 0x425a26, 0x2c3d1b][i % 3], random() * 6, random(), 0, 300, stone);
      }
  }
}
