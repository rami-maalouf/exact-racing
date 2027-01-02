import { expect, test } from "bun:test";
import { Glob } from "bun";

// the browser needs a shader for each strength of a blur, and the first one stops the picture. the garage prepares one, see
// #frost in deck/racing.css. tools/smooth.mjs measures the stop itself, but it needs a build and some minutes.
test("every dialog has the blur that the garage prepares", async () => {
  const found = {};
  for await (const name of new Glob("*.css").scan(import.meta.dir + "/../deck"))
    for (const [, strength] of (await Bun.file(import.meta.dir + "/../deck/" + name).text()).matchAll(/blur\(([^)]*)\)/g)) (found[strength] ??= []).push(name);
  expect(Object.keys(found)).toEqual(["9px"]);
  expect(found["9px"]).toContain("racing.css");
});
