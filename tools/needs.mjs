// writes deck/needs.js: what the page has to ask for when somebody chooses a circuit. a real browser chooses each circuit
// with an empty list, and then again with the new one: nothing may be asked for twice, and nothing may come that nobody
// takes. run it after a circuit has got a new file or has lost one. with --check it only compares.
// usage: bun tools/needs.mjs [url of the running game] [circuit,circuit] [--check]
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { needs as before } from "../deck/needs.js";
import { circuits } from "../deck/track.js";

const check = process.argv.includes("--check"),
  [base = "http://127.0.0.1:8794/", list] = process.argv.slice(2).filter((word) => word !== "--check");
const keys = circuits.map(({ key }) => key);
const text = (needs) =>
  "// made by tools/needs.mjs in a browser: the files that a circuit needs besides those of every other one.\n" +
  `export const needs = ${JSON.stringify(needs, null, 2)};\n`;
const browser = await chromium.launch({ channel: "chromium", headless: true });

// every file of deck/ that the page asks for after the choice, and what came early for nobody.
async function choose(key, needs) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  let asked = [];
  const settled = () => page.evaluate(async () => (await import("/deck/racing.js")).settled());
  await page.route("**/deck/needs.js", (route) => route.fulfill({ contentType: "text/javascript", body: text(needs) }));
  page.on("request", (request) => {
    const [, name] = new URL(request.url()).pathname.split("/deck/");
    if (name) asked.push(name);
  });
  // no two circuits of these have a forest, a town or a kit in common.
  await page.goto(new URL(`?track=${key === "aurelia" ? "vegas" : "aurelia"}&car=gt3`, base).href);
  await page.waitForSelector("#racing.drawn", { timeout: 60000 });
  await settled();
  await page.click('#garage [data-action="tracks"]');
  asked = [];
  await page.locator(`#garage [data-action="venue-${key}"]`).click();
  await page.waitForSelector("#racing:not(.drawn)");
  await page.waitForSelector("#racing.drawn", { timeout: 60000 });
  await settled();
  await page.waitForTimeout(500);
  const left = await page.evaluate(async () => (await import("/deck/files.js")).left());
  await page.close();
  return { asked, left };
}

try {
  const needs = { ...before };
  for (const key of list?.split(",") ?? keys) {
    const { asked } = await choose(key, {});
    const { asked: again } = await choose(key, { [key]: [...new Set(asked)] });
    // the browser brings some pictures by itself. they would come twice, so they stay out of the list.
    const mine = asked.filter((name) => again.indexOf(name) === again.lastIndexOf(name)).sort();
    const { asked: last, left } = await choose(key, { [key]: mine });
    if (new Set(last).size !== last.length || left.length) throw Error(`${key}: ${last} came, and nobody took ${left}`);
    if (check && mine.join() !== before[key]?.join()) throw Error(`${key} needs other files now. run bun tools/needs.mjs`);
    needs[key] = mine;
    console.log(key, mine.length + " files");
  }
  if (!check) await Bun.write(new URL("../deck/needs.js", import.meta.url), text(Object.fromEntries(keys.map((key) => [key, needs[key] ?? []]))));
} finally {
  await browser.close();
}
