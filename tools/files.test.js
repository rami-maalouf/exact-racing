import { afterEach, expect, test } from "bun:test";
import { ahead, bring, left } from "../deck/files.js";
import { needs } from "../deck/needs.js";
import { circuits } from "../deck/track.js";

const { fetch, document } = globalThis;
afterEach(() => {
  ahead();
  Object.assign(globalThis, { fetch, document });
});

test("each circuit has a list, and all of its files are there", async () => {
  expect(Object.keys(needs)).toEqual(circuits.map(({ key }) => key));
  for (const name of new Set(Object.values(needs).flat()))
    expect([name, await Bun.file(new URL("../deck/" + name, import.meta.url)).exists()]).toEqual([name, true]);
});

test("a file that comes early is asked for once, and nobody waits for a circuit that was left", async () => {
  const asked = [],
    stopped = [],
    hints = [];
  globalThis.document = { head: { append: ({ href }) => hints.push(href) }, createElement: () => ({}) };
  globalThis.fetch = async (url, { signal } = {}) => {
    asked.push(url);
    signal?.addEventListener("abort", () => stopped.push(url));
    return new Response(url);
  };
  const file = (name) => new URL("../deck/" + name, import.meta.url).href,
    data = (key) => needs[key].filter((name) => !name.endsWith(".js")).map(file);
  ahead("spa");
  expect(asked).toEqual(data("spa"));
  expect(hints).toEqual(needs.spa.filter((name) => name.endsWith(".js")).map(file));

  const land = file("survey/spa-land.bin");
  expect(await (await bring(land)).text()).toBe(land);
  expect(asked.filter((url) => url === land)).toHaveLength(1);
  await bring(land);
  expect(asked.filter((url) => url === land)).toHaveLength(2);

  // the ring has the forest of spa. what only spa needs stops on its way.
  ahead("spielberg");
  const shared = data("spa").filter((url) => data("spielberg").includes(url));
  expect(shared.length).toBeGreaterThan(3);
  expect(stopped).toEqual(data("spa").filter((url) => url !== land && !shared.includes(url)));
  expect(left().toSorted()).toEqual(data("spielberg").toSorted());
  for (const url of shared) expect(asked.filter((other) => other === url)).toHaveLength(1);
});
