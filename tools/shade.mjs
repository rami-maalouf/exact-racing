// bake what the ground gets from the sun and from the open sky, once around each circuit. the game builds its own
// scene, and the sun takes a picture of it, square by square: what the sun does not see lies in the shade. the open sky
// is the mean of many such pictures, from all over the sky. both go into one number, which reach() in deck/light.js
// takes apart again. run it after a change of the scenery or of a sun.
// usage: bun tools/shade.mjs [spa spielberg]     needs cwebp
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";

const deck = fileURLToPath(new URL("../deck/", import.meta.url));

async function bake({ key }) {
  const T = await import("/deck/three.js");
  const { surveyed } = await import("/deck/track.js");
  const { roadContact } = await import("/deck/ground.js");
  const { trackTextures } = await import("/deck/drive.js");
  const { buildGrandPrix } = await import("/deck/circuits/venue.js");
  const { daylight, fillLight, sun } = await import("/deck/light.js");
  const { layGround } = await import("/deck/surface.js");
  const track = await surveyed(key);
  const scene = new T.Scene();
  const renderer = new T.WebGLRenderer();
  const gl = renderer.getContext();
  const { texture, textures, loaded } = trackTextures();
  daylight(scene, key, texture);
  await fillLight(key);
  // nobody looks at the stones of the road here.
  layGround(async () => {}, textures);
  const update = await buildGrandPrix(scene, track, texture);
  await loaded();
  scene.getObjectByName("sky").removeFromParent();
  // one flat sea goes on below the land, and would pass for the ground.
  scene.getObjectByName("sea")?.removeFromParent();

  // the same frame as in the game, with this many texels in a metre.
  const fine = 1.65,
    { atlas: { x: west, y: south, z, w }, tunnel = [0, 0] } = scene.userData.projection,
    north = south + 1 / w,
    width = Math.ceil(fine / z),
    height = Math.ceil(-fine / w),
    metre = { x: width * z, z: -height * w };
  const size = 4096,
    low = -400,
    high = 1200;
  const plan = () =>
    new T.WebGLRenderTarget(width, height, {
      type: T.HalfFloatType,
      format: T.RGBAFormat,
      depthTexture: new T.DepthTexture(width, height, T.FloatType),
    });

  // the ground: the road with its verges as the wheels feel it, and the lowest face that looks up everywhere else.
  // seen from below in a mirror, that face comes first.
  const below = new T.OrthographicCamera();
  below.matrixAutoUpdate = below.matrixWorldAutoUpdate = false;
  below.position.set(track.at(0).x, 0, track.at(0).z);
  below.matrixWorld.identity();
  below.projectionMatrix.set(
    (-2 * metre.x) / width,
    0,
    0,
    1 + (2 * west * metre.x) / width,
    0,
    0,
    (2 * metre.z) / height,
    -1 - (2 * north * metre.z) / height,
    0,
    2 / (high - low),
    0,
    -1 - (2 * low) / (high - low),
    0,
    0,
    0,
    1,
  );
  below.projectionMatrixInverse.copy(below.projectionMatrix).invert();
  const land = plan(),
    road = plan();
  const show = (at) => {
    update(0, { position: at, everywhere: true }, { phase: "menu", time: 0, cars: [{ s: 0, h: 0, offset: 0, speed: 0 }] });
    scene.traverse((o) => (o.visible = true));
  };
  show(new T.Vector3());
  renderer.setRenderTarget(land);
  renderer.render(scene, below);

  const places = [],
    faces = [],
    across = 14,
    step = 2;
  const stations = Math.ceil(track.length / step);
  for (let i = 0; i <= stations; i++) {
    const s = (i * step) % track.length,
      { left, right } = track.at(s);
    for (let j = 0; j <= across; j++) {
      const p = roadContact(track, s, -left.wall + ((left.wall + right.wall) * j) / across);
      places.push(p.x, p.y, p.z);
      const k = i * (across + 1) + j;
      if (i < stations && j < across)
        faces.push(k, k + 1, k + across + 1, k + 1, k + across + 2, k + across + 1);
    }
  }
  const ribbon = new T.BufferGeometry();
  ribbon.setAttribute("position", new T.Float32BufferAttribute(places, 3));
  ribbon.setIndex(faces);
  const way = new T.Scene();
  const strip = new T.Mesh(ribbon, new T.MeshBasicMaterial({ side: T.DoubleSide }));
  strip.frustumCulled = false;
  way.add(strip);
  renderer.setRenderTarget(road);
  renderer.render(way, below);

  // one picture along a ray, then a test of every point of the ground in the square against its depth.
  const seen = new T.WebGLRenderTarget(size, size, {
    depthTexture: new T.DepthTexture(size, size, T.FloatType),
  });
  const sum = new T.WebGLRenderTarget(width, height, { type: T.FloatType, depthBuffer: false });
  const given = {
    land: { value: land.depthTexture },
    road: { value: road.depthTexture },
    depth: { value: seen.depthTexture },
    toRay: { value: new T.Matrix4() },
    share: { value: new T.Vector4() },
    slack: { value: 0 },
  };
  const count = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: given,
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.OneFactor,
      depthTest: false,
      depthWrite: false,
      vertexShader: "void main() { gl_Position = vec4(position, 1.); }",
      fragmentShader: `
      uniform sampler2D land, road;
      uniform highp sampler2D depth;
      uniform mat4 toRay;
      uniform vec4 share;
      uniform float slack;
      float ground(vec2 at) {
        ivec2 size = textureSize(road, 0), p = clamp(ivec2(at), ivec2(0), size - 1);
        p.x = size.x - 1 - p.x;
        float y = texelFetch(road, p, 0).r;
        return mix(${low}., ${high}., y < 1. ? y : texelFetch(land, p, 0).r);
      }
      void main() {
        float lit = 0.;
        for (int i = 0; i < 16; i++) {
          vec2 at = gl_FragCoord.xy - .5 + (vec2(i % 4, i / 4) + .5) / 4.;
          vec4 p = toRay * vec4(at.x / ${metre.x} + ${west}, ground(at) + .04, at.y / ${metre.z} + ${north}, 1.);
          p.xyz = p.xyz * .5 + .5;
          lit += step(p.z - slack, texture2D(depth, p.xy).r);
        }
        gl_FragColor = share * lit / 16.;
      }`,
    }),
  );
  count.frustumCulled = false;
  const flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const lens = new T.OrthographicCamera();
  const box = new T.Box3(),
    corner = new T.Vector3();
  function look(ray, x, z, w, h, share) {
    // the square of the ground, with room for the slopes in it.
    const p = [x / metre.x + west, (x + w) / metre.x + west, z / metre.z + north, (z + h) / metre.z + north];
    // the plants turn to the eye, so it stands far away on the ray.
    lens.position.set((p[0] + p[1]) / 2, level, (p[2] + p[3]) / 2).addScaledVector(ray, 4000);
    lens.up.set(0, 0, 1);
    lens.lookAt(corner.copy(lens.position).sub(ray));
    lens.updateMatrixWorld();
    box.makeEmpty();
    for (let i = 0; i < 8; i++) {
      box.expandByPoint(
        corner
          .set(p[i & 1], level + (i & 2 ? 90 : -90), p[2 + (i >> 2)])
          .applyMatrix4(lens.matrixWorldInverse),
      );
    }
    Object.assign(lens, {
      left: box.min.x,
      right: box.max.x,
      bottom: box.min.y,
      top: box.max.y,
      near: 0,
      far: 8000,
    });
    lens.updateProjectionMatrix();
    show(lens.position);
    renderer.setRenderTarget(seen);
    renderer.render(scene, lens);
    given.toRay.value.multiplyMatrices(lens.projectionMatrix, lens.matrixWorldInverse);
    given.share.value.set(...share);
    given.slack.value = 0.12 / 8000;
    sum.viewport.set(x, z, w, h);
    sum.scissor.set(x, z, w, h);
    sum.scissorTest = true;
    renderer.setRenderTarget(sum);
    renderer.autoClear = false;
    renderer.render(count, flat);
    renderer.autoClear = true;
    gl.finish();
  }
  let level = 0;
  // the mean height of the road near a square. a square far from the road needs no light.
  function near(x, z, w, h) {
    const cx = (x + w / 2) / metre.x + west,
      cz = (z + h / 2) / metre.z + north;
    let best = Infinity;
    for (const p of track.points) {
      const d = Math.hypot(
        Math.max(0, Math.abs(p.x - cx) - w / 2 / metre.x),
        Math.max(0, Math.abs(p.z - cz) - h / 2 / metre.z),
      );
      if (d < best) [best, level] = [d, p.y];
    }
    return best < 150;
  }
  renderer.setRenderTarget(sum);
  renderer.clear();
  let pictures = 0;
  const start = performance.now();
  const golden = Math.PI * (3 - Math.sqrt(5));
  function squares(side, rays, each) {
    for (let z = 0; z < height; z += side) {
      for (let x = 0; x < width; x += side) {
        const w = Math.min(side, width - x),
          h = Math.min(side, height - z);
        if (!near(x, z, w, h)) continue;
        for (let i = 0; i < rays; i++, pictures++) look(each(i), x, z, w, h, each.share);
      }
    }
  }
  const ray = new T.Vector3(),
    a = new T.Vector3(),
    b = new T.Vector3();
  a.crossVectors(sun, new T.Vector3(0, 1, 0)).normalize();
  b.crossVectors(sun, a);
  const discs = 4;
  const disc = (i) => {
    const r = 0.0047 * Math.sqrt((i + 0.5) / discs),
      turn = i * golden;
    return ray
      .copy(sun)
      .addScaledVector(a, r * Math.cos(turn))
      .addScaledVector(b, r * Math.sin(turn))
      .normalize();
  };
  disc.share = [1 / discs, 0, 0, 0];
  squares(256, discs, disc);
  const sky = 64;
  const over = (i) => {
    const r = Math.sqrt((i + 0.5) / sky),
      turn = i * golden;
    return ray.set(r * Math.cos(turn), Math.sqrt(1 - r * r), r * Math.sin(turn));
  };
  over.share = [0, 1 / sky, 0, 0];
  squares(1024, sky, over);
  const data = new Float32Array(width * height * 4);
  renderer.readRenderTargetPixels(sum, 0, 0, width, height, data);
  if (gl.isContextLost()) throw Error("lost the rendering context");
  const bytes = new Uint8Array(width * height * 2);
  for (let i = 0; i < width * height * 2; i++)
    bytes[i] = Math.round(255 * Math.min(1, data[(i >> 1) * 4 + (i & 1)]));
  let text = "";
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  const seconds = Math.round((performance.now() - start) / 100) / 10;
  const line = track.points.map(({ x, z, half }, i) => [
    (x - west) * metre.x,
    (z - north) * metre.z,
    half * metre.x,
    i * track.step > tunnel[0] && i * track.step < tunnel[1],
  ]);
  return { text: btoa(text), width, height, metre: metre.x, line, pictures, seconds };
}

