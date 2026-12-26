// the boards of the sponsors on the walls beside the road.
import { expect, test } from "bun:test";
import { walls } from "../deck/circuits/signals.js";
import { circuit, circuits, surveyed } from "../deck/track.js";

await Promise.all(circuits.map(({ key }) => surveyed(key)));

// every piece of a board: its picture, its two lower corners, and the part of the picture that it shows.
function pieces(key, signs, own) {
  const all = [];
  const quad = (board, from, to, _top, _high, u, _v, wide) => all.push({ board, from, to, u, wide });
  walls({ track: circuit(key), signs, quad }, ["first", "second"], own);
  return all;
}
const gaps = (list) => list.slice(1).map((piece, i) => piece.from.distanceTo(list[i].to));

test("a circuit that brings its own boards needs no list of signs", () => {
  const list = pieces("monaco", undefined, [[214, 330, 1, 1]]);
  expect(list).toHaveLength(58);
  expect(new Set(list.map(({ board }) => board))).toEqual(new Set(["second"]));
});

test("the pieces of a board touch each other and show whole pictures, on every kind of wall", () => {
  for (const [key, signs] of [
    ["spa", { panels: [[300, 420, -1, 0]] }],
    ["austin", { fit: true, panels: [[300, 420, -1, 0]] }],
    ["interlagos", { followWall: true, panels: [[300, 420, -1, 0]] }],
  ]) {
    const list = pieces(key, signs);
    expect(Math.max(...gaps(list))).toBeLessThan(1e-6);
    const shown = Math.abs(list.reduce((sum, { wide }) => sum + wide, 0));
    expect(shown).toBeGreaterThan(8);
    expect(Math.abs(shown - Math.round(shown))).toBeLessThan(0.04);
  }
});
