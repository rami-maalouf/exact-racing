// a browser finds an import only after the file before it has arrived, and the chain is six files long. so app.json names
// every file of the first page and of the renderer, and the browser asks for all of them at once.
import { join, relative } from "node:path";

const root = join(import.meta.dir, ".."),
  deck = join(root, "deck");
const read = (path) => Bun.file(path).text();
const parser = new Bun.Transpiler({ loader: "js" });
const files = new Set();
async function follow(path) {
  if (files.has(path)) return;
  files.add(path);
  for (const { path: next, kind } of parser.scanImports(await read(path)))
    if (kind === "import-statement") await follow(join(path, "..", next));
}
await follow(join(deck, "racing.js"));
await follow(join(deck, "drive.js"));

// the engine asks for its own files in four steps, and only after the longest one is there. on a slow line a race would
// wait two seconds for them. the guard, tools/smooth.mjs, fails when a new engine has other names. only a build for
// development has frames.js, so it is not in this list.
const engine = ["gpu-glue", "gpu", "timer-glue", "documents-glue", "input-glue"];

const place = (path) => "./" + relative(root, path);
const styles = ["history", "garage", "online", "controls", "telemetry", "leaderboard", "stills", "racing"];
// the page of a phone reaches under its camera. the engine says so too, but only once it runs, and safari then finds a finger
// 62 points beside the place that it touches. so the page says it before anything is laid out.
const cover =
  'document.querySelector("meta[name=viewport]").content = "width=device-width, initial-scale=1, viewport-fit=cover"';
const head = [
  { script: { text: cover } },
  ...styles.map((name) => ({ link: { rel: "stylesheet", href: `./deck/${name}.css` } })),
  ...["archivo", "anton"].map((name) => ({
    link: { rel: "preload", as: "font", type: "font/woff2", href: `./deck/${name}.woff2`, crossorigin: "anonymous" },
  })),
  ...[...files].slice(1).map((path) => ({ link: { rel: "modulepreload", href: place(path) } })),
  ...engine.map((name) => ({ link: { rel: "modulepreload", href: `./${name}.js` } })),
  { link: { rel: "preload", as: "fetch", href: "./gpu_bg.wasm", crossorigin: "anonymous" } },
  { script: { type: "module", src: "./deck/racing.js" } },
];
const app = join(root, "app.json"),
  text = await read(app),
  start = text.indexOf('"head": [') + 9,
  end = text.indexOf("\n      ]", start);
const next = text.slice(0, start) + head.map((tag) => "\n        " + JSON.stringify(tag)).join(",") + text.slice(end);
if (next !== text) await Bun.write(app, next);
