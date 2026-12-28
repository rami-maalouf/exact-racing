// keep the native shell and its generated workspace separate from the web game's contract.
import { join, resolve } from "node:path";
import { realpathSync } from "node:fs";
import { roadCars } from "../deck/models.js";

const root = resolve(import.meta.dir, "..");
const exact = realpathSync(process.env.EXACT || join(root, ".exact/checkout"));
const args = process.argv.slice(2);
const output = join(root, args.includes("--device") ? "target/racing-iphone" : "target/racing-mobile");
async function run(cwd, ...args) {
  const task = Bun.spawn([process.execPath, ...args], {
    cwd, env: { ...process.env, EXACT: exact, EXACT_DEV_MENU: "0" }, stdout: "inherit", stderr: "inherit",
  });
  const code = await task.exited;
  if (code) process.exit(code);
}
if (!(await Bun.file(join(output, "exact.mjs")).exists())) {
  await run(root, join(exact, "scripts/exact.mjs"), "new", output, "--name", "Open Grand Prix",
    "--bundle-id", "com.exact.racing", "--with", "ios");
}
// keep the timestamps of unchanged assets so incremental builds can reuse them.
async function stage(source, destination) {
  const bytes = Buffer.from(await Bun.file(join(root, source)).arrayBuffer());
  const path = join(output, destination);
  const previous = Bun.file(path);
  if (await previous.exists() && bytes.equals(await previous.bytes())) return;
  // a previously inspected bun file can cap a copy at the old file size.
  if (await Bun.write(path, bytes) !== bytes.length) throw new Error("Incomplete iOS asset: " + destination);
}
for (const name of ["app.contract", "app.json", "app.test.contract", "app.ts"])
  await stage("mobile/" + name, name);
await stage("mobile/icon.png", "assets/icon.png");
const skip = new Set(roadCars.filter(car => !car.city).map(car => car.asset + ".glb"));
skip.add("garage-guests.webp");
const files = new Set(["index.html"]);
for (const name of new Bun.Glob("**/*").scanSync({ cwd: join(root, "deck"), onlyFiles: true })) {
  if (skip.has(name) || name === ".DS_Store") continue;
  files.add(name);
  await stage("deck/" + name, "deck/" + name);
}
await stage("mobile/index.html", "deck/index.html");
for (const name of new Bun.Glob("**/*").scanSync({ cwd: join(output, "deck"), onlyFiles: true })) {
  if (!files.has(name)) throw new Error("Unexpected file in the staged iOS deck: " + name);
}
if (!args.includes("--stage")) {
  const archive = args.indexOf("--archive");
  if (archive >= 0 && args[archive + 1]) args[archive + 1] = resolve(args[archive + 1]);
  if (!args.includes("--device") && !args.includes("--sim")) args.push("--sim", "iPhone 17");
  await run(output, "exact.mjs", "ios", ...args);
}
