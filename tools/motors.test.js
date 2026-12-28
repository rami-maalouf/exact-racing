import { afterAll, expect, test } from "bun:test";
import { PNG } from "pngjs";
import * as T from "../deck/three.js";
import { carLoader, motor } from "../deck/vector.js";
import { placeCars } from "../deck/drive.js";
import { roadContact } from "../deck/ground.js";
import { circuits, position, surveyed } from "../deck/track.js";
import { circuitLight } from "../deck/car-light.js";
import { prepareFilm } from "../deck/film.js";
import { ghostVehicle } from "../deck/ghost.js";
import { roadCars, selectedCar, vehicle, vehicleId } from "../deck/models.js";
import { chaseArm, chaseLens } from "../deck/chase.js";

await Promise.all(circuits.map(({ key }) => surveyed(key)));

// bun has no browser bitmap decoder. read the embedded image headers so
// the gltf loader keeps the maps instead of silently dropping each one.
if (!globalThis.createImageBitmap && Bun.Image) {
  globalThis.createImageBitmap = (blob) => new Bun.Image(blob).metadata();
  afterAll(() => { delete globalThis.createImageBitmap; });
}
const loader = carLoader();
const dye = {
  body: new T.MeshStandardMaterial(),
  side: [new T.MeshStandardMaterial(), new T.MeshStandardMaterial()],
};
const glb = (name) => Bun.file(new URL("../deck/" + name + ".glb", import.meta.url));

for (const [name, wheelbase, budget] of [
  ["formula", 3.42, 36000],
  ["vector-gt", 2.72, 54000],
]) {
  test(name + " shares buffers, keeps brakes upright and rolls on its actual axles", async () => {
    const open = name === "formula";
    const file = glb(name);
    expect(file.size).toBeLessThan(open ? 525_000 : 750_000);
    const { scene, parser } = await loader.parseAsync(await file.arrayBuffer(), "");
    expect(parser.json.extensionsRequired).toContain("EXT_meshopt_compression");
    let triangles = 0;
    scene.traverse((object) => {
      if (!object.isMesh) return;
      const { index, attributes } = object.geometry;
      triangles += index.count / 3;
      if (
        !attributes.position.array.every(Number.isFinite) ||
        !attributes.normal.array.every(Number.isFinite)
      ) {
        throw new Error("non-finite attribute on " + object.name);
      }
      if (!attributes.color) throw new Error("missing vertex finish on " + object.name);
      expect(object.material.map).toBeNull();
    });
    expect(triangles).toBeLessThan(budget);
    const car = motor(scene, null, dye);
    const other = motor(scene, null, dye);
    expect(car.body.getObjectByName("Paint").geometry).toBe(other.body.getObjectByName("Paint").geometry);
    expect(car.paint).not.toBe(other.paint);
    expect(car.lights).not.toBe(other.lights);
    expect(car.paint.clearcoat).toBeGreaterThan(0.6);
    expect(car.lights.emissive.r).toBeGreaterThan(car.lights.emissive.g * 10);
    expect(car.body.getObjectByName("Ink").material).toBe(dye.body);
    expect(car.wheels[2].position.z - car.wheels[0].position.z).toBeCloseTo(wheelbase, 4);
    const { track, widths } = car.body.userData;
    const rubber = (wheel) => wheel.userData.hub.children.find((o) => o.material.name === "Rubber");
    const compound = rubber(car.wheels[0]).material.map;
    expect(car.body.userData.slicks).toBe(open);
    expect(compound.isDataTexture).toBe(true);
    expect(compound.image.data.length).toBeLessThanOrEqual(256 * 1024);
    expect(rubber(other.wheels[2]).material.map).toBe(compound);
    for (const [i, pivot] of car.wheels.entries()) {
      const side = i % 2,
        axle = Math.floor(i / 2);
      expect(pivot.name.endsWith(side ? "L" : "R")).toBe(true);
      expect(pivot.position.x).toBeCloseTo(track[axle] * (side ? 1 : -1), 5);
      expect(pivot.position.y).toBeCloseTo(car.radius, 5);
      const { geometry: tyre, material } = rubber(pivot);
      expect(tyre).toBe(rubber(car.wheels[i ^ 1]).geometry);
      expect(material.map).toBe(compound);
      const { uv } = tyre.attributes;
      let maxStep = 0;
      for (let j = 0; j < tyre.index.count; j += 3) {
        const row = [j, j + 1, j + 2].map((k) => uv.getY(tyre.index.getX(k)));
        maxStep = Math.max(maxStep, Math.max(...row) - Math.min(...row));
      }
      expect(maxStep).toBeGreaterThan(0);
      expect(maxStep).toBeLessThan(0.03);
      expect(tyre.boundingBox.max.x - tyre.boundingBox.min.x).toBeCloseTo(widths[axle], 4);
      const { position } = tyre.attributes;
      const bounds = new T.Box3().setFromBufferAttribute(position);
      expect(Math.abs(bounds.min.y + car.radius)).toBeLessThan(0.000016);
      const { hub } = pivot.userData;
      const pad = pivot.children.find((o) => o.material?.name === "Calliper");
      if (open) {
        expect(hub.children.some((o) => o.material === dye.side[side])).toBe(true);
      } else {
        expect(pad?.parent).toBe(pivot);
      }
      pivot.rotation.y = axle ? 0.26 : 0;
      hub.rotation.x = 1.4;
      expect(pad?.rotation.x ?? 0).toBeCloseTo(0, 7);
      expect(other.wheels[i].userData.hub.rotation.x).toBe(0);
    }
    car.distance(53);
    expect(car.far.visible).toBe(true);
    expect(car.wheels[0].visible).toBe(false);
    expect(other.wheels[0].visible).toBe(true);
    car.distance(47);
    expect(car.far.visible).toBe(true);
    // far away, one shape stands for all dark parts, the glass and the tyres.
    const parts = car.body.children.filter((part) => part.visible).map((part) => part.name);
    expect(parts.sort()).toEqual(open ? ["Brakelight", "Paint"] : ["Brakelight", "Headlight", "Paint"]);
    expect(car.far.geometry).toBe(other.far.geometry);
    const size = (o) => new T.Box3().setFromBufferAttribute(o.geometry.attributes.position).getSize(new T.Vector3());
    expect(size(car.far).z).toBeCloseTo(new T.Box3().setFromObject(car.body, true).getSize(new T.Vector3()).z, 0);
    car.distance(43);
    expect(car.far.visible).toBe(false);
    expect(car.wheels.every((o) => o.visible)).toBe(true);
    const ghost = ghostVehicle(car, open);
    ghost.update({ ax: -3, ay: 5, wheel: 0.12, brake: 1 }, 0.8);
    expect(ghost.root.children).toHaveLength(5);
    for (const [i, part] of ghost.root.children.entries()) {
      const [mask, skin] = part.children;
      expect(mask.geometry.index.count).toBeGreaterThan(100);
      expect(mask.geometry).toBe(skin.geometry);
      if (i > 0) expect(part.scale.x).toBe(car.wheels[i - 1].scale.x);
    }
  });
}

