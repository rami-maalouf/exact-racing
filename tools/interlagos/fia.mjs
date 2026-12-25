// where the light panels, the marshal posts and the corners of the fia map lie on the lap.
//   bun tools/interlagos/fia.mjs <map.pdf> <outline.geojson>     needs pdftocairo and pdftotext
// the map is page 2 of the circuit map paper of 2026, the outline br-1940 of bacinger/f1-circuits.
// it prints metres after the control line, negative on the left. the outline only carries the
// labels to the lap. no line of the road comes from it, or from the drawing.
const [pdf, outline] = process.argv.slice(2);
const lap = 4309, sectors = [1236, 3179];
// the strokes across the road at the end of the first two sectors and at the control line, in points of the page.
const strokes = { s1: [438.1, 434.2], s2: [332.8, 268.7], line: [167.4, 530.3] };
// the grey that shades the asphalt.
const road = /^rgb\(85\.899353%/;
const page = (...call) => Bun.spawnSync([...call, "-f", "2", "-l", "2", pdf, "-"]).stdout.toString();

const [[lon0, lat0], ...rest] = (await Bun.file(outline).json()).features[0].geometry.coordinates;
const metres = [[lon0, lat0], ...rest, [lon0, lat0]].map(([lon, lat]) => [(lon - lon0) * 111320 * Math.cos((lat0 * Math.PI) / 180), (lat0 - lat) * 110750]);
const run = [0];
for (let i = 1; i < metres.length; i++) run.push(run[i - 1] + Math.hypot(metres[i][0] - metres[i - 1][0], metres[i][1] - metres[i - 1][1]));
let k = 1;
const way = Array.from({ length: lap }, (_, i) => {
  const s = (i / lap) * run.at(-1);
  while (run[k] < s) k++;
  const t = (s - run[k - 1]) / (run[k] - run[k - 1]);
  return [0, 1].map((a) => metres[k - 1][a] + (metres[k][a] - metres[k - 1][a]) * t);
});

const drawing = page("pdftocairo", "-svg").split("<path ").slice(1);
const marks = drawing.flatMap((tag) => {
  const start = tag.slice(0, 300), fill = start.match(/fill="([^"]*)/)?.[1], at = start.match(/ d="M ([\d.]+) ([\d.]+)/);
  if (!at || !road.test(fill)) return [];
  const [x, y] = [+at[1], +at[2]];
  return x < 465 && y > 190 && y < 715 ? [[x, y]] : [];
});

const nearest = (points, [x, y]) => {
  let best = 0, away = Infinity;
  points.forEach(([a, b], i) => { const d = (a - x) ** 2 + (b - y) ** 2; if (d < away) [best, away] = [i, d]; });
  return [best, Math.sqrt(away)];
};
const mean = (points) => [0, 1].map((a) => points.reduce((sum, p) => sum + p[a], 0) / points.length);
const span = (points) => Math.max(...points.map((p) => p[1])) - Math.min(...points.map((p) => p[1]));
const box = (points) => [0, 1].map((a) => (Math.min(...points.map((p) => p[a])) + Math.max(...points.map((p) => p[a]))) / 2);

// size, turn and place of the outline on the page: match each mark with the nearest point, fit, and again.
let size = span(marks) / span(way), turn = 0, [ax, ay] = box(marks), [bx, by] = box(way);
const onto = ([x, y]) => [ax + size * (Math.cos(turn) * (x - bx) - Math.sin(turn) * (y - by)), ay + size * (Math.sin(turn) * (x - bx) + Math.cos(turn) * (y - by))];
let drawn = way.map(onto), off = [];
for (let step = 0; step < 40; step++) {
  const near = marks.map((m) => nearest(drawn, m));
  off = near.map(([, d]) => d).sort((a, b) => a - b);
  const most = off[Math.floor(off.length * 0.95)], pairs = marks.flatMap((m, i) => (near[i][1] <= most ? [[m, way[near[i][0]]]] : []));
  const [mx, my] = ([ax, ay] = mean(pairs.map(([m]) => m))), [wx, wy] = ([bx, by] = mean(pairs.map(([, w]) => w)));
  let c = 0, s = 0, n = 0;
  for (const [[x, y], [u, v]] of pairs) {
    c += (u - wx) * (x - mx) + (v - wy) * (y - my); s += (u - wx) * (y - my) - (v - wy) * (x - mx); n += (u - wx) ** 2 + (v - wy) ** 2;
  }
  turn = Math.atan2(s, c); size = Math.hypot(c, s) / n; drawn = way.map(onto);
}

const wrap = (v) => ((v % lap) + lap) % lap, close = (v) => wrap(v + lap / 2) - lap / 2;
// the outline has no start line of its own, so the ends of the two sectors set it.
const [one, two] = [nearest(drawn, strokes.s1)[0], nearest(drawn, strokes.s2)[0]], ahead = wrap(two - one) < lap / 2 ? 1 : -1;
const first = one * ahead - sectors[0], zero = first + close(two * ahead - sectors[1] - first) / 2;
const after = (i) => Math.round(wrap(i * ahead - zero));
const place = (at, from = 0, to = lap) => {
  const [n] = nearest(drawn.map((p, i) => (after(i) >= from && after(i) < to ? p : [Infinity, 0])), at);
  const [a, b] = [drawn[wrap(n - 5 * ahead)], drawn[wrap(n + 5 * ahead)]];
  const right = (b[0] - a[0]) * (at[1] - drawn[n][1]) > (b[1] - a[1]) * (at[0] - drawn[n][0]);
  return right ? after(n) : -after(n);
};
console.log(`${marks.length} marks, half of them within ${(off[off.length >> 1] / size).toFixed(1)} m of the outline`);
console.log("control line at", after(nearest(drawn, strokes.line)[0]), "of", lap, "- sectors end at", after(one), after(two), "and the fia says", ...sectors);

const words = [...page("pdftotext", "-bbox").matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)</g)]
  .map(([, x, y, x2, y2, word]) => ({ word, at: [(+x + +x2) / 2, (+y + +y2) / 2] }));
// a panel is a number in a yellow box. the boxes stand between two roads in some places, but their numbers follow the lap.
const boxes = drawing.flatMap((tag) => {
  if (!/fill="rgb\(100%, 100%, 0%\)/.test(tag.slice(0, 300))) return [];
  const v = tag.match(/ d="([^"]*)"/)[1].match(/-?[\d.]+/g).map(Number);
  return [box(v.flatMap((x, i) => (i % 2 ? [] : [[x, v[i + 1]]])))];
});
const inside = ({ at }) => boxes.some(([x, y]) => Math.hypot(x - at[0], y - at[1]) < 3);
let from = 0;
const panels = Array.from({ length: 16 }, (_, i) => {
  const s = place(words.find((w) => w.word === String(i + 1) && inside(w)).at, from, from + 800);
  from = Math.abs(s);
  return s;
});
console.log("panels", panels.join(", "));
console.log("posts", words.filter(({ word, at }) => /^M\d+(\.\d+)?$/.test(word) && at[0] < 475).map(({ word, at }) => [word, place(at)]).sort((a, b) => Math.abs(a[1]) - Math.abs(b[1])).map((row) => row.join(" ")).join(", "));