// the mean of a square around each texel, twice, which is close to round.
function blur(from, width, height, r) {
  let last = from;
  for (const [size, lines, next, line] of [
    [width, height, 1, width],
    [height, width, width, 1],
    [width, height, 1, width],
    [height, width, width, 1],
  ]) {
    const to = new Float32Array(from.length);
    for (let k = 0; k < lines; k++) {
      const at = (i) => k * line + Math.max(0, Math.min(size - 1, i)) * next;
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += last[at(i)];
      for (let i = 0; i < size; i++) {
        to[at(i)] = sum / (2 * r + 1);
        sum += last[at(i + r + 1)] - last[at(i - r)];
      }
    }
    last = to;
  }
  return last;
}

// single leaves far from the road only cost bytes, and the land beyond the picture lies in the sun.
function finish({ text, width, height, metre, line }) {
  const bytes = Buffer.from(text, "base64"),
    light = Float32Array.from(
      { length: width * height },
      (_, i) => (0.7 * bytes[i * 2] + 0.3 * bytes[i * 2 + 1]) / 255,
    ),
    soft = blur(light, width, height, 2),
    softer = blur(light, width, height, 5),
    image = new PNG({ width, height }),
    cell = 8;
  const mix = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));
  for (let v = 0; v < height; v += cell)
    for (let u = 0; u < width; u += cell) {
      let away = Infinity,
        lamps = false;
      for (const [x, z, half, inside] of line) {
        const far = Math.hypot(u + cell / 2 - x, v + cell / 2 - z) - half;
        if (far < away) [away, lamps] = [far, inside];
      }
      away /= metre;
      for (let j = v; j < Math.min(height, v + cell); j++)
        for (let i = u; i < Math.min(width, u + cell); i++) {
          const k = j * width + i;
          let c = mix(light[k], soft[k], (away - 30) / 15);
          c = mix(c, softer[k], (away - 60) / 30);
          c = mix(c, 1, (away - 110) / 30);
          // the lamps of a tunnel give as much light as a third of the sky.
          if (lamps && away < 4) c = Math.max(c, 0.3 * 0.36);
          image.data.fill(Math.round(255 * Math.sqrt(c)), k * 4, k * 4 + 3);
          image.data[k * 4 + 3] = 255;
        }
    }
  return PNG.sync.write(image);
}

