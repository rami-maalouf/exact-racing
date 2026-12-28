// make the picker from the same paint, tyres and models as the garage.
// run with bun tools/motors/thumbnails.mjs after changing a car or livery.
import { chromium } from "../../.exact/checkout/node_modules/playwright-core/index.mjs";
import { join } from "node:path";

const deck = join(import.meta.dir, "../../deck");
const browser = await chromium.launch({ channel: "chromium", headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("console", m => {
    if (m.type() === "error" || m.text().includes("GL_INVALID")) errors.push(m.text());
  });
  await page.route("http://garage.test/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/") return route.fulfill({ contentType: "text/html", body: "<!doctype html>" });
    return route.fulfill({ path: join(deck, path) });
  });
  await page.goto("http://garage.test/");
  const sheets = await page.evaluate(async () => {
    const T = await import("/three.js");
    const { constructors, selectTeam } = await import("/lineup.js");
    const { roadCars } = await import("/models.js");
    const { garage } = await import("/cars.js");
    const shop = garage({ coat() {} });
    const width = 432, height = 192;
    const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setSize(2 * width, 2 * height);
    const scene = new T.Scene();
    // overhead strip lights and a cool rim reflected in the clearcoat.
    const studio = new T.Scene();
    studio.background = new T.Color(0x7c8493);
    for (const [x, y, z, w, h, gain] of [
      [0, 5, -1, 9, 3, 3], [-5, 3, 0, 12, 0.7, 6], [5, 1, 1, 12, 1, 5], [0, 2, 6, 7, 2, 3],
    ]) {
      const panel = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial());
      panel.material.color.setScalar(gain);
      panel.position.set(x, y, z);
      panel.lookAt(0, 0, 0);
      studio.add(panel);
    }
    const reflection = new T.PMREMGenerator(renderer).fromScene(studio).texture;
    scene.add(new T.HemisphereLight(0xeef6ff, 0x9997aa, 1.25));
    for (const [x, y, z, power] of [[-4, 5, 5, 2.55], [2, 3, -5, 2.8]]) {
      const light = new T.DirectionalLight(0xffffff, power);
      light.position.set(x, y, z);
      scene.add(light);
    }
    const camera = new T.PerspectiveCamera(18, width / height, 0.1, 100);
    function photo(id) {
      const { root, update } = shop.build(id, 0);
      update({ speed: 0, brake: 0, rpm: 0, throttle: 0 }, 0, 0);
      // the track shadow darkens tarmac. the picker draws its own contact shadow.
      root.remove(root.children[0]);
      root.traverseVisible(({ material }) => {
        if (material?.name === "Paint" || material?.name === "Glass") material.envMap = reflection;
      });
      scene.add(root);
      const formula = id === "formula";
      camera.position.set(-1, formula ? 0.31 : 0.25, formula ? 0.61 : 0.82).normalize().multiplyScalar(10);
      camera.lookAt(0, 0, 0);
      camera.clearViewOffset();
      camera.updateMatrixWorld();
      root.updateMatrixWorld();
      // centre the projected silhouette, including mirrors, spoilers and tall roofs.
      const bounds = new T.Box3(), vertex = new T.Vector3();
      root.traverseVisible(mesh => {
        if (!mesh.isMesh) return;
        const pos = mesh.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          bounds.expandByPoint(vertex.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).project(camera));
        }
      });
      const centre = bounds.getCenter(vertex), size = bounds.getSize(new T.Vector3());
      const scale = Math.max(size.x, size.y) / 1.94;
      camera.setViewOffset(width, height, width * (1 + centre.x - scale) / 2,
        height * (1 - centre.y - scale) / 2, width * scale, height * scale);
      renderer.render(scene, camera);
      scene.remove(root);
      if (renderer.getContext().getError()) throw Error('failed to render ' + id);
      return renderer.domElement;
    }
    const result = {};
    for (const [name, cars] of Object.entries({
      formula: constructors, road: roadCars.filter(c => c.city), guests: roadCars.filter(c => !c.city),
    })) {
      const sheet = document.createElement("canvas");
      sheet.width = 4 * width;
      sheet.height = Math.ceil(cars.length / 4) * height;
      const ctx = sheet.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      for (const [i, car] of cars.entries()) {
        const id = car.id ?? "formula";
        if (!car.id) selectTeam(car);
        await shop.prepare(id, async () => {});
        ctx.drawImage(photo(id), i % 4 * width, Math.floor(i / 4) * height, width, height);
      }
      result[name] = sheet.toDataURL("image/webp", 0.94).split(",")[1];
    }
    renderer.dispose();
    return result;
  });
  if (errors.length) throw Error(errors.join("\n"));
  for (const [name, data] of Object.entries(sheets)) {
    const file = "garage-" + name + ".webp";
    console.log(file, await Bun.write(join(deck, file), Buffer.from(data, "base64")));
  }
} finally {
  await browser.close();
}
