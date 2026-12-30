import { lime } from "./brand.js";

// stacked channels on one distance axis. each has its own scale, and the same
// two inks: your lap, and the lap it is compared with.
export const inks = {
  a: lime,
  b: "#69abff",
  gained: "#0ca30c",
  lost: "#d55181",
  surface: "#0e1732",
  text: "#edf2f7",
  muted: "#a3b0c2",
  grid: "#ffffff1c",
};
const left = 46;
const right = 14;
const head = 22;
const foot = 24;

function nice(span, count) {
  const raw = span / count;
  const unit = 10 ** Math.floor(Math.log10(raw));
  return unit * [1, 2, 5, 10].find((m) => m * unit >= raw);
}

// never print a negative zero.
export function signed(value, digits = 0, plus = true) {
  const text = Math.abs(value).toFixed(digits);
  return (Number(text) === 0 ? "" : value < 0 ? "−" : plus ? "+" : "") + text;
}

export function plots(base, overlay) {
  const c = base.getContext("2d");
  const o = overlay.getContext("2d");
  let scene, width = 0, height = 0, rows = [];

  function resize() {
    const box = overlay.parentElement.getBoundingClientRect();
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    [width, height] = [Math.max(1, box.width), Math.max(1, box.height)];
    for (const canvas of [base, overlay]) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      canvas.getContext("2d").setTransform(ratio, 0, 0, ratio, 0, 0);
    }
  }
  const x = (i) => left + ((i - scene.from) / (scene.to - scene.from)) * (width - left - right);
  const index = (px) =>
    scene.from + (Math.max(0, Math.min(1, (px - left) / (width - left - right))) * (scene.to - scene.from));

  function range(row) {
    if (row.range) return row.range;
    let lo = row.zero ? 0 : Infinity;
    let hi = row.zero ? 0 : -Infinity;
    for (const values of [row.a, row.b]) {
      if (!values) continue;
      for (let i = Math.floor(scene.from); i <= Math.min(values.length - 1, Math.ceil(scene.to)); i++) {
        lo = Math.min(lo, values[i]);
        hi = Math.max(hi, values[i]);
      }
    }
    if (row.least) [lo, hi] = [Math.min(lo, row.least[0]), Math.max(hi, row.least[1])];
    if (row.even) [lo, hi] = [-Math.max(-lo, hi), Math.max(-lo, hi)];
    const pad = Math.max((hi - lo) * 0.06, 0.01);
    return [lo - pad, hi + pad];
  }

  function line(row, values, ink, thickness = 2) {
    c.beginPath();
    const first = Math.max(0, Math.floor(scene.from));
    const last = Math.min(values.length - 1, Math.ceil(scene.to));
    for (let i = first; i <= last; i++) {
      const px = x(i), py = row.y(values[i]);
      if (i === first) c.moveTo(px, py);
      else {
        if (row.step) c.lineTo(px, row.y(values[i - 1]));
        c.lineTo(px, py);
      }
    }
    c.strokeStyle = ink;
    c.lineWidth = thickness;
    c.lineJoin = c.lineCap = "round";
    c.stroke();
  }

  function wash(row, ink, sign) {
    const zero = row.y(0);
    c.save();
    c.beginPath();
    // time lost rises above the zero line, time gained falls below it.
    if (sign > 0) c.rect(left, row.top, width - left - right, zero - row.top);
    else c.rect(left, zero, width - left - right, row.bottom - zero);
    c.clip();
    c.beginPath();
    c.moveTo(x(scene.from), zero);
    const last = Math.min(row.a.length - 1, Math.ceil(scene.to));
    for (let i = Math.max(0, Math.floor(scene.from)); i <= last; i++) c.lineTo(x(i), row.y(row.a[i]));
    c.lineTo(x(last), zero);
    c.fillStyle = ink + "55";
    c.fill();
    c.restore();
  }

  function draw(next) {
    scene = next;
    c.clearRect(0, 0, width, height);
    c.textBaseline = "middle";
    const share = scene.rows.reduce((total, row) => total + (row.size ?? 1), 0);
    const room = height - head - foot;
    let top = head;
    rows = scene.rows.map((row) => {
      const tall = (room * (row.size ?? 1)) / share;
      const [lo, hi] = range(row);
      const from = top + 23, to = top + tall - 7;
      const placed = { ...row, lo, hi, start: top, top: from, bottom: to, y: (v) => to - ((v - lo) / (hi - lo)) * (to - from) };
      top += tall;
      return placed;
    });

    // corners first, so every line and label sits over them.
    c.font = "600 11px Archivo, sans-serif";
    c.textAlign = "center";
    let free = 0;
    for (const { apex, id } of scene.corners) {
      if (apex < scene.from || apex > scene.to) continue;
      const px = x(apex);
      c.fillStyle = "#ffffff14";
      c.fillRect(px, head - 4, 1, height - head - foot + 4);
      if (px < free || px > width - 10) continue;
      c.fillStyle = inks.muted;
      c.fillText(id, px, head / 2);
      free = px + c.measureText(id).width + 9;
    }

    for (const row of rows) {
      c.fillStyle = inks.grid;
      c.fillRect(0, Math.round(row.start), width, 1);
      c.textAlign = "right";
      c.font = "500 11px Archivo, sans-serif";
      const ticks = row.ticks ?? (() => {
        // a short row still needs two numbers to have a scale.
        for (let count = Math.max(2, (row.bottom - row.top) / 34); ; count++) {
          const gap = nice(row.hi - row.lo, count);
          const list = [];
          for (let v = Math.ceil(row.lo / gap) * gap; v <= row.hi + 1e-9; v += gap) list.push(Math.abs(v) < 1e-9 ? 0 : v);
          if (list.length > 1) return list;
        }
      })();
      let above = Infinity;
      for (const v of ticks) {
        const py = Math.round(row.y(v));
        if (above - py < 11) continue;
        above = py;
        c.fillStyle = inks.grid;
        c.fillRect(left, py, width - left - right, 1);
        c.fillStyle = inks.muted;
        const digits = ticks.some((t) => Math.abs(t - Math.round(t)) > 1e-6) ? (ticks.some((t) => Math.abs(t * 10 - Math.round(t * 10)) > 1e-6) ? 2 : 1) : 0;
        c.fillText(v.toFixed(digits).replace("-", "−"), left - 8, py);
      }
      if (row.band) {
        const [low, high] = row.band.map((v) => Math.max(row.top, Math.min(row.bottom, row.y(v))));
        c.fillStyle = inks.gained + "26";
        c.fillRect(left, high, width - left - right, low - high);
      }
      if (row.limit !== undefined && row.limit > row.lo && row.limit < row.hi) {
        c.strokeStyle = inks.muted;
        c.lineWidth = 1.5;
        c.setLineDash([6, 4]);
        c.beginPath();
        c.moveTo(left, row.y(row.limit));
        c.lineTo(width - right, row.y(row.limit));
        c.stroke();
        c.setLineDash([]);
      }
      c.save();
      c.beginPath();
      c.rect(left, row.top - 3, width - left - right, row.bottom - row.top + 6);
      c.clip();
      if (row.gap) {
        wash(row, inks.lost, 1);
        wash(row, inks.gained, -1);
        line(row, row.a, inks.text);
      } else {
        if (row.b) line(row, row.b, inks.b);
        line(row, row.a, inks.a);
      }
      c.restore();
      c.textAlign = "left";
      c.font = "650 12px Archivo, sans-serif";
      c.fillStyle = inks.text;
      c.fillText(row.label, left, row.start + 12);
      const wide = c.measureText(row.label).width;
      c.fillStyle = inks.muted;
      c.font = "500 11px Archivo, sans-serif";
      const detail = row.unit + (row.note && width > 620 ? "   " + row.note : "");
      c.fillText(detail, left + wide + 7, row.start + 12.5);
      row.titled = wide + 7 + c.measureText(detail).width;
    }

    const metres = (scene.to - scene.from) * scene.step;
    const gap = nice(metres, Math.max(2, (width - left - right) / 110));
    c.textAlign = "center";
    c.font = "500 11px Archivo, sans-serif";
    c.fillStyle = inks.muted;
    for (let s = Math.ceil((scene.from * scene.step) / gap) * gap; s <= scene.to * scene.step + 0.01; s += gap) {
      const px = x(s / scene.step);
      const text = gap >= 500 ? (s / 1000).toFixed(gap % 1000 ? 1 : 0) + " km" : Math.round(s) + " m";
      const half = c.measureText(text).width / 2;
      c.fillText(text, Math.max(left + half - 4, Math.min(width - half - 2, px)), height - foot / 2);
    }
  }

  function cursor(at) {
    o.clearRect(0, 0, width, height);
    if (!scene || at < scene.from || at > scene.to) return;
    const px = x(at);
    o.fillStyle = "#ffffffb0";
    o.fillRect(px - 0.5, head - 4, 1, height - head - foot + 4);
    o.textBaseline = "middle";
    o.textAlign = "right";
    for (const row of rows) {
      // the line stops behind a title, so its unit stays readable.
      o.clearRect(left - 3, row.start + 3, row.titled + 6, 18);
      let end = width - right;
      for (const [values, ink] of row.gap ? [[row.a, inks.text]] : [[row.b, inks.b], [row.a, inks.a]]) {
        if (!values) continue;
        const i = Math.min(values.length - 1, Math.round(at));
        const value = values[i];
        const py = Math.max(row.top, Math.min(row.bottom, row.y(value)));
        o.beginPath();
        o.arc(px, py, 5, 0, 7);
        o.fillStyle = inks.surface;
        o.fill();
        o.beginPath();
        o.arc(px, py, 3.5, 0, 7);
        o.fillStyle = ink;
        o.fill();
        const text = row.text ? row.text(value) : signed(value, row.digits ?? 0, !!row.gap);
        o.font = "650 12px Archivo, sans-serif";
        const wide = o.measureText(text).width;
        // cover the title behind the number on a narrow screen.
        o.fillStyle = inks.surface;
        o.fillRect(end - wide - 22, row.start + 3, wide + 24, 18);
        o.fillStyle = inks.text;
        o.fillText(text, end, row.start + 12);
        o.fillStyle = ink;
        o.fillRect(end - wide - 17, row.start + 11, 11, 2.5);
        end -= wide + 28;
      }
    }
  }

  return { draw, cursor, resize, index, get plotted() { return width - left - right; } };
}

