// share the production meshes without requiring the city repository at build time.
import { roadCars } from "../../deck/models.js";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";

const root = resolve(import.meta.dir, "../..");
const city = resolve(process.env.CITY_GAME || join(root, "../toronto-drive"));
for (const asset of new Set(roadCars.filter((car) => car.city).map((car) => car.asset))) {
  const name = asset + ".glb";
  const input = await Bun.file(join(city, "deck", name)).bytes();
  assert.equal(new TextDecoder().decode(input.subarray(0, 4)), "glTF");
  const output = Bun.file(join(root, "deck", name));
  if (!process.argv.includes("--check")) await Bun.write(output, input);
  assert.ok(Buffer.from(input).equals(await output.bytes()), name + " needs syncing");
  console.log(name, input.byteLength);
}
