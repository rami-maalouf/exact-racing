import * as T from "./three.js";
import { brush } from "./brush.js";
import { profile, fittingsFor, haloColour } from "./livery.js";
import { wheelSet } from "./formula-wheels.js";

const cache = new Map();
let vectorTyres;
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

function sidewall(mirror) {
  return markings(512, (c) => {
    c.translate(256, 256);
    if (mirror) c.scale(-1, 1);
    c.strokeStyle = c.fillStyle = "#f9cf45";
    c.textAlign = "center";
    c.font = "italic 900 30px Arial";
    for (let side = 0; side < 2; side++) {
      const word = side ? "S P R I N T" : "V E C T O R";
      for (let j = 0; j < word.length; j++) {
        c.save();
        c.rotate((j - (word.length - 1) / 2) * 0.093);
        c.fillText(word[j], 0, -197);
        c.restore();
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
  const body = markings(512, (c, w) => {
    if (team) return fittingsFor(c, marks, team, index % 2);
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
    for (const slot of [2, 3, 6]) {
      c.fillStyle = slot === 6 ? ivory : carbon;
      c.fillRect(6, slot * 64 + 2, 500, 60);
      text(numbers[index], slot, 382, 46, slot === 6 ? carbon : ivory);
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
  if (team) body.map.userData.livery = true;
  const side = team ? wheelSet(team, marks, markings) : (vectorTyres ??= [sidewall(true), sidewall(false)]);
  const set = { body, side };
  cache.set(key, set);
  return set;
}

// project the side profile in chassis coordinates so stripes continue over panel seams.
const paints = new Map();
export function paintMap(team) {
  if (paints.has(team)) return paints.get(team);
  const canvas = document.createElement("canvas");
  // preserve the small diamonds and the fine lettering at garage distances.
  const scale = team.name === "Red Bull" ? 3 : ["Alpine", "Aston Martin"].includes(team.name) ? 2.5 : 1.5;
  canvas.width = 1024 * scale;
  canvas.height = 512 * scale;
  const c = brush(canvas);
  c.scale(scale, scale);
  c.translate(16, 20);
  profile(c, marks, team, false);
  c.translate(0, 256);
  profile(c, marks, team, true);
  const map = new T.CanvasTexture(canvas);
  map.userData.livery = true;
  map.flipY = false;
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  paints.set(team, map);
  return map;
}

export function formulaKit(rig, index) {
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
    const { body, side } = colours(index, team);
    ink.map = body.map;
    for (const wheel of rig.wheels) wheel.userData.setSide(side);
    const tint = new T.Color(team.helmets[index % 2]);
    const pillar = new T.Color(haloColour(team));
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i), z = position.getZ(i);
      if (z > 0.62 && y > 0.62) color.setXYZ(i, pillar.r, pillar.g, pillar.b);
      if (y < 0.62 || z < -0.07 || z > 0.31 || Math.abs(position.getX(i)) > 0.15) continue;
      const light = original.getX(i);
      if (light <= original.getY(i) || light < 0.15) continue;
      color.setXYZ(i, light * tint.r, light * tint.g, light * tint.b);
    }
    color.needsUpdate = true;
  };
}
