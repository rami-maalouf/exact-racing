// records what stands around the salt pans and the lagoon of costa aurelia, for their mirror. the game draws its own scene
// from the middle of the water, once around. alpha is zero where the sky shows. run it again after a change of the scenery or the
// light, like tools/roadside.mjs.
// usage: bun tools/coast/skyline.mjs
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";
import { chromium } from "../../.exact/checkout/node_modules/playwright-core/index.mjs";
import { POND } from "../../deck/aurelia/lagoon.js";
import { RING } from "../../deck/aurelia/saltworks.js";

const deck = fileURLToPath(new URL("../../deck/", import.meta.url));
const WIDE = 1536, TALL = 96;

async function scan({ WIDE, TALL, rings }) {
  const T = await import("/deck/three.js");
  const { surveyed } = await import("/deck/track.js");
  const { trackTextures } = await import("/deck/drive.js");
  const { buildCircuit } = await import("/deck/circuit.js");
  const { bindShade, daylight, fillLight } = await import("/deck/light.js");
  const { layGround } = await import("/deck/surface.js");
  const { portraits } = await import("/deck/crowd.js");
  const { warmup } = await import("/deck/warmup.js");
  const track = await surveyed("aurelia"), scene = new T.Scene(), renderer = new T.WebGLRenderer();
  const { texture, textures, loaded } = trackTextures();
  daylight(scene, track.key, texture);
  await fillLight(track.key);
  const { paint } = warmup(renderer);
  await Promise.all([layGround(paint, textures), portraits(paint)]);
  const update = await buildCircuit(scene, track, texture);
  bindShade(scene.userData.projection);
  await loaded();
  const fetched = () => performance.getEntriesByType("resource").length;
  for (let count = 0; count < fetched(); await new Promise((next) => setTimeout(next, 1500))) count = fetched();

  // the heaps, the mill and the birds stand in the water, so they have a mirror of their own.
  const named = (name) => scene.getObjectByName(name);
  const sunk = new Set();
  // both sheets of water share one list of these faces.
  const own = named("sunk town").geometry.index.array;
  for (let i = 0; i < own.length; i += 3) sunk.add(own[i] + ":" + own[i + 1]);
  const walls = named("town"),
    all = walls.geometry.index.array,
    dry = [];
  for (const patch of walls.patches) {
    const start = dry.length;
    for (let i = patch.start; i < patch.start + patch.count; i += 3) if (!sunk.has(all[i] + ":" + all[i + 1])) dry.push(all[i], all[i + 1], all[i + 2]);
    Object.assign(patch, { start, count: dry.length - start });
  }
  walls.geometry.setIndex(dry);
  named("tubes").geometry.instanceCount -= named("sunk tubes").geometry.instanceCount;
  const hidden = ["still water", "lagoon", "sails", "sunk sails", "sunk town", "sunk tubes"];
  scene.traverse((o) => hidden.includes(o.name) && (o.visible = false));

  // twelve views of 30 degrees, four samples across and four up for each point.
  const VIEWS = 12, FINE = 4, near = 0.3, side = near * Math.tan(Math.PI / VIEWS);
  const target = new T.WebGLRenderTarget((WIDE / VIEWS) * FINE, TALL * FINE, { type: T.HalfFloatType, depthTexture: new T.DepthTexture((WIDE / VIEWS) * FINE, TALL * FINE) });
  const strip = new T.WebGLRenderTarget(WIDE, TALL, { depthBuffer: false });
  const camera = new T.PerspectiveCamera();
  camera.matrixAutoUpdate = false;
  const high = (near * rings[0].tall) / Math.cos(Math.PI / VIEWS);
  camera.projectionMatrix.makePerspective(-side, side, high, 0, near, 32000);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  const material = new T.ShaderMaterial({
    uniforms: { seen: { value: target.texture }, depth: { value: target.depthTexture } },
    blending: T.NoBlending,
    depthTest: false,
    vertexShader: `varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: `
    varying vec2 at;
    uniform sampler2D seen, depth;
    void main() {
      vec4 sum = vec4(0.);
      for (int i = 0; i < 16; i++) {
        vec2 p = at + (vec2(i % 4, i / 4) - 1.5) / vec2(${WIDE * FINE / VIEWS}., ${TALL * FINE}.);
        float a = (p.x - .5) * ${((2 * Math.PI) / VIEWS).toFixed(6)};
        vec2 from = vec2(.5 + .5 * tan(a) / ${Math.tan(Math.PI / VIEWS).toFixed(6)}, p.y * ${Math.cos(Math.PI / VIEWS).toFixed(6)} / cos(a));
        sum += vec4(min(texture2D(seen, from).rgb, 1.), 1.) * step(texture2D(depth, from).r, .9999999);
      }
      gl_FragColor = sRGBTransferOETF(vec4(sum.rgb / max(sum.a, 1.), sum.a / 16.));
    }`,
  });
  const flat = new T.Mesh(new T.PlaneGeometry(2, 2), material);
  flat.frustumCulled = false;
  const up = new T.Vector3(0, 1, 0), pictures = [];
  for (let k = 0; k < VIEWS * rings.length; k++) {
    const ring = rings[Math.floor(k / VIEWS)], eye = new T.Vector3(ring.x, ring.eye, ring.z);
    const a = ((k + 0.5) / VIEWS) * 2 * Math.PI;
    camera.matrix.lookAt(new T.Vector3(), new T.Vector3(Math.sin(a), 0, -Math.cos(a)), up).setPosition(eye);
    camera.matrix.decompose(camera.position, camera.quaternion, camera.scale);
    camera.updateMatrixWorld(true);
    update(0, camera, { phase: "menu", time: 0, cars: [] });
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    strip.viewport.set(((k % VIEWS) * WIDE) / VIEWS, 0, WIDE / VIEWS, TALL);
    renderer.setRenderTarget(strip);
    renderer.autoClear = false;
    renderer.render(flat, camera);
    renderer.autoClear = true;
    if (k % VIEWS < VIEWS - 1) continue;
    const data = new Uint8Array(WIDE * TALL * 4);
    renderer.readRenderTargetPixels(strip, 0, 0, WIDE, TALL, data);
    let text = "";
    for (let i = 0; i < data.length; i += 32768) text += String.fromCharCode(...data.subarray(i, i + 32768));
    pictures.push(btoa(text));
  }
  return pictures;
}

const browser = await chromium.launch({ channel: "chromium", headless: true });
const folder = mkdtempSync(join(tmpdir(), "skyline-"));
try {
  const page = await browser.newPage();
  page.on("console", (m) => m.type() === "error" && console.error(m.text().slice(0, 900)));
  await page.route("**/*", (route) => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== "https://race.invalid" || !pathname.startsWith("/deck/")) return route.abort();
    return route.fulfill({ path: join(deck, pathname.slice(6)) });
  });
  await page.goto("https://race.invalid/deck/credits.txt");
  const pictures = await page.evaluate(scan, { WIDE, TALL, rings: [RING, POND] });
  pictures.forEach((text, i) => save(["skyline", "shoreline"][i], Buffer.from(text, "base64")));
} finally {
  await browser.close();
  rmSync(folder, { recursive: true });
}

function save(name, data) {
  // the sky takes the colour of what stands below it, so that no dark edge shows around the roofs.
  for (let x = 0; x < WIDE; x++)
    for (let y = 1; y < TALL; y++) {
      const i = (y * WIDE + x) * 4;
      if (data[i + 3] < 100) data.copy(data, i, i - WIDE * 4, i - WIDE * 4 + 3);
    }
  const image = new PNG({ width: WIDE, height: TALL });
  for (let y = 0; y < TALL; y++) data.copy(image.data, (TALL - 1 - y) * WIDE * 4, y * WIDE * 4, (y + 1) * WIDE * 4);
  const file = join(folder, `${name}.png`), out = join(deck, `aurelia/${name}.webp`);
  writeFileSync(file, PNG.sync.write(image));
  execFileSync("cwebp", ["-quiet", "-exact", "-m", "6", "-q", "66", "-alpha_q", "60", file, "-o", out]);
  console.log(`${name} ${WIDE} x ${TALL}, ${Math.round(readFileSync(out).length / 1000)} kB`);
}
