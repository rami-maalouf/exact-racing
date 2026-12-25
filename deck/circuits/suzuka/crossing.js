import { local, onRoad } from "../kit.js";

// the lap crosses over itself: behind turn 9 it runs below the road that comes back from spoon.
// each number is a place along the lap. the bridge is longer than its opening, as in the photographs.
export const deck = [4897, 4969];
const under = [2520, 2600],
  board = 2.5,
  thick = 1.7;

export function crossing(ctx, ground) {
  const { track, scene, quad, paint, label, beam } = ctx;
  const { x, y, z } = track.at(4933);
  scene.userData.projection.bridge = { x, y: z, z: 22, w: y - 2.5 };
  const concrete = paint(0xa5a49b),
    old = paint(0x7f7f76),
    dark = paint(0x55564f),
    title = label("S  U  Z  U  K  A", "#eef0ee", "#1b2534", 14);
  // where a place lies beside the lower road: how far along the lap, how far to its right, and the road there.
  const below = ({ x, z }) => {
    let near = { away: Infinity };
    for (let s = under[0]; s <= under[1]; s++) {
      const p = track.at(s),
        away = (x - p.x) ** 2 + (z - p.z) ** 2;
      if (away < near.away) near = { away, s, p };
    }
    const { p } = near;
    return {
      ...near,
      side: (x - p.x) * Math.cos(p.h) + (z - p.z) * Math.sin(p.h),
    };
  };
  const open = (at) => {
    const { p, side } = below(at);
    return side > -p.left.wall - 0.7 && side < p.right.wall + 0.7;
  };
  const drop = (v, y) => {
    const w = v.clone();
    w.y -= y;
    return w;
  };
  // the edge of the deck stands a little outside the barrier.
  const edge = (s, sign) => {
    const p = track.at(s);
    return onRoad(
      p,
      sign * ((sign < 0 ? p.left.wall : p.right.wall) + 0.62),
      0.02,
    );
  };

  for (const sign of [-1, 1]) {
    // the long white board covers the opening and a little of the wall on both sides.
    let first = Infinity,
      last = -Infinity;
    for (let s = deck[0]; s < deck[1]; s++)
      if (open(edge(s + 0.5, sign))) {
        first = Math.min(first, s);
        last = Math.max(last, s + 1);
      }
    const from = first - 4,
      to = last + 4;
    for (let s = deck[0]; s < deck[1]; s++) {
      const a = edge(s, sign),
        b = edge(s + 1, sign);
      const [u, v] = sign < 0 ? [b, a] : [a, b];
      const lid = [
        onRoad(track.at(s), sign * 5, -0.12),
        onRoad(track.at(s + 1), sign * 5, -0.12),
      ];
      quad(concrete, a, b, lid[1], lid[0]);
      if (s >= from && s < to) {
        const t = (sign < 0 ? to - s - 1 : s - from) / (to - from);
        quad(
          title,
          drop(u, board),
          drop(v, board),
          v,
          u,
          t,
          0,
          1 / (to - from),
          1,
          900,
        );
      }
      if (s >= first && s < last) continue;
      // beside the opening the bank ends in a wall. it begins below the board.
      const foot = (at) => Math.max(board, at.y - ground(at.x, at.z) + 1.5),
        top = s >= from && s < to ? board : 0;
      quad(
        s % 7 ? old : concrete,
        drop(u, foot(u)),
        drop(v, foot(v)),
        drop(v, top),
        drop(u, top),
        0,
        0,
        1,
        1,
        900,
      );
    }
  }
  // the underside, with its beams from bank to bank.
  for (let s = deck[0]; s < deck[1]; s += 2) {
    const [a, b, c, d] = [
      edge(s, -1),
      edge(s + 2, -1),
      edge(s + 2, 1),
      edge(s, 1),
    ].map((v) => drop(v, thick));
    quad(dark, a, b, c, d);
  }
  for (let k = 0; k <= 6; k++) {
    const place = (s) => {
      const t = k / 6;
      return drop(edge(s, -1).lerp(edge(s, 1), t), thick + 0.3);
    };
    for (let s = deck[0]; s + 6 <= deck[1]; s += 6)
      beam(place(s), place(s + 6), 0.55, 0x6b6c64);
  }
  // the two walls that carry the deck. they follow the lower road, from one side of the deck to the other.
  const inside = (at) => {
    let near = { away: Infinity };
    for (let s = deck[0]; s <= deck[1]; s++) {
      const p = track.at(s),
        away = (at.x - p.x) ** 2 + (at.z - p.z) ** 2;
      if (away < near.away) near = { away, p };
    }
    const { p } = near,
      side = (at.x - p.x) * Math.cos(p.h) + (at.z - p.z) * Math.sin(p.h);
    return side > -p.left.wall - 0.7 && side < p.right.wall + 0.7
      ? p.y + p.bank * side - thick
      : 0;
  };
  for (const sign of [-1, 1])
    for (let s = under[0]; s < under[1]; s++) {
      const [p, q] = [track.at(s), track.at(s + 1)];
      const at = (r) =>
        local(r, sign * ((sign < 0 ? r.left.wall : r.right.wall) + 0.7));
      const [a, b] = [at(p), at(q)],
        [m, n] = [inside(a), inside(b)];
      if (!m && !n) continue;
      const top = m || n;
      quad(
        s % 5 ? old : dark,
        drop(a, 1.5),
        drop(b, 1.5),
        drop(b, b.y - (n || top)),
        drop(a, a.y - (m || top)),
      );
    }
}
