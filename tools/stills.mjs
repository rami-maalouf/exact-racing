// draws the quiet picture that stands in the garage until the scene is there: the same view, small and soft.
// run it after a change of what the garage shows. the pictures of circuits that are not named stay as they are.
// usage: bun tools/stills.mjs [spa interlagos]
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { circuits } from "../deck/track.js";
import { reach } from "../deck/framing.js";

const unit = 400,
  width = (reach.left + reach.right) * unit,
  height = (reach.up + reach.down) * unit;
// the lens of the garage, opened until it shows everything that any window can show.
const lens = {
  distance: 9.25,
  span: width / 2 / unit,
  x: reach.left * unit - width / 2,
  y: reach.up * unit - height / 2,
};

async function capture({ key, width, height }) {
  const { createView } = await import("/deck/drive.js");
  const { circuit } = await import("/deck/track.js");
  const canvas = document.createElement("canvas");
  canvas.style.cssText = `width:${width}px;height:${height}px`;
  // the view measures the title and the choices of the garage page. here they take no room.
  const settings = Object.assign(document.createElement("div"), { className: "settings" });
  document.body.replaceChildren(canvas, document.createElement("h1"), settings);
  const view = createView(canvas, document.body);
  await view.prepare("gt3", key);
  for (let i = 0; i < 20; i++)
    view.draw({ phase: "menu", time: 0, cars: [] }, { model: "gt3", previewAngle: 0 }, 0, i * 16, circuit(key));
  const small = Object.assign(document.createElement("canvas"), { width: 240, height: (240 * height) / width });
  const ink = small.getContext("2d");
  ink.imageSmoothingQuality = "high";
  // the sharp picture below fills the edge, where the soft one fades out.
  for (const filter of ["none", "blur(5px)"]) {
    ink.filter = filter;
    ink.drawImage(canvas, 0, 0, small.width, small.height);
  }
  return small.toDataURL("image/webp", 0.7);
}

const file = new URL("../deck/stills.css", import.meta.url),
  named = process.argv.slice(2);
const rules = new Map((await readFile(file, "utf8")).split(/^(?=\[data-venue)/m).slice(1).map((rule) => [rule.match(/"(\w+)"/)[1], rule.trimEnd()]));
const browser = await chromium.launch({ channel: "chromium", headless: true });
try {
  for (const { key } of circuits.filter(({ key }) => !named.length || named.includes(key))) {
    const page = await browser.newPage();
    await page.route("**/*", (route) => {
      const { origin, pathname } = new URL(route.request().url());
      if (origin !== "https://race.invalid" || !pathname.startsWith("/deck/")) return route.abort();
      if (pathname === "/deck/framing.js")
        return route.fulfill({
          contentType: "text/javascript",
          body: `export const framing = () => (${JSON.stringify(lens)});\nexport const reach = ${JSON.stringify(reach)};\nexport const room = () => ({ left: 0, top: 0, bottom: ${height} });`,
        });
      return route.fulfill({ path: fileURLToPath(new URL(".." + pathname, import.meta.url)) });
    });
    await page.goto("https://race.invalid/deck/credits.txt");
    const data = await page.evaluate(capture, { key, width, height });
    if (data.length < 400) throw Error("empty picture for " + key);
    rules.set(key, `[data-venue="${key}"] #still {\n  background-image: url("${data}");\n}`);
    console.log(key, data.length, "characters");
    await page.close();
  }
  await writeFile(
    file,
    "/* made by tools/stills.mjs. the garage before its scene is there. */\n" + circuits.flatMap(({ key }) => rules.get(key) ?? []).join("\n") + "\n",
  );
} finally {
  await browser.close();
}