test("formula sponsor panels stay on their own side and clear of the nose and halo strips", async () => {
  const { scene } = await loader.parseAsync(await glb("formula").arrayBuffer(), "");
  const paint = scene.getObjectByName("Paint");
  paint.updateWorldMatrix(true, false);
  for (const side of [-1, 1]) {
    const project = (origin, direction) => {
      const [hit] = new T.Raycaster(origin, direction).intersectObject(paint);
      const { x, y } = hit.uv;
      return [Math.round(1024 * x - 16), Math.round(512 * y - 20 - (side > 0 ? 256 : 0))];
    };
    const profile = (u, v) => project(
      new T.Vector3(2 * side, (214 - v) / 191.5, (u - 462.5) / 191.5),
      new T.Vector3(-side, 0, 0),
    );
    // intake, engine cover, wings, lower edge of the sidepod and nose flank.
    for (const [u, v] of [[410, 32], [267, 112], [639, 116], [394, 160], [663, 105]]) {
      expect(profile(u, v)).toEqual([u, v]);
    }
    expect(profile(515, 48)).toEqual([725, -6]);
    const nose = project(new T.Vector3(side * 0.05, 2, 2.35), new T.Vector3(0, -1, 0));
    expect(nose).toEqual([913, 55 + 5 * side]);
  }
});

test("a lapping driver gets full detail beside a player in another grid slot", async () => {
  const { scene } = await loader.parseAsync(await glb("formula").arrayBuffer(), "");
  const fleet = [0, 1].map(() => {
    const rig = motor(scene, null, dye);
    return {
      root: new T.Group(),
      rig,
      offset: -0.196,
      wear() {},
      update: (_, dt, distance) => rig.distance(distance),
    };
  });
  for (const track of circuits) {
    const player = { slot: 1, s: -15, h: 0, offset: 2 };
    const rival = { slot: 0, s: 98, h: 0, offset: -2 };
    const state = { cars: [player, rival] };
    expect(placeCars(fleet, state, 0, track)).toBe(fleet[1]);
    expect(fleet[0].rig.far.visible).toBe(true);
    rival.s = track.length - 10;
    placeCars(fleet, state, 0, track);
    expect(fleet[0].root.visible).toBe(true);
    expect(fleet[0].rig.far.visible).toBe(false);
    expect(fleet[0].rig.body.getObjectByName("Cockpit").visible).toBe(true);
    expect(fleet[0].rig.body.getObjectByName("Ink").visible).toBe(true);
    expect(fleet[0].rig.wheels.every((wheel) => wheel.visible)).toBe(true);
    rival.finish = -1;
    placeCars(fleet, state, 0, track);
    expect(fleet[0].root.visible).toBe(false);
  }
});

