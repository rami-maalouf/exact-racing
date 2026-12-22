// capture the real number and sidewall canvases offline for the editable
// blender scenes. the game paints these at runtime for each starting slot.
import { chromium } from "../../.exact/checkout/node_modules/playwright-core/index.mjs";
import { join } from "node:path";

const bundle = await Bun.build({
  entrypoints: [join(import.meta.dir, "../../deck/team.js")],
  target: "browser",
  minify: true,
});
if (!bundle.success) throw new AggregateError(bundle.logs);
const browser = await chromium.launch({ headless: true, channel: "chromium", args: ["--disable-gpu"] });
try {
  const page = await browser.newPage({ offline: true });
  const images = await page.evaluate(
    async (module) => {
      const url = URL.createObjectURL(new Blob([module], { type: "text/javascript" }));
      const { colours } = await import(url);
      const { body, side } = colours(0);
      return [body, ...side].map((material) => material.map.image.toDataURL().split(",")[1]);
    },
    await bundle.outputs[0].text(),
  );
  for (const [index, label] of ["Ink", "Right", "Left"].entries()) {
    await Bun.write(join(process.argv[2], label + ".png"), Buffer.from(images[index], "base64"));
  }
} finally {
  await browser.close();
}
