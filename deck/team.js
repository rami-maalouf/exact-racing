import * as T from "./three.js";
import { brush } from "./brush.js";

const cache = new Map();
const tyres = new Map();
const numbers = ["07", "21", "36", "12", "05", "09", "14", "17", "24", "28", "33", "39", "42", "46", "51", "58", "63", "72", "85", "96"];
const ivory = "#fffdf8";
const carbon = "#10141d";

// the garage and all twenty cars share one local sheet. don't cache failed downloads.
let marks;
export async function prepareMarks(url = new URL("./formula-marks.webp", import.meta.url)) {
  if (marks) return;
  const image = new Image();
  image.src = url;
  await image.decode();
  marks = image;
}

function markings(size, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = brush(canvas);
  draw(ctx, size);
  const map = new T.CanvasTexture(canvas);
  map.flipY = false;
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return new T.MeshStandardMaterial({
    map,
    alphaTest: 0.37,
    roughness: 0.46,
    metalness: 0.08,
    side: T.DoubleSide,
  });
}

// bend the two straight wordmarks around the sidewall, keeping the radial strokes upright.
function tyreMark(c, side) {
  const width = side ? 288 : 116;
  const radius = 202;
  for (let i = 0; i < width; i++) {
    c.save();
    c.rotate((i + 0.5 - width / 2) / radius);
    c.drawImage(marks, 512 * (side + i / width), 11 * 128, 512 / width, 128, -0.85, -214, 1.7, 24);
    c.restore();
  }
}

function sidewall(mirror, formula) {
  return markings(512, (c) => {
    c.translate(256, 256);
    if (mirror) c.scale(-1, 1);
    c.strokeStyle = c.fillStyle = "#f9cf45";
    c.textAlign = "center";
    c.font = "italic 900 30px Arial";
    for (let side = 0; side < 2; side++) {
      if (formula) tyreMark(c, side);
      else {
        const word = side ? "S P R I N T" : "V E C T O R";
        for (let j = 0; j < word.length; j++) {
          c.save();
          c.rotate((j - (word.length - 1) / 2) * 0.093);
          c.fillText(word[j], 0, -197);
          c.restore();
        }
      }
      for (const w of [188, 215]) {
        c.lineWidth = w === 188 ? 2 : 5;
        c.beginPath();
        c.arc(0, 0, w, -0.804, 0.804);
        c.stroke();
      }
      c.fillRect(194, -7, 14, 14);
      c.rotate(Math.PI);
    }
  });
}

export function colours(index, team) {
  const key = team ? team.name + (index % 2) : index;
  if (cache.has(key)) return cache.get(key);
  const formula = Boolean(team);
  if (!tyres.has(formula)) tyres.set(formula, [sidewall(true, formula), sidewall(false, formula)]);
  const body = markings(512, (c, w) => {
    const text = (word, slot, width, height, fill = ivory) => {
      c.save();
      c.translate(w / 2, slot * 64 + 32);
      c.font = "italic 1000 60px Arial";
      c.textAlign = "center";
      c.scale(width / c.measureText(word).width, height / 44);
      c.fillStyle = fill;
      c.fillText(word, 0, 21);
      c.restore();
    };
    // the glb uses eight horizontal strips. only the two racing numbers change per seat.
    for (const slot of team ? [2, 3] : [2, 3, 6]) {
      c.fillStyle = slot === 6 ? ivory : carbon;
      c.fillRect(6, slot * 64 + 2, 500, 60);
      text(team ? String(team.numbers[index % 2]) : numbers[index], slot, 382, 46, slot === 6 ? carbon : ivory);
    }
    if (team) {
      c.imageSmoothingQuality = "high";
      const place = (slot, left, width, height = 64) =>
        c.drawImage(marks, left, team.row * 128, width, 128, 0, slot * 64 + (64 - height) / 2, w, height);
      place(0, 128, 512); // rear wing
      place(1, 640, 512); // sidepods
      place(4, 1664, 384); // front wing endplates
      place(5, 0, 128, 39); // narrow upper nose
      // the last row packs the smaller nose sponsors beside the tyre marks.
      c.drawImage(marks, 1024 + team.row * 88, 11 * 128, 88, 128, 0, 6 * 64, w, 64);
      place(7, 1152, 512); // engine cover
      return;
    }
    text("E X A C T", 0, 435, 46);
    text("EXACT", 1, 304, 51);
    text("VECTOR", 4, 456, 44);
    for (let i = 0; i < 3; i++) {
      const x = 74 + i * 111;
      c.fillStyle = i === 2 ? ivory : carbon;
      c.beginPath();
      c.moveTo(x, 376);
      c.lineTo(x + 79, 376);
      c.lineTo(x + 144, 326);
      c.lineTo(x + 65, 326);
      c.fill();
    }
    text("MOTORSPORT", 7, 422, 39);
  });
  if (formula) body.map.userData.livery = true;
  const set = { body, side: tyres.get(formula) };
  cache.set(key, set);
  return set;
}

