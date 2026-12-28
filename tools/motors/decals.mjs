// capture the real number and sidewall canvases offline for the editable
// blender scenes. the game paints these at runtime for each starting slot.
import { chromium } from "../../.exact/checkout/node_modules/playwright-core/index.mjs";
import { join } from "node:path";
import { constructors } from "../../deck/lineup.js";

const bundle = await Bun.build({
  entrypoints: [join(import.meta.dir, "../../deck/team.js")],
  target: "browser",
  minify: true,
});
if (!bundle.success) throw new AggregateError(bundle.logs);
const browser = await chromium.launch({ headless: true, channel: "chromium", args: ["--disable-gpu"] });
try {
  const page = await browser.newPage({ offline: true });
  const marks = await Bun.file(join(import.meta.dir, "../../deck/formula-marks.webp")).bytes();
  const images = await page.evaluate(
    async ({ module, team, sheet }) => {
      const url = URL.createObjectURL(new Blob([module], { type: "text/javascript" }));
      const { colours, prepareMarks, paintMap } = await import(url);
      await prepareMarks(sheet);
      const textures = [colours(0), colours(0, team)].flatMap(({ body, side }) =>
        [body, ...side].map((material) => material.map));
      return [...textures, paintMap(team)].map((texture) => texture.image.toDataURL().split(",")[1]);
    },
    {
      module: await bundle.outputs[0].text(),
      team: constructors[0],
      sheet: "data:image/webp;base64," + Buffer.from(marks).toString("base64"),
    },
  );
  const labels = ["Ink", "Right", "Left", "FormulaInk", "FormulaRight", "FormulaLeft", "FormulaPaint"];
  for (const [index, label] of labels.entries()) {
    await Bun.write(join(process.argv[2], label + ".png"), Buffer.from(images[index], "base64"));
  }
} finally {
  await browser.close();
}
