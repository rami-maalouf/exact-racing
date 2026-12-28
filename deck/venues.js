import { circuits } from "./track.js";

export function outline({ outline, box: [west, north, wide, deep], gate: [x, z, h] }, miniature = false) {
  const scale = Math.max(wide, deep) / 640,
    pad = scale * 48;
  const box = [west - pad, north - pad, wide + 2 * pad, deep + 2 * pad].join(" ");
  const a = scale * 32 * Math.cos(h),
    b = scale * 32 * Math.sin(h);
  const start = `<path d="M${x - a} ${z - b}l${2 * a} ${2 * b}" stroke="var(--accent)" stroke-width="${scale * 19}"/>`;
  const line = (width, more = "") =>
    `<path d="${outline}" stroke-linejoin="round" stroke-linecap="round" stroke-width="${scale * width}" fill="none" stroke="currentColor"${more}/>`;
  // the shadow of the map in a race. a filter of the page would be worked out again in each picture, and the first one stops
  // a new browser for a tenth of a second.
  const shade = (width) => line(width, ` color="#111" opacity=".2" transform="translate(0 ${scale * 6})"`);
  return `<svg class="route" viewBox="${box}" aria-hidden="true">
    ${miniature ? line(41) : shade(40) + shade(28) + line(16)}
    ${miniature ? "" : start}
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
      `<button type="button" data-action="venue-${track.key}" aria-label="${track.name}">${outline(track, true)}<span>${labels[track.key][0]}<small></small></span></button>`,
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
  const { key, length, country, name, corners, box } = track;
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
  const scale = Math.max(box[2], box[3]) / 640;
  // the driver has to find their own car in the crowd.
  dots.forEach((dot, i) => {
    dot.setAttribute("r", (i ? 20 : 29) * scale);
    dot.setAttribute("stroke-width", (i ? 4 : 8) * scale);
  });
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