test("only the local car disappears in the close rear views, even from a later grid slot", () => {
  const fleet = [0, 1].map(() => ({ root: new T.Group(), offset: 0, wear() {}, update() {} }));
  const state = { online: true, cars: [{ slot: 1, s: 15, h: 0, offset: 0 }, { slot: 0, s: 9, h: 0, offset: 0 }] };
  for (const camera of ["nose", "cockpit", "chase"]) {
    for (const behind of [true, false]) {
      placeCars(fleet, state, 0, circuits[0], { camera, behind });
      expect(fleet[0].root.visible).toBe(true);
      expect(fleet[1].root.visible).toBe(!behind || camera === "chase");
    }
  }
});

test("both sets of front wishbones and rods enter the painted Formula nose", async () => {
  const { scene } = await loader.parseAsync(await glb("formula").arrayBuffer(), "");
  const { axles, track, radius } = scene.getObjectByName("Chassis").userData;
  const paint = scene.getObjectByName("Paint");
  const {
    index,
    attributes: { position },
  } = scene.getObjectByName("Trim").geometry;
  const ends = new Set();
  // find the inboard ends of triangles spanning from an upright to the nose.
  // collect the whole section, since one edge of a flat arm can protrude.
  for (let i = 0; i < index.count; i += 3) {
    const face = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (
      !face.some(
        (j) =>
          Math.abs(position.getX(j)) > track[1] - 0.27 &&
          Math.abs(position.getZ(j) - axles[1]) < 0.1 &&
          Math.abs(position.getY(j) - radius) < 0.18,
      )
    )
      continue;
    for (const j of face) if (Math.abs(position.getX(j)) < 0.27) ends.add(j);
  }
  const ray = new T.Raycaster();
  const counts = [0, 0];
  for (const i of ends) {
    const x = position.getX(i);
    const sign = Math.sign(x);
    ray.ray.origin.set(sign, position.getY(i), position.getZ(i));
    ray.ray.direction.set(-sign, 0, 0);
    const hit = ray.intersectObject(paint, false)[0];
    expect(hit).toBeDefined();
    expect(sign * (hit.point.x - x)).toBeGreaterThan(0.01);
    counts[Number(x > 0)]++;
  }
  // four arms, one pushrod and a steering link on each side.
  for (const n of counts) expect(n).toBeGreaterThanOrEqual(6 * 8);
});

test("new events default to Formula while older ghosts retain their chassis", () => {
  expect(selectedCar(null)).toBe("formula");
  for (const invalid of ["gt", "vector", "constructor", "__proto__", ""]) expect(selectedCar(invalid)).toBe("formula");
  for (const [i, id] of [
    "vector", "formula", "gt3", "touring", "m3", "g63", "mcqueen",
    "jackson-storm", "cruz-ramirez", "snot-rod", "dj", "shu-todoroki",
    "bobby-swift", "tow-mater", "doc-hudson", "sally", "sarge", "fillmore",
    "guido", "larry-rv", "leak-less-52", "rpm-64",
  ].entries()) {
    expect(vehicle(id).index).toBe(i);
    if (id !== "vector") expect(selectedCar(id)).toBe(id);
    expect(vehicleId({ model: id, formula: id === "formula" })).toBe(id);
  }
  expect(vehicleId({ formula: false })).toBe("vector");
  expect(vehicleId({ formula: true })).toBe("formula");
});