// grip used in every direction. a driver who blends braking into turning
// fills the shape between the axes instead of drawing a cross.
export function gripCircle(canvas, a, b, from, to, at) {
  const box = canvas.getBoundingClientRect();
  const ratio = Math.min(3, window.devicePixelRatio || 1);
  const size = box.width;
  canvas.width = canvas.height = Math.round(size * ratio);
  const c = canvas.getContext("2d");
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  const laps = b ? [[b, inks.b], [a, inks.a]] : [[a, inks.a]];
  let peak = 1;
  for (const [lap] of laps)
    for (let i = from; i <= to; i++) peak = Math.max(peak, Math.hypot(lap.columns.lat[i], lap.columns.long[i]));
  const rings = Math.max(1, Math.ceil(peak - 0.2));
  const middle = size / 2;
  const scale = (middle - 16) / rings;
  c.font = "500 11px Archivo, sans-serif";
  c.textBaseline = "middle";
  for (let ring = 1; ring <= rings; ring++) {
    if (rings > 3 && ring % 2 !== rings % 2) continue;
    c.beginPath();
    c.arc(middle, middle, ring * scale, 0, 7);
    c.strokeStyle = inks.grid;
    c.stroke();
    c.fillStyle = inks.muted;
    c.fillText(ring + " g", middle + 4, middle - ring * scale + 8);
  }
  c.fillStyle = inks.grid;
  c.fillRect(middle, 8, 1, size - 16);
  c.fillRect(8, middle, size - 16, 1);
  // turning right loads the car to the left, as the driver feels it.
  const dot = (lap, i, radius) => {
    c.beginPath();
    c.arc(middle - lap.columns.lat[i] * scale, middle - lap.columns.long[i] * scale, radius, 0, 7);
    c.fill();
  };
  for (const [lap, ink] of laps) {
    c.fillStyle = ink + "70";
    for (let i = from; i <= to; i += 2) dot(lap, i, 1.7);
  }
  for (const [lap, ink] of laps) {
    c.fillStyle = inks.surface;
    dot(lap, at, 7);
    c.fillStyle = ink;
    dot(lap, at, 5);
  }
  c.fillStyle = inks.muted;
  c.textAlign = "center";
  c.fillText("Accelerating", middle, 8);
  c.fillText("Braking", middle, size - 8);
}
