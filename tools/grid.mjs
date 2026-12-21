import assert from "node:assert/strict";
import { join } from "node:path";

const target = "wasm32-unknown-unknown";
const result = Bun.spawn([
  "cargo", "build", "--release", "--locked", "--manifest-path", "grid/Cargo.toml",
  "--target", target, "--target-dir", "target/grid",
], { stdout: "inherit", stderr: "inherit" });
if (await result.exited) process.exit(1);
const code = await Bun.file(join("target", "grid", target, "release/racing_grid.wasm")).arrayBuffer();
const module = await WebAssembly.compile(code);
assert.deepEqual(WebAssembly.Module.imports(module), [], "race physics must run in both workers and browsers");
await Bun.write("deck/grid.wasm", code);
console.log("Built the shared racing grid", code.byteLength, "bytes");
