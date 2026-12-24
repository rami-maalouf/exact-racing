// the shader language does not say what smoothstep(high, low, x) gives. write 1. - smoothstep(low, high, x).
import { expect, test } from "bun:test";
import { readdir } from "node:fs/promises";

const deck = new URL("../deck/", import.meta.url);
// the edges are numbers, or the same middle with something added and taken away.
function turned(low, high) {
  if (high === "-" + low || Number(low) > Number(high)) return true;
  if (Number(high) === 0) return !low.startsWith("-") && Number(low) !== 0;
  return (low.includes("+") && high === low.replace("+", "-")) || (low.startsWith("${") && high.startsWith(low.replace(/\}\.?$/, " -")));
}

test("every step of a shader goes from its low edge to its high one", async () => {
  const wrong = [];
  for (const name of await readdir(deck, { recursive: true })) {
    if (!name.endsWith(".js") || name === "three.js") continue;
    const text = await Bun.file(new URL(name, deck)).text();
    for (const [call, low, high] of text.matchAll(/smoothstep\(\s*([^,()]+?)\s*,\s*([^,()]+?)\s*,/g)) {
      if (turned(low, high)) wrong.push(`${name}: ${call}`);
    }
  }
  expect(wrong).toEqual([]);
});
