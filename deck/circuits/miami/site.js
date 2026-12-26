import { local } from "../kit.js";

// the measured plan of the place. every number comes from the laser flight of february 2024, when the stands and the
// bridges for the race of may stood already, and from the picture of november 2025. x runs to the east and z to the south.
export const rad = Math.PI / 180;
export const teal = 0x0f8f98,
  deep = 0x0b6f7c,
  white = 0xeceeea,
  concrete = 0xc6c5bd,
  steel = 0x8f979a,
  ink = 0x1c2227,
  pane = 0x2b3f49;

// a plan of its own: u runs along `turn`, counted from the east to the south, and v to the right of it.
export function plan(x, z, y, turn) {
  const p = { x, z, y, h: turn * rad };
  const at = (u, v, up) => local(p, u, up, -v);
  return { p, at, y, turn: p.h };
}

// a box on such a plan, from its lower corner to its upper one.
export function box({ solid }, { at, turn }, [u0, u1], [v0, v1], [low, high], color, range = 700) {
  solid(at((u0 + u1) / 2, (v0 + v1) / 2, (low + high) / 2), Math.abs(u1 - u0), high - low, Math.abs(v1 - v0), color, turn, 0, 0, range);
}

// the roof of a tent: two slopes along u, with its gables closed.
export function gable({ quad, paint }, { at }, [u0, u1], [v0, v1], eaves, ridge, color, range = 900) {
  const cloth = paint(color),
    mid = (v0 + v1) / 2;
  for (const v of [v0, v1]) quad(cloth, at(u0, v, eaves), at(u1, v, eaves), at(u1, mid, ridge), at(u0, mid, ridge), 0, 0, 1, 1, range);
  for (const u of [u0, u1]) quad(cloth, at(u, v0, eaves), at(u, v1, eaves), at(u, mid, ridge), at(u, mid, ridge), 0, 0, 1, 1, range);
}