const browser = await chromium.launch({ channel: "chromium", headless: true });
const folder = mkdtempSync(join(tmpdir(), "shade-"));
try {
  for (const key of process.argv.length > 2 ? process.argv.slice(2) : ["spa", "spielberg"]) {
    const page = await browser.newPage();
    page.on("console", (m) => m.type() === "error" && console.error(m.text().slice(0, 900)));
    await page.route("**/*", (route) => {
      const { origin, pathname } = new URL(route.request().url());
      if (origin !== "https://race.invalid" || !pathname.startsWith("/deck/")) return route.abort();
      // the shade that is made here may not be there yet. any other picture stands in for it.
      return route.fulfill({ path: join(deck, pathname.slice(6).replace(/\w+-shade/, "lawn")) });
    });
    await page.goto("https://race.invalid/deck/credits.txt");
    const plain = await page.evaluate(bake, { key });
    const file = join(folder, key + ".png"),
      out = join(deck, "circuits", key + "-shade.webp");
    writeFileSync(file, finish(plain));
    execFileSync("cwebp", ["-quiet", "-m", "6", "-q", "55", file, "-o", out]);
    const { width, height, pictures, seconds } = plain;
    console.log(
      `${key} ${width} x ${height}, ${pictures} pictures in ${seconds} s, ${statSync(out).size >> 10} KB`,
    );
    await page.close();
  }
} finally {
  await browser.close();
  rmSync(folder, { recursive: true });
}
