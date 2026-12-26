import { needs } from "./needs.js";

// the modules, shapes and pictures of a circuit name each other over seven steps, and on a slow line each step is a trip to
// the server. so when somebody chooses a circuit the page asks for all of its files at once, and whoever needs one takes it
// from here.
const early = new Map(),
  hinted = new Set(),
  // the browser still has the files of a circuit that comes back.
  known = new Set();

async function get(url, options) {
  const answer = await fetch(url, { cache: known.has(url) ? "force-cache" : "default", ...options });
  if (answer.ok) known.add(url);
  return answer;
}

export function ahead(key) {
  const wanted = (needs[key] ?? []).map((name) => new URL(name, import.meta.url).href);
  // nobody has to wait for the files of the circuits that he only passed by.
  for (const [url, { stop }] of early) {
    if (wanted.includes(url)) continue;
    early.delete(url);
    stop.abort();
  }
  for (const url of wanted) {
    if (early.has(url) || hinted.has(url)) continue;
    if (url.endsWith(".js")) {
      hinted.add(url);
      document.head.append(Object.assign(document.createElement("link"), { rel: "modulepreload", href: url }));
      continue;
    }
    // the modules go first. a file that nobody reads would stop on its way, so all of it comes here.
    const stop = new AbortController(),
      answer = get(url, { priority: "low", signal: stop.signal }).then(async (answer) => new Response(await answer.blob(), answer));
    answer.catch(() => {});
    early.set(url, { answer, stop });
  }
}

// a file of the game. it is already on its way, or it is asked for now.
export function bring(where, options) {
  const url = String(where),
    file = early.get(url);
  if (!file) return get(url, options);
  early.delete(url);
  options?.signal?.addEventListener("abort", () => file.stop.abort());
  return file.answer;
}

// a picture, unpacked beside the game.
export const bitmap = async (url, options) => createImageBitmap(await (await bring(url)).blob(), options);

// for the check: what came early, and nobody took.
export const left = () => [...early.keys()];