test("the road cars fit their contact geometry, sharing compressed shells where procedural", async () => {
  const bodies = new Map();
  const ghosts = new Map();
  const light = circuitLight();
  let total = 0;
  for (const car of roadCars) {
    // the film cars are licensed fan models with painted textures, not
    // procedural shells. they answer to the same rig contract.
    const textured = !["gt3", "touring", "m3", "g63"].includes(car.id);
    if (!bodies.has(car.asset)) {
      const file = glb(car.asset);
      // a licensed film car still has to be kind to a connection.
      expect(file.size).toBeLessThan(textured ? 8_000_000 : 750_000);
      total += file.size;
      const { scene, parser } = await loader.parseAsync(await file.arrayBuffer(), "");
      expect(parser.json.extensionsRequired).toContain("EXT_meshopt_compression");
      let faces = 0;
      scene.traverse((node) => {
        if (!node.isMesh) return;
        faces += node.geometry.index.count / 3;
        expect(node.geometry.attributes.position.array.every(Number.isFinite)).toBe(true);
        if (!textured) expect(node.material.map).toBeNull();
      });
      expect(faces).toBeLessThan(textured ? 340000 : 55000);
      bodies.set(car.asset, scene);
    }
    const source = bodies.get(car.asset);
    const rig = motor(source);
    const { wheels, body, radius } = rig;
    body.traverse(light.coat);
    const glass = body.getObjectByName("Glass")?.material;
    if (glass) {
      expect(glass.depthWrite).toBe(true);
      const rival = motor(source);
      rival.body.traverse(light.coat);
      // a second rig shares the glass and must not expose the line through the first.
      expect(glass.depthWrite).toBe(true);
    }
    expect(body.getObjectByName("Paint").geometry).toBe(source.getObjectByName("Paint").geometry);
    expect(wheels[2].position.z - wheels[0].position.z).toBeCloseTo(car.axle, 4);
    for (const wheel of wheels) expect(wheel.position.y).toBeCloseTo(radius, 4);
    const [rear, front] = body.userData.track;
    expect((rear + front) / 2).toBeCloseTo(car.halfTrack, 2);
    const size = new T.Box3().setFromObject(body, true).getSize(new T.Vector3());
    expect(Math.abs(size.z / 2 - car.halfLength)).toBeLessThan(0.04);
    if (rig.wing) rig.wing.visible = car.id !== "touring";
    const ghost = ghostVehicle(rig, false);
    const skin = ghost.root.children[0].children[1];
    ghosts.set(car.id, skin.geometry.index.count);
    expect(ghost.root.children).toHaveLength(5);
    // the low-poly warehouse characters ghost leaner than the scanned cars.
    expect(ghosts.get(car.id)).toBeGreaterThan(textured ? 1000 : 10000);
    if (textured) {
      prepareFilm(source, car.id);
      const dressed = motor(source);
      const shape = dressed.body.userData.preview;
      const lens = chaseLens(car.id, 0, 16 / 9, true, shape);
      expect(lens.eye).toBeGreaterThan(shape.height);
      expect(dressed.lights).toBeTruthy();
      for (const wheel of dressed.wheels) {
        // an off-centre tyre can sit perfectly on the road until it turns.
        const { hub } = wheel.userData;
        const tread = hub.children.filter((mesh) => mesh.material.name === "Rubber");
        const box = new T.Box3();
        for (let step = 0; step < 17; step++) {
          hub.rotation.x = (step * 2 * Math.PI) / 17;
          wheel.updateMatrixWorld(true);
          box.makeEmpty();
          for (const part of tread) box.expandByObject(part, true);
          expect(Math.abs(box.min.y), car.id + " " + wheel.name).toBeLessThan(0.006);
          expect(box.max.x - box.min.x).toBeGreaterThan(0.05);
        }
        hub.rotation.x = 0;
      }
      expect(ghostVehicle(dressed, false).root.children).toHaveLength(5);
    }
  }
  expect(bodies.size).toBe(19);
  expect(total).toBeLessThan(24_000_000);
  expect(ghosts.get("gt3")).toBeGreaterThan(ghosts.get("touring"));
});

test("mcqueen's tyre shader sees hub coordinates and a separate rolling surface", async () => {
  const { scene } = await loader.parseAsync(await glb("lightning-mcqueen").arrayBuffer(), "");
  prepareFilm(scene, "mcqueen");
  const { wheels, body, radius, far } = motor(scene);
  const { widths, track } = body.userData;
  const identity = new T.Matrix4();
  for (const [i, wheel] of wheels.entries()) {
    const parts = wheel.userData.hub.children;
    const opposite = wheels[i ^ 1].userData.hub.children;
    // the pressure shader spins the raw position before the mesh transform.
    // a world-space bounding box alone cannot catch an offset in these buffers.
    for (const [j, mesh] of parts.entries()) {
      mesh.updateMatrix();
      expect(mesh.matrix.equals(identity), mesh.name).toBe(true);
      expect(mesh.geometry).toBe(opposite[j].geometry);
      const p = mesh.geometry.attributes.position;
      let outer = 0;
      for (let k = 0; k < p.count; k++) outer = Math.max(outer, Math.hypot(p.getY(k), p.getZ(k)));
      expect(outer).toBeLessThan(radius + 0.001);
    }
    const band = parts.find((mesh) => mesh.material.name === "Tread");
    expect(band.material.map.isDataTexture).toBe(true);
    expect(band.geometry.attributes.uv.count).toBe(band.geometry.attributes.position.count);
    const sidewall = parts.find((mesh) => mesh.material.name === "Rubber");
    expect(sidewall.material.map).toBeTruthy();
    expect(sidewall.material.map).not.toBe(band.material.map);
    const box = new T.Box3().setFromObject(band, true);
    expect(box.max.y - box.min.y).toBeCloseTo(2 * radius, 3);
  }
  const farBox = new T.Box3().setFromObject(far, true);
  expect(farBox.max.x).toBeCloseTo(track[0] + widths[0] / 2, 4);
});

