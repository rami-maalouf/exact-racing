import { expect, test } from "bun:test";
import { checkBarriers } from "./barriers.mjs";

// a figure of eight, 400 m long and 200 m wide. it crosses itself in the middle, and lift is the
// height of the bridge that carries its second half across the first.
function eight(lift, wall = 10) {
  const n = 600;
  const at = (i) => {
    const t = (2 * Math.PI * i) / n;
    return { x: 200 * Math.sin(t), z: 100 * Math.sin(2 * t) };
  };
  const points = Array.from({ length: n }, (_, i) => {
    const a = at(i - 1),
      b = at(i + 1);
    const y = (lift * (1 - Math.cos((2 * Math.PI * i) / n))) / 2;
    return { ...at(i), y, bank: 0, h: Math.atan2(b.x - a.x, a.z - b.z), left: { wall }, right: { wall } };
  });
  return { key: "eight", points };
}

test("walls may cross only where one road runs on a bridge", () => {
  expect(() => checkBarriers(eight(0))).toThrow("eight barriers cross at stations");
  expect(() => checkBarriers(eight(3))).toThrow("eight barriers cross at stations");
  expect(() => checkBarriers(eight(7))).not.toThrow();
});

test("a wall that folds over itself in a bend is still an error under a bridge", () => {
  expect(() => checkBarriers(eight(7, 90))).toThrow("eight barriers cross at stations");
});
