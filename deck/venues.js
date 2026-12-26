import { circuits } from "./track.js";

export function outline(track, miniature = false) {
  const plan = track.plan(),
    x = plan.map(([x]) => x),
    z = plan.map(([, z]) => z);
  const minX = Math.min(...x),
    minZ = Math.min(...z);
  const width = Math.max(...x) - minX,
    height = Math.max(...z) - minZ;
  const scale = Math.max(width, height) / 640,
    pad = scale * 48;
  const box = [minX - pad, minZ - pad, width + 2 * pad, height + 2 * pad].join(" ");
  const path = plan
    .filter((_, i) => i % 3 === 0)
    .map((p) => p.map(Math.round).join(","))
    .join(" ");
  const tick = (s, color, size) => {
    const p = track.at(s);
    const a = scale * size * Math.cos(p.h),
      b = scale * size * Math.sin(p.h);
    return `<path d="M${p.x - a} ${p.z - b}l${2 * a} ${2 * b}" stroke="${color}" stroke-width="${scale * 19}"/>`;
  };
  return `<svg class="route" viewBox="${box}" aria-hidden="true">
    <polygon points="${path}" stroke-linejoin="round" stroke-linecap="round" stroke-width="${scale * (miniature ? 41 : 16)}" fill="none" stroke="currentColor"/>
    ${miniature ? "" : tick(0, "#ff542a", 32)}
  </svg>`;
}

const labels = {
  aurelia: ["Costa Aurelia", "Costa <br>Aurelia"],
  spa: ["Spa", "Spa<br><span>Francorchamps</span>"],
  spielberg: ["Red Bull Ring", "Red Bull <br>Ring"],
  vegas: ["Las Vegas", "Las <br>Vegas"],
  monaco: ["Monaco", "Monaco"],
  silverstone: ["Silverstone", "Silverstone"],
  suzuka: ["Suzuka", "Suzuka"],
  interlagos: ["Interlagos", "Interlagos"],
  austin: ["Austin", "Austin"],
  montreal: ["Montreal", "Montreal"],
  monza: ["Monza", "Monza"],
  miami: ["Miami", "Miami"],
};
export const selector = circuits
  .map(
    (track) =>
      `<button type="button" data-action="venue-${track.key}" aria-label="${track.name}">${outline(track, true)}${labels[track.key][0]}</button>`,
  )
  .join("");

// a small window shows a part of the row. the chosen circuit goes to its middle.
function middle(list, behavior = "instant") {
  const chosen = list.querySelector('[aria-pressed="true"]');
  if (!chosen || list.scrollWidth <= list.clientWidth) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) behavior = "instant";
  list.scrollTo({ left: chosen.offsetLeft - (list.clientWidth - chosen.offsetWidth) / 2, behavior });
}

// up to twelve circuits stand in one line of the shelf, and in two lines where it is narrow.
export function shelf(list) {
  const half = Math.ceil(circuits.length / 2);
  list.style.setProperty("--columns", circuits.length > 12 ? half : circuits.length);
  list.style.setProperty("--half", half);
  new ResizeObserver(() => middle(list)).observe(list);
  document.fonts.ready.then(() => middle(list));
}

export function showCircuit(root, track, dots) {
  const $ = (s) => root.querySelector(s);
  const { key, length, country, name, corners } = track;
  root.dataset.venue = key;
  $("#asphalt").setAttribute("aria-label", name + " circuit");
  $("#garage h1").innerHTML = labels[key][1];
  $("#garage h1").setAttribute("aria-label", name);
  const distance = (length / 1000).toFixed(3) + " km";
  $("#garage .eyebrow").innerHTML =
    `<i></i>${corners.length ? country : "Circuit 01"} <span>/</span> ${distance}` +
    (corners.length ? ` <span>/</span> ${corners.length} turns` : "");
  $("#pause .eyebrow").textContent = name;
  for (const t of circuits) {
    const button = $('[data-action="venue-' + t.key + '"]');
    button.setAttribute("aria-pressed", String(track === t));
  }
  middle($(".venues"), "smooth");
  const map = outline(track);
  $("#minimap").innerHTML = map + '<small id="turn"></small>';
  const size = Math.max(...track.points.map((p) => p.x)) - Math.min(...track.points.map((p) => p.x));
  const depth = Math.max(...track.points.map((p) => p.z)) - Math.min(...track.points.map((p) => p.z));
  const scale = Math.max(size, depth) / 640;
  for (const dot of dots) {
    dot.setAttribute("r", 23 * scale);
    dot.setAttribute("stroke-width", 6 * scale);
  }
  $("#minimap svg").append(...dots.toReversed());
  const marker = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  marker.id = "ghost-dot";
  for (const key of ["x", "y"]) marker.setAttribute(key, -scale * 25);
  for (const key of ["width", "height"]) marker.setAttribute(key, scale * 50);
  marker.setAttribute("stroke-width", 8 * scale);
  marker.style.display = "none";
  dots[0].before(marker);
}

export function location(track, s) {
  if (!track.corners.length) return "";
  const lap = ((s % track.length) + track.length) % track.length;
  const i = track.corners.findIndex(([at]) => at >= lap - 38);
  if (i < 0 || track.corners[i][0] - lap > 235) return "";
  const label = track.corners[i][1];
  return label.startsWith("Turn ") ? label : `T${i + 1}  ${label}`;
}
