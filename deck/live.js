import { tread, tyreWindow, wheels } from "./chassis.js";

const G = 9.81;
const pick = (ink, share) => {
  const [a, b] = ink.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  return "rgb(" + a.map((v, i) => Math.round(v + (b[i] - v) * share)).join(" ") + ")";
};
const clamp = (v) => Math.max(0, Math.min(1, v));

// blue while the rubber is cold, green in its window, red once it overheats.
function heat(value, [low, high]) {
  if (value < low) return pick(["#3987e5", "#18a558"], clamp((value - low + 34) / 34));
  return pick(["#18a558", "#e04848"], clamp((value - high) / 26));
}

// tyres, brakes and cornering force while driving. the numbers are the same
// ones the lap screen reads after the race.
export function livePanel(canvas) {
  const c = canvas.getContext("2d");
  const trail = [];
  let last = -Infinity;
  const text = (value, x, y, px, ink = "#edf2f7", align = "center") => {
    c.font = `650 ${px}px Archivo, sans-serif`;
    c.textAlign = align;
    c.fillStyle = ink;
    c.fillText(value, x, y);
  };
  return (car, model, now) => {
    if (car.surfaceFL === undefined || (now >= last && now - last < 48)) return;
    last = now;
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width) return;
    if (canvas.width !== Math.round(width * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    // drawn on a 236 by 132 board, whatever size the panel has.
    c.setTransform((ratio * width) / 236, 0, 0, (ratio * height) / 132, 0, 0);
    c.clearRect(0, 0, 236, 132);
    c.textBaseline = "middle";
    const window_ = tyreWindow(model);
    wheels.forEach((wheel, i) => {
      const x = i % 2 ? 84 : 26, y = i < 2 ? 8 : 74;
      const temperature = tread(car, wheel);
      const slip = Math.hypot(car["angle" + wheel], car["slide" + wheel]);
      c.fillStyle = heat(temperature, window_);
      c.beginPath();
      c.roundRect(x, y, 30, 50, 6);
      c.fill();
      text(Math.round(temperature), x + 15, y + 26, 14, "#fff");
      // the bar beside the tyre is slip. full is the peak, red is past it.
      const side = i % 2 ? x + 35 : x - 9;
      c.fillStyle = "#ffffff26";
      c.fillRect(side, y, 4, 50);
      const tall = 50 * clamp(slip);
      c.fillStyle = slip > 1.15 ? "#ff6d4d" : "#edf2f7";
      c.fillRect(side, y + 50 - tall, 4, tall);
      // brake discs glow from about 400 degrees.
      const hot = clamp((car["disc" + wheel] - 60) / 640);
      c.fillStyle = pick(["#39424f", "#ff7a2e"], hot);
      c.fillRect(i % 2 ? x - 7 : x + 33, y + 14, 4, 22);
    });
    const x = 183, y = 62, reach = 46, limit = model === "formula" ? 5 : 2;
    c.strokeStyle = "#ffffff3d";
    c.lineWidth = 1;
    for (const ring of [0.5, 1]) {
      c.beginPath();
      c.arc(x, y, reach * ring, 0, 7);
      c.stroke();
    }
    c.fillStyle = "#ffffff30";
    c.fillRect(x - reach, y - 0.5, 2 * reach, 1);
    c.fillRect(x - 0.5, y - reach, 1, 2 * reach);
    const load = Math.hypot(car.ax, car.ay) / G;
    const scale = (reach / limit) * Math.min(1, limit / Math.max(load, 0.01));
    trail.push([x - (car.ay / G) * scale, y - (car.ax / G) * scale]);
    if (trail.length > 14) trail.shift();
    trail.forEach(([px, py], i) => {
      c.beginPath();
      c.arc(px, py, i === trail.length - 1 ? 4.5 : 2, 0, 7);
      c.fillStyle = i === trail.length - 1 ? "#ff6d4d" : `rgb(255 109 77 / ${(i / trail.length) * 0.5})`;
      c.fill();
    });
    text(load.toFixed(1) + " g", x, 121, 13);
  };
}