test("the truck windscreen keeps both decals with clear glass between them", async () => {
  const { scene, parser } = await loader.parseAsync(await glb("tow-mater").arrayBuffer(), "");
  prepareFilm(scene, "tow-mater");
  const { body } = motor(scene);
  const panel = body.getObjectsByProperty("isMesh", true).find((m) => m.material.name === "mater eyes");
  expect(panel.material.transparent).toBe(true);
  expect(panel.material.map).toBeTruthy();
  const { materials, textures, images } = parser.json;
  const eyes = materials.find((m) => m.name === "mater eyes");
  const { index } = eyes.pbrMetallicRoughness.baseColorTexture;
  const image = images[textures[index].source];
  expect(image.mimeType).toBe("image/png");
  const png = PNG.sync.read(Buffer.from(await parser.getDependency("bufferView", image.bufferView)));
  const alpha = (u, v) => png.data[(Math.floor(png.height * v) * png.width + Math.floor(png.width * u)) * 4 + 3];
  expect(alpha(0.25, 0.5)).toBe(255);
  expect(alpha(0.75, 0.5)).toBe(255);
  expect(alpha(0.5, 0.5)).toBe(0);
  expect(alpha(0.01, 0.01)).toBe(0);
});

test("wheel replacement keeps the bonnet and centres both sides of the truck over the axles", async () => {
  for (const id of ["dj", "tow-mater", "sally", "snot-rod"]) {
    const { scene } = await loader.parseAsync(await glb(id).arrayBuffer(), "");
    prepareFilm(scene, id);
    const { body, wheels } = motor(scene);
    body.updateMatrixWorld(true);
    const ray = new T.Raycaster();
    if (id === "dj") {
      expect(body.children.length).toBeLessThan(15);
      for (const x of [-0.3, 0.3]) {
        ray.set(new T.Vector3(x, 2, 1.3), new T.Vector3(0, -1, 0));
        const hit = ray.intersectObject(body.getObjectByName("Paint"))[0];
        expect(hit?.point.y).toBeGreaterThan(0.8);
      }
    }
    if (id === "tow-mater") {
      const clearance = wheels.map(({ position: p }) => {
        ray.set(new T.Vector3(Math.sign(p.x) * 0.85, p.y, p.z), new T.Vector3(0, 1, 0));
        // cast past the axle housing to the underside of the arch.
        ray.near = 0.75 * p.y;
        return ray.intersectObject(body)[0].distance - p.y;
      });
      for (const i of [0, 2]) {
        expect(clearance[i]).toBeGreaterThan(0);
        expect(Math.abs(clearance[i] - clearance[i + 1])).toBeLessThan(0.01);
      }
    }
    if (id === "sally" || id === "snot-rod") {
      expect(body.children.some((part) => ["SALLY1", "[Color_009]", "Tires"].includes(part.material?.name))).toBe(false);
    }
  }
});

// cast from the same directions as the rotating garage camera. a correct
// texture or mesh can still be invisible behind an opaque body panel.
async function garageViews(id) {
  const { scene } = await loader.parseAsync(await glb(id).arrayBuffer(), "");
  prepareFilm(scene, id);
  const { body } = motor(scene);
  body.updateMatrixWorld(true);
  function first(x, y, z, dx, dz) {
    const ray = new T.Raycaster(new T.Vector3(x, y, z), new T.Vector3(dx, 0, dz));
    return ray.intersectObject(body)[0];
  }
  return {
    front: (x, y) => first(x, y, 5, 0, -1).object,
    side: (sign, y, z) => first(sign * 3, y, z, -sign, 0),
  };
}

test("both windscreen decals sit in front of the prototype body", async () => {
  const { front } = await garageViews("shu-todoroki");
  for (const x of [-0.1, 0.1]) {
    const decal = front(x, 0.77);
    expect(decal.material.name).toBe("eye_brown");
    expect(decal.material.map).toBeTruthy();
  }
});

