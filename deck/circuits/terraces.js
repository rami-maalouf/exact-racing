import * as T from "../three.js";
import { facing } from "../patches.js";
import { local } from "./kit.js";
import { tread } from "./sites.js";

// open stands of stone steps on the slopes beside a road. each one is
//   { side, seat, full, edge: [[s, front, back], ...] }
// with its front and its back in metres from the middle of the road, the colour of its benches and how full it is.
// the survey knows the slope, so every step lies on the ground that is there.
const pace = 3,
  aisle = 1.3,
  lift = 0.12;
const stone = new T.Color(0x9c9a92),
  worn = new T.Color(0x86857e);

function lines({ side, edge }, track, ground) {
  const from = edge[0][0],
    count = Math.round((edge.at(-1)[0] - from) / pace);
  const at = (s, k) => {
    const j = Math.max(1, edge.findIndex(([v]) => v >= s));
    const [a, b] = [edge[j - 1], edge[j]];
    return a[k] + ((b[k] - a[k]) * (s - a[0])) / (b[0] - a[0]);
  };
  const columns = Array.from({ length: count + 1 }, (_, k) => {
    const s = Math.min(from + k * pace, edge.at(-1)[0]),
      p = track.at(s),
      front = at(s, 1),
      rows = Math.max(0, Math.floor((at(s, 2) - front) / tread));
    const place = (d) => local(p, side * d);
    const heights = Array.from({ length: rows }, (_, i) => {
      const { x, z } = place(front + (i + 0.5) * tread);
      return ground(x, z) + lift;
    });
    return { s, p, front, rows, heights };
  });
  // the survey has small bumps. a step is level along the stand, and none is lower than the one before it.
  return columns.map((c, k) => {
    let last = -Infinity;
    const steps = c.heights.map((_, i) => {
      const near = [k - 2, k - 1, k, k + 1, k + 2].map((j) => columns[j]?.heights[i]).filter((y) => y !== undefined);
      return (last = Math.max(last + 0.1, near.reduce((sum, y) => sum + y, 0) / near.length));
    });
    return { ...c, steps };
  });
}

export async function terraces(ctx, people, ground, stands) {
  const { track, random, spread, beam, clear, turn } = ctx;
  const pos = [],
    tint = [],
    idx = [],
    patches = [];
  function face(colour, a, b, c, d) {
    const k = pos.length / 3;
    for (const [x, y, z] of [a, b, c, d]) {
      pos.push(x, y, z);
      tint.push(colour.r, colour.g, colour.b);
    }
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  for (const stand of stands) {
    await turn();
    const { side, seat, full = 0.7, edge } = stand;
    const bench = new T.Color(seat),
      columns = lines(stand, track, ground);
    // a point of the stand between two of its columns.
    const point = (a, b, t, i, d, y) => {
      const mix = (u, v) => u + (v - u) * t;
      const p = { x: mix(a.p.x, b.p.x), y: 0, z: mix(a.p.z, b.p.z), h: a.p.h + Math.atan2(Math.sin(b.p.h - a.p.h), Math.cos(b.p.h - a.p.h)) * t };
      const v = local(p, side * (mix(a.front, b.front) + d));
      return [v.x, mix(a.steps[i], b.steps[i]) + y, v.z];
    };
    let start = idx.length;
    for (let k = 0; k + 1 < columns.length; k++) {
      if (k % 8 === 0) await turn();
      const [a, b] = [columns[k], columns[k + 1]],
        rows = Math.min(a.rows, b.rows);
      if (k % 5 === 0) clear({ ...local(a.p, side * (a.front + (a.rows * tread) / 2)), h: a.p.h }, a.rows * tread, pace * 6);
      for (let i = 0; i < rows; i++) {
        const d = i * tread,
          back = d + tread,
          at = (t, d, y) => point(a, b, t, i, d, y);
        const low = (t) => (i ? point(a, b, t, i - 1, d, 0) : point(a, b, t, 0, d, -1.6));
        face(i % 2 ? stone : worn, at(0, d, 0), at(1, d, 0), at(1, back, 0), at(0, back, 0));
        face(worn, low(0), low(1), at(1, d, 0), at(0, d, 0));
        // steps to walk on every fifteen metres, benches between them.
        const from = k % 5 ? 0 : aisle / pace;
        face(bench, at(from, d + 0.4, 0.3), at(1, d + 0.4, 0.3), at(1, d + 0.72, 0.3), at(from, d + 0.72, 0.3));
        face(bench, at(from, d + 0.4, 0.06), at(1, d + 0.4, 0.06), at(1, d + 0.4, 0.3), at(from, d + 0.4, 0.3));
        for (let t = from + 0.1; t < 1; t += 0.62 / pace) {
          if (random() > full) continue;
          const [x, y, z] = at(t, d + 0.56, 0);
          people.seat({ x, y: 0, z, h: side < 0 ? a.p.h : a.p.h + Math.PI }, 0, 0, y);
        }
        // the wall behind the last step, and the sides of the stand.
        if (i === rows - 1) face(stone, at(0, back, -2.4), at(1, back, -2.4), at(1, back, 1.05), at(0, back, 1.05));
        for (const [t, end] of [[0, k === 0 || i >= columns[k - 1].rows], [1, k + 2 === columns.length || i >= columns[k + 2].rows]])
          if (end) face(stone, at(t, d, -2.4), at(t, back, -2.4), at(t, back, 0.05), at(t, d, 0.05));
      }
      if (rows) {
        const rail = (t, y) => new T.Vector3(...point(a, b, t, 0, -0.25, y));
        for (const y of [0.55, 1.05]) beam(rail(0, y), rail(1, y), 0.06, 0x4b5459);
        beam(rail(0, -0.6), rail(0, 1.05), 0.07, 0x4b5459);
      }
      if ((k + 1) % 15 === 0 || k + 2 === columns.length) {
        patches.push({ start, count: idx.length - start, range: 900 });
        start = idx.length;
      }
    }
  }
  await turn();
  const shape = new T.BufferGeometry(),
    { array } = shape.setAttribute("position", new T.Float32BufferAttribute(pos, 3)).attributes.position;
  shape.setAttribute("color", new T.Float32BufferAttribute(tint, 3));
  shape.setAttribute("normal", new T.BufferAttribute(facing(array, idx), 3));
  shape.setIndex(idx);
  await turn();
  spread(shape, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), patches.filter(({ count }) => count));
}
