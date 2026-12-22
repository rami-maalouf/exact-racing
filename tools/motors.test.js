import { expect, test } from "bun:test";
import * as T from "../deck/three.js";
import { carLoader, motor } from "../deck/vector.js";
import { ghostVehicle } from "../deck/ghost.js";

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
    expect(car.tyres.visible).toBe(true);
    expect(car.wheels[0].visible).toBe(false);
    expect(other.wheels[0].visible).toBe(true);
    car.distance(47);
    expect(car.tyres.visible).toBe(true);
    car.distance(43);
    expect(car.tyres.visible).toBe(false);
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