test("wheel wells block the track and the lift has two solid sides and no stationary hubcaps", async () => {
  for (const [id, samples] of [
    ["sarge", [[1.07, -1.15], [1.08, 1.3]]],
    ["larry-rv", [[0.87, -1.345], [1.09, 2.14]]],
    ["guido", [[0.083, -0.57], [0.083, 0.21]]],
  ]) {
    const { side } = await garageViews(id);
    for (const sign of [-1, 1]) {
      for (const [y, z] of samples) {
        const hit = side(sign, y, z);
        expect(hit.object.name).toBe("WheelWells");
        expect(hit.point.x * sign).toBeGreaterThan(0);
      }
      if (id === "guido") {
        for (const [y, z] of [[0.35, 0.18], [0.315, -0.53]]) {
          expect(side(sign, y, z).point.x * sign).toBeGreaterThan(0.08);
        }
      }
    }
  }
});

test("the outer panes write depth and the new lamp lenses are clear of the body", async () => {
  for (const [id, y, z, lamps] of [
    ["doc-hudson", 1.2, 0.4, [[-0.662, 0.83], [0.67, 0.829]]],
    ["fillmore", 1.58, 0.07, [[-0.645, 0.815], [0.643, 0.814], [-0.717, 1.106], [0.715, 1.105]]],
    ["larry-rv", 2.2, -1.2, []],
    ["leak-less-52", 1.32, -0.21, []],
  ]) {
    const { side, front } = await garageViews(id);
    for (const sign of [-1, 1]) {
      const pane = side(sign, y, z).object;
      if (lamps.length) expect(pane.name).toBe("SideGlass");
      expect(pane.material.depthWrite).toBe(true);
      expect(pane.material.color.b).toBeGreaterThan(pane.material.color.r);
    }
    for (const [x, y] of lamps) expect(front(x, y).name).toBe("Fittings");
  }
});

test("the lift wear plates sit on the forks and the camper lights face outward", async () => {
  const { scene } = await loader.parseAsync(await glb("guido").arrayBuffer(), "");
  prepareFilm(scene, "guido");
  const { body } = motor(scene);
  body.updateMatrixWorld(true);
  const camper = await garageViews("larry-rv");
  for (const sign of [-1, 1]) {
    const ray = new T.Raycaster(new T.Vector3(sign * 0.249, 1, 0.54), new T.Vector3(0, -1, 0));
    const [plate, fork] = ray.intersectObject(body);
    expect(plate.object.name).toBe("Fittings");
    expect(fork.point.y).toBeGreaterThan(plate.point.y - 0.013);
    expect(camper.front(-0.039 + sign * 0.636, 1.273).name).toBe("Fittings");
  }
});

test("the race cars have paired lamp housings, raised shoulders and tapered cabins", async () => {
  for (const [id, x, y] of [["leak-less-52", 0.75, 0.97], ["cruz-ramirez", 0.69, 0.908]]) {
    const { front, side } = await garageViews(id);
    for (const sign of [-1, 1]) {
      expect(front(sign * x, y).name).toBe("Fittings");
      const door = side(sign, 0.69, 0.13).point.x * sign;
      const window = side(sign, 1.393, 0.13).point.x * sign;
      expect(door - window).toBeGreaterThan(0.071);
    }
  }
});

test("the stock car enamel faces out along the rear glass and across the rest of the shell", async () => {
  const { scene } = await loader.parseAsync(await glb("leak-less-52").arrayBuffer(), "");
  prepareFilm(scene, "leak-less-52");
  const { index, attributes: { position, normal } } = motor(scene).body.getObjectByName("Paint").geometry;
  const triangle = new T.Triangle(), face = new T.Vector3(), smooth = new T.Vector3(), vertex = new T.Vector3();
  let reversed = 0;
  for (let i = 0; i < index.count; i += 3) {
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    triangle.setFromAttributeAndIndices(position, ...corners).getNormal(face);
    smooth.setScalar(0);
    for (const j of corners) smooth.add(vertex.fromBufferAttribute(normal, j));
    if (face.dot(smooth) < 0) reversed++;
  }
  expect(reversed).toBe(0);
});

test("the fastback has rear quarter glass and the van sits square over both wheel tracks", async () => {
  const classic = await garageViews("doc-hudson");
  for (const sign of [-1, 1]) {
    expect(classic.side(sign, 1.2, -0.75).object.name).toBe("SideGlass");
  }
  const { scene } = await loader.parseAsync(await glb("fillmore").arrayBuffer(), "");
  prepareFilm(scene, "fillmore");
  const { body } = motor(scene);
  const lights = new T.Box3().setFromObject(body.getObjectByName("Brakelight"), true);
  expect(Math.abs(lights.getCenter(new T.Vector3()).x)).toBeLessThan(0.01);
  expect(body.getObjectByName("Livery").geometry.attributes.color.count).toBeGreaterThan(0);
  expect(body.children.length).toBeLessThan(14);
});

