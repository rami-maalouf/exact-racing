// compare the shipping decoder with a second, full-precision blender export.
// do not use the gltf accessor bounds to measure error. they describe the
// original mesh even when an exporter stores less precision on disk.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { carLoader } from "../../deck/vector.js";

const root = resolve(import.meta.dir, "../..");
const {
  values: { city },
} = parseArgs({ options: { city: { type: "string" } } });
const loader = carLoader();

async function read(file) {
  return (await loader.parseAsync(await Bun.file(file).arrayBuffer(), "")).scene;
}

function compareMesh(a, b, errors) {
  assert.equal(a.material.name, b.material.name, a.name);
  const [raw, packed] = [a.geometry, b.geometry];
  for (const [key, attr] of Object.entries(raw.attributes)) {
    const other = packed.attributes[key];
    assert.equal(other.itemSize, attr.itemSize, key);
    assert.equal(other.normalized, attr.normalized, key);
    assert.equal(other.count, attr.count, key);
    let error = errors.get(key) ?? 0;
    for (let i = 0; i < attr.array.length; i++) {
      error = Math.max(error, Math.abs(attr.array[i] - other.array[i]));
    }
    errors.set(key, error);
  }
  // meshopt may start at another corner. preserve the triangle and its winding.
  const x = raw.index.array;
  const y = packed.index.array;
  assert.equal(x.length, y.length);
  for (let i = 0; i < x.length; i += 3) {
    const k = x[i] === y[i] ? 0 : x[i + 1] === y[i] ? 1 : 2;
    for (let j = 0; j < 3; j++) {
      if (x[i + ((j + k) % 3)] !== y[i + j]) throw Error(a.name + " changed triangle " + i / 3);
    }
  }
}

async function inspect(folder, name) {
  const [source, model] = await Promise.all([read(join(scratch, name)), read(join(folder, "deck", name))]);
  const errors = new Map();
  source.traverse((a) => {
    const b = model.getObjectByName(a.name);
    assert.ok(b, a.name);
    assert.deepEqual(a.userData, b.userData);
    assert.deepEqual(a.matrix.toArray(), b.matrix.toArray());
    assert.equal(a.children.length, b.children.length);
    if (a.isMesh) compareMesh(a, b, errors);
  });
  for (const [key, delta] of errors) {
    const tolerance = key === "position" ? 0.000016 : key === "normal" ? 0.000008 : 0;
    assert.ok(delta <= tolerance, name + " " + key + " error " + delta);
  }
  console.log(name, "largest coordinate change", (errors.get("position") * 1000).toFixed(5), "mm");
}

const scratch = await mkdtemp(join(tmpdir(), "exact-vehicle-check-"));
try {
  const build = Bun.spawn(["uv", "run", "tools/motors/build.py", "--uncompressed", "--out", scratch], {
    cwd: root,
    stderr: "inherit",
    stdout: "inherit",
  });
  assert.equal(await build.exited, 0, "full-precision export failed");
  for (const file of ["formula.glb", "vector-gt.glb"]) await inspect(root, file);
  if (city) {
    for (const file of ["vector.js", "vector-gt.glb", "meshopt-license.txt"]) {
      const local = await Bun.file(join(root, "deck", file)).bytes();
      const peer = await Bun.file(join(city, "deck", file)).bytes();
      assert.ok(Buffer.from(local).equals(peer), file + " differs between games");
    }
    for (const file of ["vector-gt.glb", "realistic-modern-car.glb", "red-crossover-suv.glb"]) {
      if (file !== "vector-gt.glb") await inspect(city, file);
      await inspect(city, "mobile/" + file);
    }
  }
} finally {
  await rm(scratch, { force: true, recursive: true });
}
