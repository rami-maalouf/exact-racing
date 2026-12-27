// looks for things that a car would drive through. between the barriers nothing may stand on the ground, because the
// simulation knows only the barriers. the game draws its own scene in slices of two metres, forward, back and from both
// sides, from half a metre to 3.4 m above the road. what shows up more than INSIDE metres before a barrier is in the way.
// run it after a change of the scenery, the road or its barriers. it ends with an error when something is in the way.
// usage: bun tools/clearway.mjs [spa silverstone]
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { circuits } from "../deck/track.js";

const deck = fileURLToPath(new URL("../deck/", import.meta.url));
// distance boards hang over the barrier by 1.9 m, so that drivers see them.
const INSIDE = 2.5;

async function scan({ key, INSIDE }) {
  const T = await import("/deck/three.js");
  const { position, surveyed } = await import("/deck/track.js");
  const { trackTextures } = await import("/deck/drive.js");
  const { buildGrandPrix } = await import("/deck/circuits/venue.js");
  const { buildCircuit } = await import("/deck/circuit.js");
  const { daylight, fillLight } = await import("/deck/light.js");
  const { layGround } = await import("/deck/surface.js");
  const { roadContact } = await import("/deck/ground.js");
  const track = await surveyed(key), scene = new T.Scene(), renderer = new T.WebGLRenderer(), gl = renderer.getContext();
  const { texture, textures, loaded } = trackTextures();
  daylight(scene, key, texture);
  await fillLight(key);
  layGround(async () => {}, textures);
  const update = await (key === "aurelia" ? buildCircuit : buildGrandPrix)(scene, track, texture);
  await loaded();
  scene.getObjectByName("sky").removeFromParent();
  scene.background = null;

  // both barriers as lines on the map, in cells, to know how far away the nearest one is.
  const cell = 20, lines = new Map(), name = (x, z) => Math.floor(x / cell) + ":" + Math.floor(z / cell);
  const count = Math.ceil(track.length / 2);
  for (const side of [-1, 1])
    for (let i = 0; i < count; i++) {
      const [a, b] = [i, i + 1].map((k) => {
        const p = track.at(k * 2), wall = side * (side < 0 ? p.left : p.right).wall;
        return [p.x + wall * Math.cos(p.h), p.z + wall * Math.sin(p.h)];
      });
      const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / cell);
      for (const spot of new Set(Array.from({ length: steps + 1 }, (_, k) => name(a[0] + ((b[0] - a[0]) * k) / Math.max(1, steps), a[1] + ((b[1] - a[1]) * k) / Math.max(1, steps)))))
        lines.set(spot, [...(lines.get(spot) ?? []), [...a, ...b]]);
    }
  const room = (x, z) => {
    let least = cell;
    for (const u of [-cell, 0, cell])
      for (const v of [-cell, 0, cell])
        for (const [ax, az, bx, bz] of lines.get(name(x + u, z + v)) ?? []) {
          const [dx, dz] = [bx - ax, bz - az], t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
          least = Math.min(least, Math.hypot(x - ax - t * dx, z - az - t * dz));
        }
    return least;
  };

  // the depth of every pixel tells where the thing stands.
  const W = 128, H = 24, SHEET = 16, low = 0.5, high = 3.4;
  const seen = new T.WebGLRenderTarget(W * SHEET, H * 64, { depthTexture: new T.DepthTexture(W * SHEET, H * 64, T.FloatType) });
  const depths = new T.WebGLRenderTarget(W * SHEET, H * 64, { type: T.FloatType, depthBuffer: false });
  const copy = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: { depth: { value: seen.depthTexture } },
      depthTest: false,
      vertexShader: "varying vec2 at; void main() { at = uv; gl_Position = vec4(position, 1.); }",
      fragmentShader: "varying vec2 at; uniform highp sampler2D depth; void main() { gl_FragColor = vec4(texture2D(depth, at).r); }",
    }),
  );
  copy.frustumCulled = false;
  const camera = new T.OrthographicCamera(), eye = new T.Vector3(), way = new T.Vector3(), side = new T.Vector3(), rise = new T.Vector3(), x = new T.Vector3(), z = new T.Vector3(), spot = new T.Vector3();
  camera.matrixAutoUpdate = camera.matrixWorldAutoUpdate = false;
  camera.everywhere = true;
  update(0, camera, { phase: "menu", time: 0, cars: [] });
  const data = new Float32Array(W * SHEET * H * 64 * 4), found = [];
  const looks = ["ahead", "back", "right", "left"].flatMap((look) => Array.from({ length: count }, (_, i) => ({ look, s: i * 2 })));
  for (let first = 0; first < looks.length; first += SHEET * 64) {
    renderer.setRenderTarget(seen);
    seen.viewport.set(0, 0, W * SHEET, H * 64);
    renderer.setRenderTarget(seen);
    renderer.clear();
    renderer.autoClear = false;
    const views = looks.slice(first, first + SHEET * 64).map(({ look, s }, i) => {
      const p = position(track, s), [l, r] = [-p.left.wall, p.right.wall];
      way.set(Math.sin(p.h), p.grade, -Math.cos(p.h)).normalize();
      side.set(Math.cos(p.h), p.bank, Math.sin(p.h)).normalize();
      rise.crossVectors(side, way).normalize();
      eye.set(p.x, p.y, p.z);
      if (look === "back") eye.addScaledVector(way, 2);
      if (look === "right") eye.addScaledVector(side, l).addScaledVector(way, 1);
      if (look === "left") eye.addScaledVector(side, r).addScaledVector(way, 1);
      const along = look === "ahead" || look === "back";
      z.copy(along ? way : side).multiplyScalar(look === "ahead" || look === "right" ? -1 : 1);
      camera.matrixWorld.makeBasis(x.crossVectors(rise, z), rise, z).setPosition(eye);
      camera.position.copy(eye);
      camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
      camera.projectionMatrix.makeOrthographic(...(look === "ahead" ? [l, r] : look === "back" ? [-r, -l] : [-1, 1]), high, low, 0, along ? 2 : r - l);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      seen.viewport.set((i % SHEET) * W, Math.floor(i / SHEET) * H, W, H);
      renderer.setRenderTarget(seen);
      renderer.render(scene, camera);
      // give the graphics card time, or the queue grows without end.
      if (i % 128 === 127) gl.finish();
      return { s, look, back: camera.projectionMatrixInverse.clone().premultiply(camera.matrixWorld) };
    });
    renderer.autoClear = true;
    renderer.setRenderTarget(depths);
    renderer.render(copy, camera);
    renderer.readRenderTargetPixels(depths, 0, 0, W * SHEET, H * 64, data);
    views.forEach(({ s, look, back }, i) => {
      for (let v = 0; v < H; v++)
        for (let u = 0; u < W; u++) {
          const depth = data[((Math.floor(i / SHEET) * H + v) * W * SHEET + (i % SHEET) * W + u) * 4];
          // the first and the last centimetre of a slice belong to the barriers themselves.
          if (depth >= 1) continue;
          spot.set(((u + 0.5) / W) * 2 - 1, ((v + 0.5) / H) * 2 - 1, depth * 2 - 1).applyMatrix4(back);
          const gap = room(spot.x, spot.z);
          if (gap < INSIDE) continue;
          // the ground may rise beside the road, so ask how high the thing stands above it.
          const p = track.at(s), across = (spot.x - p.x) * Math.cos(p.h) + (spot.z - p.z) * Math.sin(p.h);
          const up = spot.y - roadContact(track, s, across).y;
          if (up > 0.75) found.push({ s, look, across, up, gap });
        }
    });
  }
  if (gl.isContextLost()) throw Error("lost the rendering context");
  // what lies close together is one thing.
  const things = [];
  for (const { s, across, up, gap } of found.sort((a, b) => a.s - b.s)) {
    let thing = things.find((t) => s - t.to <= 6 && across > t.left - 3 && across < t.right + 3);
    if (!thing) things.push((thing = { from: s, to: s, left: across, right: across, up: 0, gap: 0, points: 0 }));
    thing.to = Math.max(thing.to, s);
    thing.left = Math.min(thing.left, across);
    thing.right = Math.max(thing.right, across);
    thing.up = Math.max(thing.up, up);
    thing.gap = Math.max(thing.gap, gap);
    thing.points++;
  }
  return things;
}