test("rolled fenders and inset cab windows clear the original side panels on both sides", async () => {
  for (const [id, samples] of [
    ["sarge", [[1.75, -0.1], [1.32, 1.4], [1.27, -0.9]]],
    ["larry-rv", [[1.34, 2.14], [0.96, -1.34]]],
  ]) {
    const { side } = await garageViews(id);
    for (const sign of [-1, 1]) {
      for (const [y, z] of samples) expect(side(sign, y, z).object.name).toBe("Fittings");
    }
  }
});

test("decal filtering follows the painted panels without changing the other cars", async () => {
  const light = circuitLight();
  for (const id of ["leak-less-52", "cruz-ramirez", "fillmore", "sarge", "larry-rv", "guido", "shu-todoroki", "tow-mater"]) {
    const { scene } = await loader.parseAsync(await glb(id).arrayBuffer(), "");
    prepareFilm(scene, id);
    const { body, paint } = motor(scene);
    body.traverse(light.coat);
    const decals = body.children.filter((part) => part.material?.defines?.LIVERY !== undefined);
    expect(decals.length > 0).toBe(!["guido", "shu-todoroki", "tow-mater"].includes(id));
    expect(paint.defines.ENAMEL !== undefined).toBe(id === "leak-less-52");
    for (const { material } of decals) {
      expect(material.map.minFilter).toBe(T.LinearMipmapLinearFilter);
      expect(material.map.generateMipmaps).toBe(true);
    }
  }
});

test("rounded body panels retain their decals, share buffers and fit the grid budget", async () => {
  for (const id of [
    "sally", "doc-hudson", "cruz-ramirez", "leak-less-52", "rpm-64", "sarge", "larry-rv", "fillmore",
  ]) {
    const { scene } = await loader.parseAsync(await glb(id).arrayBuffer(), "");
    prepareFilm(scene, id);
    const { body, wheels } = motor(scene);
    const rival = motor(scene).body;
    let triangles = 0;
    body.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const { attributes, index } = mesh.geometry;
      expect(attributes.position.array.every(Number.isFinite)).toBe(true);
      expect(attributes.normal.array.every(Number.isFinite)).toBe(true);
      expect(index.array.every((i) => i < attributes.position.count)).toBe(true);
      if (mesh.material.map?.image.width > 4) expect(attributes.uv.count).toBe(attributes.position.count);
      triangles += index.count / 3;
    });
    expect(triangles).toBeLessThan(32000);
    if (id === "cruz-ramirez") {
      const paint = body.getObjectByName("Paint");
      paint.updateWorldMatrix(true, false);
      const ray = new T.Raycaster();
      for (const { position } of wheels) {
        for (let i = -8; i <= 8; i++) {
          const angle = i * Math.PI / 18;
          ray.set(position, new T.Vector3(0, Math.cos(angle), Math.sin(angle)));
          const gap = ray.intersectObject(paint, false)[0].distance - position.y;
          expect(Math.abs(gap - 0.042)).toBeLessThan(0.006);
        }
      }
    }
    for (const name of ["Paint", "Brakelight", "Fittings"]) {
      if (name === "Fittings" && id === "rpm-64") continue;
      expect(body.getObjectByName(name).geometry).toBe(rival.getObjectByName(name).geometry);
    }
    if (id === "sally") {
      const paint = body.getObjectByName("Paint").geometry;
      expect(paint.boundingBox.max.x).toBeGreaterThan(0.82);
    }
  }
});

test("painted cars light only the lamps their own skin carries", async () => {
  const bare = [];
  for (const car of roadCars.filter((c) => !["gt3", "touring", "m3", "g63"].includes(c.id))) {
    const { scene } = await loader.parseAsync(await glb(car.asset).arrayBuffer(), "");
    const rig = motor(scene);
    const lamp = rig.body.getObjectByName("Brakelight");
    if (!lamp) {
      expect(rig.lights).toBeNull();
      bare.push(car.id);
      continue;
    }
    expect(rig.body.userData.lens).toBeGreaterThan(0);
    // every lens point lies on the body it was cut from. a panel would not.
    const skin = [];
    rig.body.updateWorldMatrix(true, true);
    rig.body.traverse((o) => {
      if (!o.isMesh || o === lamp) return;
      const part = new T.Mesh(o.geometry, new T.MeshBasicMaterial({ side: T.DoubleSide }));
      part.matrixWorld.copy(o.matrixWorld);
      skin.push(part);
    });
    const { position, index } = Object.assign({ index: lamp.geometry.index }, lamp.geometry.attributes);
    const ray = new T.Raycaster();
    const at = new T.Vector3(), v = new T.Vector3();
    const step = Math.max(3, Math.floor(index.count / 3 / 12) * 3);
    for (let i = 0; i < index.count; i += step) {
      at.set(0, 0, 0);
      for (let j = i; j < i + 3; j++) at.add(v.fromBufferAttribute(position, index.getX(j)));
      at.divideScalar(3).applyMatrix4(lamp.matrixWorld);
      ray.set(at.clone().setZ(at.z - 0.02), new T.Vector3(0, 0, 1));
      ray.far = 0.04;
      expect(ray.intersectObjects(skin, false).length).toBeGreaterThan(0);
    }
  }
  // their sources model no tail lamp at all, so nothing is invented.
  expect(bare.sort()).toEqual(["guido", "larry-rv"]);
});

