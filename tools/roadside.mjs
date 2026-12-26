// record what stands beside the road for the mirrors of the car paint. the game draws one thin slice of its own
// scene for every half metre of the lap, from the left horizon over the zenith to the right one. the lap is folded
// into rows of 2040 m. alpha is zero where the sky shows. run it again after a change of the scenery or the light.
// usage: bun tools/roadside.mjs [spa spielberg aurelia vegas monaco silverstone suzuka interlagos austin montreal monza miami]
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";

const deck = fileURLToPath(new URL("../deck/", import.meta.url));
const TALL = 128, WIDE = 4096, SPAN = 2040;

async function scan({ key, TALL, WIDE, SPAN }) {
  const T = await import("/deck/three.js");
  const { position, surveyed } = await import("/deck/track.js");
  const { trackTextures } = await import("/deck/drive.js");
  const { buildGrandPrix } = await import("/deck/circuits/venue.js");
  const { buildCircuit } = await import("/deck/circuit.js");
  const { bindShade, daylight, fillLight } = await import("/deck/light.js");
  const { layGround } = await import("/deck/surface.js");
  const { portraits } = await import("/deck/crowd.js");
  const { warmup } = await import("/deck/warmup.js");
  const track = await surveyed(key);
  const scene = new T.Scene();
  const renderer = new T.WebGLRenderer();
  const { texture, textures, loaded } = trackTextures();
  daylight(scene, key, texture);
  await fillLight(key);
  const { paint } = warmup(renderer);
  await Promise.all([layGround(paint, textures), portraits(paint)]);
  const update = await (key === "aurelia" ? buildCircuit : buildGrandPrix)(scene, track, texture);
  bindShade(scene.userData.projection);
  await loaded();
  // the coast fetches some pictures itself, so wait until the page is quiet.
  const fetched = () => performance.getEntriesByType("resource").length;
  for (let count = 0; count < fetched(); await new Promise((next) => setTimeout(next, 1500))) count = fetched();

  // left, right and up. each view covers 45 degrees to a side of its axis or starts at the horizon.
  const near = 0.3, half = near * (0.25 / 16);
  const views = ["left", "right", "over"].map((name) => {
    const target = new T.WebGLRenderTarget(4, 512, { type: T.HalfFloatType, depthTexture: new T.DepthTexture(4, 512) });
    const camera = new T.PerspectiveCamera();
    camera.matrixAutoUpdate = camera.matrixWorldAutoUpdate = false;
    camera.projectionMatrix.makePerspective(-half, half, near, name === "over" ? -near : 0, near, 32000);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    return { name, target, camera };
  });
  const rows = Math.ceil(track.length / SPAN);
  const strip = new T.WebGLRenderTarget(WIDE, rows * TALL, { depthBuffer: false });
  const column = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: Object.fromEntries(
        views.flatMap(({ name, target }) => [
          [name, { value: target.texture }],
          [name + "Depth", { value: target.depthTexture }],
        ]),
      ),
      defines: { TALL },
      blending: T.NoBlending,
      depthTest: false,
      vertexShader: `
      varying float at;
      void main() { at=uv.y; gl_Position=vec4(position,1.); }`,
      fragmentShader: `
      varying float at;
      uniform sampler2D left,right,over,leftDepth,rightDepth,overDepth;
      void main() {
        vec4 sum=vec4(0.);
        for(int i=0;i<32;i++) {
          float v=at+(float(i/4)-3.5)/8./float(TALL);
          float climb=v>.5?2.-2.*v:2.*v;
          climb*=climb;
          vec2 p=vec2((float(i%4)+.5)/4.,climb/(1.-climb));
          bool high=p.y>1.;
          if(high) p.y=.5+(v>.5?.5:-.5)/p.y;
          vec4 seen=high?texture2D(over,p):v>.5?texture2D(right,p):texture2D(left,p);
          float depth=(high?texture2D(overDepth,p):v>.5?texture2D(rightDepth,p):texture2D(leftDepth,p)).r;
          sum+=vec4(min(seen.rgb,1.),1.)*step(depth,.9999999);
        }
        gl_FragColor=sRGBTransferOETF(vec4(sum.rgb/max(sum.a,1.),sum.a/32.));
      }`,
    }),
  );
  column.frustumCulled = false;

  const eye = new T.Vector3(), way = new T.Vector3(), side = new T.Vector3(), rise = new T.Vector3(), x = new T.Vector3();
  const gl = renderer.getContext();
  for (let k = 0; k < WIDE * rows; k++) {
    const s = (Math.floor(k / WIDE) * SPAN + ((k % WIDE) - 7.5) / 2 + track.length) % track.length;
    const p = position(track, s);
    way.set(Math.sin(p.h), p.grade, -Math.cos(p.h)).normalize();
    side.set(Math.cos(p.h), p.bank, Math.sin(p.h)).normalize();
    rise.crossVectors(side, way).normalize();
    eye.set(p.x, p.y, p.z).addScaledVector(rise, 0.9);
    if (k % 8 === 0) {
      views[0].camera.position.copy(eye);
      update(0, views[0].camera, { phase: "menu", time: 0, cars: [] });
    }
    for (const { name, target, camera } of views) {
      const y = name === "over" ? side : rise;
      const z = name === "over" ? rise.clone().negate() : name === "left" ? side : side.clone().negate();
      camera.matrixWorld.makeBasis(x.crossVectors(y, z), y, z).setPosition(eye);
      camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    }
    strip.viewport.set(k % WIDE, Math.floor(k / WIDE) * TALL, 1, TALL);
    renderer.setRenderTarget(strip);
    renderer.autoClear = false;
    renderer.render(column, views[0].camera);
    renderer.autoClear = true;
    // give the graphics card time, or the queue grows without end.
    if (k % 64 === 63) gl.finish();
  }
  const data = new Uint8Array(WIDE * rows * TALL * 4);
  renderer.readRenderTargetPixels(strip, 0, 0, WIDE, rows * TALL, data);
  if (gl.isContextLost()) throw Error("lost the rendering context");
  let text = "";
  for (let i = 0; i < data.length; i += 32768) text += String.fromCharCode(...data.subarray(i, i + 32768));
  return btoa(text);
}