const named = process.argv.slice(2),
  keys = circuits.map(({ key }) => key).filter((key) => !named.length || named.includes(key));
const browser = await chromium.launch({ channel: "chromium", headless: true });
let blocked = 0;
async function check(key) {
  const page = await browser.newPage();
  page.on("console", (m) => m.type() === "error" && console.error(key, m.text().slice(0, 900)));
  await page.route("**/*", (route) => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== "https://race.invalid" || !pathname.startsWith("/deck/")) return route.abort();
    // a file that is missing ends the check, not the patience of whoever waits for it.
    return route.fulfill({ path: join(deck, pathname.slice(6)) }).catch(() => route.abort());
  });
  await page.goto("https://race.invalid/deck/credits.txt");
  const things = await page.evaluate(scan, { key, INSIDE });
  await page.close();
  blocked += things.length;
  console.log(`${key}: ${things.length ? things.length + " in the way" : "clear"}`);
  for (const { from, to, left, right, up, gap, points } of things)
    console.log(`  ${from} to ${to} m, ${left.toFixed(1)} to ${right.toFixed(1)} m across, up to ${up.toFixed(1)} m high, ${gap.toFixed(1)} m inside, ${points} points`);
}
try {
  // three at a time, so that the graphics card has room.
  const waiting = [...keys];
  await Promise.all(Array.from({ length: 3 }, async () => { while (waiting.length) await check(waiting.shift()); }));
} finally {
  await browser.close();
}
if (blocked) process.exitCode = 1;