test("the shadow surface follows the bank under both axles at La Source", () => {
  const track = circuits.find((t) => t.key === "spa");
  const offset = 6.37;
  for (const s of [375, 386, 390, 395]) {
    const p = roadContact(track, s, offset);
    const grade = p.grade / Math.sqrt(1 - p.grade ** 2);
    for (const step of [-4, -2, 2, 4]) {
      const q = position(track, s + step, offset);
      const along = (q.x - p.x) * Math.sin(p.h) - (q.z - p.z) * Math.cos(p.h);
      const across = (q.x - p.x) * Math.cos(p.h) + (q.z - p.z) * Math.sin(p.h);
      const height = p.y + across * p.bank + along * (grade + along * p.curve);
      expect(Math.abs(q.y - height)).toBeLessThan(0.004);
    }
  }
});

test("the chase lens matches city and circuit and keeps a fixed view with reduced motion", () => {
  for (const { id, city } of roadCars) {
    for (const aspect of [9 / 19, 4 / 3, 16 / 9, 21 / 9]) {
      const slow = chaseLens(id, 0, aspect);
      const fast = chaseLens(id, 75, aspect);
      if (city) {
        expect(slow).toEqual(chaseLens(city, 0, aspect));
        expect(fast).toEqual(chaseLens(city, 75, aspect));
      }
      expect(slow).toEqual(chaseLens(id, 75, aspect, true));
      expect(fast.fov - slow.fov).toBeCloseTo(6, 4);
      expect(fast.reach - slow.reach).toBeLessThan(0.3);
    }
  }
});

test("the car turns first and the chase view never swings back at corner exit", () => {
  for (const direction of [-1, 1]) {
    const arm = chaseArm();
    let pan = arm.follow(0, 0);
    // half a second on the steering, then let go and coast straight.
    for (let i = 1; i <= 90; i++) {
      const h = Math.min(i, 30) * 0.012;
      const next = arm.follow(h * direction, 1 / 60) * direction;
      expect(next).toBeGreaterThanOrEqual(pan);
      expect(next).toBeLessThanOrEqual(h);
      if (i === 30) {
        expect(h - next).toBeGreaterThan(0.03);
        expect(h - next).toBeLessThan(0.1);
      }
      pan = next;
    }
    expect(pan).toBeCloseTo(0.36, 4);
  }
});

test("a u-turn across the angle wrap has the same trailing angle at different frame rates", () => {
  function turn(hz, aspect, reduced = false) {
    const arm = chaseArm();
    let pan = arm.follow(3, 0);
    for (let i = 1; i <= 3 * hz; i++) {
      const h = 3 + Math.PI * i / (3 * hz);
      const next = arm.follow(Math.atan2(Math.sin(h), Math.cos(h)), 1 / hz, aspect, reduced);
      expect(next - pan).toBeGreaterThan(0);
      expect(next - pan).toBeLessThan(1.06 / hz);
      pan = next;
    }
    return 3 + Math.PI - pan;
  }
  const lag = turn(60, 16 / 9);
  expect(lag).toBeLessThan(0.13);
  expect(turn(60, 16 / 9, true)).toBeLessThan(lag);
  expect(turn(60, 9 / 19)).toBeLessThan(0.065);
  for (const hz of [24, 30, 90, 120, 144]) expect(turn(hz, 16 / 9)).toBeCloseTo(lag, 8);
});

test("chase holds on pause and does not carry rotation across resets or cuts", () => {
  const arm = chaseArm();
  arm.follow(0, 0);
  const pan = arm.follow(0.15, 0.05);
  expect(arm.follow(0.15, 0)).toBe(pan);
  expect(arm.follow(-2.1, 1 / 60)).toBe(-2.1);
  arm.reset();
  expect(arm.follow(-2, 0)).toBe(-2);
  for (let i = 0; i < 5; i++) {
    expect(arm.follow(-2, 1 / 60)).toBe(-2);
  }
});