// the sky takes the colour of what stands below it, so that no dark edge shows around the trees.
function skirt(data, tall) {
  for (let x = 0; x < WIDE; x++) {
    for (let half = 0; half < (2 * tall) / TALL; half++) {
      const row = (half >> 1) * TALL;
      let last = null;
      for (let j = 0; j < TALL / 2; j++) {
        const i = ((half & 1 ? row + TALL - 1 - j : row + j) * WIDE + x) * 4;
        if (data[i + 3] > 100 || !last) last = data.subarray(i, i + 3);
        else data.set(last, i);
      }
    }
  }
}

const browser = await chromium.launch({ channel: "chromium", headless: true });
const folder = mkdtempSync(join(tmpdir(), "roadside-"));
try {
  for (const key of process.argv.length > 2 ? process.argv.slice(2) : ["spa", "spielberg", "aurelia", "vegas", "monaco", "silverstone", "suzuka", "interlagos", "austin", "montreal", "monza", "miami"]) {
    const page = await browser.newPage();
    page.on("console", (m) => m.type() === "error" && console.error(m.text().slice(0, 900)));
    await page.route("**/*", (route) => {
      const { origin, pathname } = new URL(route.request().url());
      if (origin !== "https://race.invalid" || !pathname.startsWith("/deck/")) return route.abort();
      return route.fulfill({ path: join(deck, pathname.slice(6)) });
    });
    await page.goto("https://race.invalid/deck/credits.txt");
    const data = Buffer.from(await page.evaluate(scan, { key, TALL, WIDE, SPAN }), "base64");
    const tall = data.length / WIDE / 4;
    skirt(data, tall);
    const image = new PNG({ width: WIDE, height: tall });
    for (let y = 0; y < tall; y++) data.copy(image.data, (tall - 1 - y) * WIDE * 4, y * WIDE * 4, (y + 1) * WIDE * 4);
    const file = join(folder, key + ".png"), out = join(deck, "circuits", key + "-side.webp");
    writeFileSync(file, PNG.sync.write(image));
    execFileSync("cwebp", ["-quiet", "-exact", "-m", "6", "-q", "62", "-alpha_q", "60", file, "-o", out]);
    if (process.env.SHOTS) execFileSync("cp", [file, join(process.env.SHOTS, key + "-side.png")]);
    console.log(`${key} ${WIDE} x ${tall}, ${Math.round(readFileSync(out).length / 1000)} kB`);
    await page.close();
  }
} finally {
  await browser.close();
  rmSync(folder, { recursive: true });
}
