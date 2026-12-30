import { corners, station } from "./analysis.js";
import { inks, signed } from "./plots.js";
import { position } from "./track.js";

// the pieces of a lap that more than one screen draws: the road coloured by
// time won and lost, and the corner notes.
const plain = "#c3ccd8";

// the coloured stretches come from the slope of the gap, not its size, so a
// mistake is marked where it happens and not for the rest of the lap.
function changes(a, gaps) {
  const reach = Math.max(4, Math.round(24 / a.step));
  const kinds = Array.from({ length: a.n + 1 }, (_, i) => {
    const x = Math.max(0, i - reach), y = Math.min(a.n, i + reach);
    const slope = (gaps[y] - gaps[x]) / ((y - x) * a.step);
    return slope > 0.00022 ? "lost" : slope < -0.00022 ? "gained" : "even";
  });
  const runs = [];
  for (let i = 0; i <= a.n; i++) {
    if (runs.at(-1)?.kind !== kinds[i]) runs.push({ kind: kinds[i], from: Math.max(0, i - 1), to: i });
    else runs.at(-1).to = i;
  }
  return runs;
}

const stroke = (d, ink, wide) =>
  `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${wide}" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;

// the road between two distances in metres, as an svg path.
export function roadPath(track, from, to, { skip = 6, side = () => 0, close = false } = {}) {
  const list = [];
  const add = (s) => {
    const { x, z } = position(track, s, side(s));
    list.push(x.toFixed(2) + " " + z.toFixed(2));
  };
  for (let s = from; s < to; s += skip) add(s);
  add(to);
  return "M" + list.join("L") + (close ? "Z" : "");
}
// the margin is in pixels, so a corner name beside the road always fits.
export function frameRoad(svg, track, from = 0, to = track.length, margin = 27) {
  let box = [Infinity, Infinity, -Infinity, -Infinity];
  for (let s = from; s <= to; s += 2) {
    const { x, z } = track.at(s);
    box = [Math.min(box[0], x), Math.min(box[1], z), Math.max(box[2], x), Math.max(box[3], z)];
  }
  const wide = box[2] - box[0], tall = box[3] - box[1];
  // metres per pixel, so labels and dots keep one size on every circuit. a
  // short straight still shows both edges of the road.
  const scale = Math.max(
    wide / Math.max(40, (svg.clientWidth || 300) - 2 * margin),
    tall / Math.max(40, (svg.clientHeight || 300) - 2 * margin),
    0.12,
  );
  const pad = margin * scale;
  svg.setAttribute("viewBox", [box[0] - pad, box[1] - pad, wide + 2 * pad, tall + 2 * pad].join(" "));
  return scale;
}
// corner names beside the road. each stands outside its corner, or inside when
// another part of the circuit is in the way. a small map drops the names that
// would cover the road or each other.
export function cornerLabels(track, scale, from = 0, to = track.length) {
  const placed = [];
  const room = (at) =>
    track.points.reduce((least, p) => Math.min(least, Math.hypot((p.x - at.x) / 1.5, p.z - at.z)), Infinity) / scale;
  return corners(track)
    .filter(({ s }) => s >= from && s <= to)
    .map(({ s, id }) => {
      const p = track.at(s);
      const [outside, inside] = [-1, 1].map((side) => position(track, s, side * Math.sign(p.bend || 1) * (p.half + 15 * scale)));
      const { x, z } = room(outside) < 8 && room(inside) > room(outside) ? inside : outside;
      if (room({ x, z }) < 5) return "";
      if (placed.some((q) => Math.abs(q.x - x) < 25 * scale && Math.abs(q.z - z) < 13 * scale)) return "";
      placed.push({ x, z });
      return `<text x="${x}" y="${z}" font-size="${11 * scale}" fill="${inks.muted}" text-anchor="middle" dominant-baseline="middle">${id}</text>`;
    })
    .join("");
}
export function startLine(track) {
  const reach = track.at(0).half * 2.4;
  const p = position(track, 0, -reach), q = position(track, 0, reach);
  return stroke(`M${p.x} ${p.z}L${q.x} ${q.z}`, inks.text, 2);
}
export const road = (track, from, to, ink, wide, options) => stroke(roadPath(track, from, to, options), ink, wide);

export function lineMap(svg, keys) {
  let scene, markers;

  function draw(next) {
    scene = next;
    const { track, a, b, gaps, from = 0, to = a.n } = scene;
    const zoomed = to - from < a.n;
    const [first, last] = [Math.max(0, Math.floor(from)) * a.step, Math.min(a.n, Math.ceil(to)) * a.step];
    const scale = frameRoad(svg, track, first, last);
    const parts = [];
    if (zoomed) {
      const edge = (sign) => ({ skip: a.step, side: (s) => sign * track.at(s).half });
      const own = (lap) => ({ skip: a.step, side: (s) => lap.columns.offset[Math.min(a.n, Math.round(s / a.step))] });
      parts.push(road(track, first, last, "#ffffff70", 1.5, edge(-1)), road(track, first, last, "#ffffff70", 1.5, edge(1)));
      if (b) parts.push(road(track, first, last, inks.b, 2.5, own(b)));
      parts.push(road(track, first, last, inks.a, 2.5, own(a)));
    } else if (b) {
      for (const { kind, from, to } of changes(a, gaps))
        parts.push(road(track, from * a.step, to * a.step, { lost: inks.lost, gained: inks.gained, even: plain }[kind], 5));
    } else parts.push(road(track, 0, track.length, plain, 5, { close: true }));
    parts.push(cornerLabels(track, scale, first, last));
    if (!zoomed) parts.push(startLine(track));
    const dot = (ink, id) => `<circle data-dot="${id}" r="${6 * scale}" fill="${ink}" stroke="${inks.surface}" stroke-width="${2 * scale}"/>`;
    svg.innerHTML = parts.join("") + (b ? dot(inks.b, "b") : "") + dot(inks.a, "a");
    markers = { a: svg.querySelector('[data-dot="a"]'), b: svg.querySelector('[data-dot="b"]') };
    const key = (ink, name) => `<span><i style="background:${ink}"></i>${name}</span>`;
    keys.innerHTML = !b ? "" : zoomed
      ? key(inks.a, "Your line") + key(inks.b, "Other line")
      : key(inks.gained, "You gain") + key(inks.lost, "You lose") + key(plain, "Even");
  }

  // both cars at the same moment. on a zoomed map this shows the real gap.
  function place(i) {
    const { track, a, b } = scene;
    for (const [lap, node, k] of [[a, markers.a, i], [b, markers.b, b && station(b, a.columns.time[i])]]) {
      if (!lap || !node) continue;
      const { x, z } = position(track, k * a.step, lap.columns.offset[k]);
      node.setAttribute("cx", x);
      node.setAttribute("cy", z);
    }
  }

  // the sample on the road nearest to a pointer.
  function nearest(event, fallback) {
    const { track, a, from = 0, to = a.n } = scene;
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse());
    let best = Infinity, found = fallback;
    for (let i = Math.floor(from); i <= to; i++) {
      const { x, z } = track.at(i * a.step);
      const distance = Math.hypot(x - p.x, z - p.y);
      if (distance < best) [best, found] = [distance, i];
    }
    return found;
  }
  return { draw, place, nearest };
}

export const cornerName = ({ id, name }) => (name === "Turn " + id.slice(1) ? name : `${id} ${name}`);

export function tipButton({ corner, lost, text }, turn) {
  const node = document.createElement("button");
  node.dataset.turn = turn;
  const top = document.createElement("b");
  top.textContent = cornerName(corner);
  const cost = document.createElement("strong");
  cost.textContent = signed(lost, 2) + " s";
  const why = document.createElement("span");
  why.textContent = text;
  node.append(top, cost, why);
  return node;
}
