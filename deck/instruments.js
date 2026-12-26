import * as T from "./three.js";
import { brush } from "./brush.js";
import { display } from "./cockpit-kit.js";

const white = "#f3f9ff",
  dim = "#adc1c9",
  accent = "#ff5731";

// one small display per car class. change the texture only in the seat,
// independently from the smoother movement of the chassis and steering.
export function instruments(parent, formula) {
  const canvas = document.createElement("canvas");
  const width = (canvas.width = formula ? 448 : 640);
  const height = (canvas.height = formula ? 224 : 204);
  const ctx = brush(canvas, { alpha: false });
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.minFilter = T.LinearFilter;
  map.generateMipmaps = false;
  if (formula) display(parent, [0, 11, 21.5], 148, 74, map);
  else display(parent, [-350, 902, -566], 284, 90.5, map, -0.18);

  function text(label, x, y, px, c = white, weight = 700) {
    ctx.fillStyle = c;
    ctx.font = weight + " " + px + "px Archivo, Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, x, y);
  }
  function rect(x, y, w, h, colour) {
    ctx.fillStyle = colour;
    ctx.fillRect(x, y, w, h);
  }
  function lights(ratio) {
    const gap = formula ? 28 : 40;
    for (let i = 0; i < 15; i++) {
      const on = ratio > 0.63 + i * 0.024;
      const colour = i < 5 ? "#57f7a0" : i < 10 ? "#ff4632" : "#60adff";
      const x = width / 2 + (i - 7) * gap;
      ctx.shadowBlur = on ? 11 : 0;
      ctx.shadowColor = colour;
      rect(x - gap * 0.379, 10, gap * 0.758, 12, on ? colour : "#29333d");
    }
    ctx.shadowBlur = 0;
  }
  function pedals(c, x, y, w) {
    rect(x, y, w, 10, "#341f28");
    rect(x, y, w * T.MathUtils.clamp(c.brake, 0, 1), 10, "#ff4429");
    rect(x, y + 17, w, 10, "#17332f");
    rect(x, y + 17, w * T.MathUtils.clamp(c.throttle, 0, 1), 10, "#59ecb1");
  }
  let last = -Infinity, read = -Infinity, lastGear, kmh, rpm;
  return (c, now, redline) => {
    const gear = c.gear === 0 ? "R" : c.gear, since = (then) => (now < then ? Infinity : now - then);
    if (gear === lastGear && since(last) < 48) return;
    last = now;
    lastGear = gear;
    // nobody can read a number that changes in every picture.
    if (since(read) > 95) {
      read = now;
      kmh = Math.round(Math.hypot(c.speed, c.lateral) * 3.6);
      rpm = Math.round(c.rpm / 10) * 10;
    }
    const ratio = c.rpm / redline;
    rect(0, 0, width, height, "#06101a");
    lights(ratio);
    if (formula) {
      rect(151, 35, 146, 177, ratio >= 0.967 ? "#ac230e" : "#193140");
      text(gear, 224, 127, 151);
      text("KM/H", 77, 65, 23, dim);
      text(kmh, 77, 125, 66);
      text("RPM", 373, 65, 23, dim);
      text(rpm, 373, 127, 43);
      rect(18, 179, 119, 10, "#283341");
      rect(18, 179, 119 * Math.min(1, ratio), 10, ratio >= 0.91 ? accent : "#6fcaff");
      pedals(c, 314, 170, 117);
    } else {
      rect(19, 39, 602, 8, "#273846");
      rect(19, 39, 602 * Math.min(1, ratio), 8, accent);
      for (let j = 0; j <= 8; j++) {
        const x = 19 + (602 * j) / 8.2;
        rect(x, 39, 3, 14, "#040a0f");
        text(j, x + 6, 67, 17, j > 6 ? accent : dim);
      }
      text(kmh, 181, 128, 85);
      text("KM/H", 181, 185, 19, dim);
      rect(269, 84, 102, 116, ratio >= 0.967 ? "#cf2d09" : "#203648");
      text(gear, 320, 148, 104);
      text(rpm, 456, 125, 51);
      text("RPM", 456, 177, 19, dim);
      pedals(c, 524, 131, 92);
    }
    map.needsUpdate = true;
  };
}