// project the side profile in chassis coordinates so stripes continue over panel seams.
const paints = new Map();
function paintMap(team) {
  if (paints.has(team)) return paints.get(team);
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 256;
  const c = brush(canvas);
  c.fillStyle = team.base;
  c.fillRect(0, 0, 1024, 256);
  const profiles = {
    Ferrari: [0, 224, 300, 159, 470, 171, 545, 256],
    McLaren: [0, 70, 280, 132, 530, 90, 735, 0],
    Mercedes: [0, 155, 350, 89, 510, 94, 1024, 0],
    "Red Bull": [0, 42, 245, 169, 355, 197, 470, 256],
    Alpine: [0, 192, 300, 96, 510, 53, 1024, 125],
    Audi: [0, 256, 290, 161, 400, 55, 495, 0],
    Haas: [0, 218, 265, 197, 525, 42, 1024, 12],
    Cadillac: [0, 256, 310, 167, 550, 101, 1024, 64],
  };
  const top = ["Ferrari", "Red Bull"].includes(team.name);
  const line = profiles[team.name] ?? [0, 116, 314, 74, 483, 82, 1024, 12];
  c.beginPath();
  for (let i = 0; i < line.length; i += 2) c.lineTo(line[i], line[i + 1]);
  c.strokeStyle = team.stripe;
  c.lineWidth = team.name === "Audi" ? 84 : 12;
  c.stroke();
  c.lineTo(1024, top ? 256 : 0);
  c.lineTo(0, top ? 256 : 0);
  c.fillStyle = team.panel;
  c.fill();
  const map = new T.CanvasTexture(canvas);
  map.flipY = false;
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  paints.set(team, map);
  return map;
}

export function formulaKit(rig, index) {
  const paint = rig.body.getObjectByName("Paint").geometry;
  if (!paint.attributes.uv) {
    const p = paint.attributes.position;
    const uv = new T.BufferAttribute(new Float32Array(p.count * 2), 2);
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getZ(i) + 2.3) / 5, p.getY(i) / 1.15);
    paint.setAttribute("uv", uv);
  }
  const cockpit = rig.body.getObjectByName("Cockpit");
  const original = cockpit.geometry.attributes.color;
  cockpit.geometry = cockpit.geometry.clone();
  const { color, position } = cockpit.geometry.attributes;
  const ink = rig.body.getObjectByName("Ink").material;
  rig.paint.color.setHex(0xffffff);
  let current;
  return (team) => {
    if (current === team) return;
    current = team;
    rig.paint.map = paintMap(team);
    ink.map = colours(index, team).body.map;
    const tint = new T.Color(team.helmets[index % 2]);
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i), z = position.getZ(i);
      if (y < 0.71 || z < -0.28 || z > 0.1 || Math.abs(position.getX(i)) > 0.15) continue;
      const light = original.getX(i);
      if (light <= original.getY(i) || light < 0.15) continue;
      color.setXYZ(i, light * tint.r, light * tint.g, light * tint.b);
    }
    color.needsUpdate = true;
  };
}
