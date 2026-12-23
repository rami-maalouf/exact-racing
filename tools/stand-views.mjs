// capture the view from each facade once, outside the render loop.
// run after rebuilding the stands, before packing the web game.
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { sites } from "../deck/circuits/sites.js";

async function capture(key) {
  const T = await import("/deck/three.js");
  const { circuits } = await import("/deck/track.js");
  const { trackTextures } = await import("/deck/drive.js");
  const { loadGrandstands } = await import("/deck/circuits/grandstands.js");
  const { buildGrandPrix } = await import("/deck/circuits/venue.js");
  const { daylight } = await import("/deck/light.js");
  const { layGround } = await import("/deck/surface.js");
  const { sites } = await import("/deck/circuits/sites.js");
  const { local } = await import("/deck/circuits/kit.js");
  const track = circuits.find((t) => t.key === key);
  const scene = new T.Scene();
  const renderer = new T.WebGLRenderer();
  const probe = new T.CubeCamera(0.1, 32000, new T.WebGLCubeRenderTarget(512, { type: T.HalfFloatType }));
  const spa = key === "spa";
  probe.position.copy(local(sites[key], spa ? 4.2 : 1.27, spa ? 5.9 : 21.1));
  await loadGrandstands();
  const manager = new T.LoadingManager();
  const ready = new Promise((resolve, reject) => {
    manager.onLoad = resolve;
    manager.onError = reject;
  });
  const { texture, textures } = trackTextures(manager);
  // start from sky reflections, so generation never reads its own output.
  daylight(scene, key, texture);
  layGround(renderer, textures);
  const update = buildGrandPrix(scene, track, (name, repeat) =>
    texture(name.endsWith("-view") ? "clouds" : name, repeat),
  );
  await ready;
  update(0, probe, { phase: "menu", time: 0, cars: [] });
  probe.update(renderer, scene);
  const sky = new T.Scene();
  const panorama = new T.ShaderMaterial({
    uniforms: { probe: { value: probe.renderTarget.texture } },
    vertexShader: `
      varying vec2 coords;
      void main(){
        coords=uv;
        gl_Position=vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 coords;
      uniform samplerCube probe;
      void main(){
        float a=(coords.x-.5)*6.28318530718;
        float b=(coords.y-.5)*3.14159265359;
        vec3 d=vec3(cos(a)*cos(b),sin(b),sin(a)*cos(b));
        gl_FragColor=textureCube(probe,d);
        #include <colorspace_fragment>
      }`,
  });
  sky.add(new T.Mesh(new T.PlaneGeometry(2, 2), panorama));
  renderer.setSize(1024, 512);
  renderer.render(sky, new T.OrthographicCamera(-1, 1, 1, -1, 0, 1));
  if (renderer.getContext().isContextLost()) throw Error("lost the rendering context");
  return renderer.domElement.toDataURL("image/jpeg", 0.86).split(",")[1];
}

const browser = await chromium.launch({ channel: "chromium", headless: true });
try {
  for (const key of Object.keys(sites)) {
    const page = await browser.newPage();
    // use the on-disk deck, including new models that have yet to ship.
    await page.route("**/*", (route) => {
      const { origin, pathname } = new URL(route.request().url());
      if (origin !== "https://race.invalid" || !pathname.startsWith("/deck/")) return route.abort();
      return route.fulfill({ path: fileURLToPath(new URL(".." + pathname, import.meta.url)) });
    });
    await page.goto("https://race.invalid/deck/credits.txt");
    const data = await page.evaluate(capture, key);
    const image = Buffer.from(data, "base64");
    if (image.length < 10000) throw Error("empty capture for " + key);
    await writeFile(new URL("../deck/circuits/" + key + "-view.jpg", import.meta.url), image);
    console.log(key, image.length, "bytes");
    await page.close();
  }
} finally {
  await browser.close();
}
