import * as T from "./three.js";
import { brush } from "./brush.js";

const cache = new Map();
const numbers = ["07", "21", "36", "12", "05", "09", "14", "17", "24", "28", "33", "39", "42", "46", "51", "58", "63", "72", "85", "96"];
const ivory = "#fffdf8";
const carbon = "#10141d";
let bands;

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

export function colours(index) {
  if (cache.has(index)) return cache.get(index);
  bands ??= [sidewall(true), sidewall(false)];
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
    text("E X A C T", 0, 435, 46);
    text("EXACT", 1, 304, 51);
    for (const slot of [2, 3, 6]) {
      c.fillStyle = slot === 6 ? ivory : carbon;
      c.fillRect(6, slot * 64 + 2, 500, 60);
      text(numbers[index], slot, 382, 46, slot === 6 ? carbon : ivory);
    }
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
  const set = { body, side: bands };
  cache.set(index, set);
  return set;
}
