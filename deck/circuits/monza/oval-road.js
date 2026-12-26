import * as T from "../../three.js";
import { panel } from "../../armco.js";
import { local } from "../kit.js";
import { oval } from "./oval.js";

// the old oval with its steep bends, closed since the sixties: slabs of worn concrete, a yellow line low on the bank and a
// rail of steel on its upper edge. the lap runs below it once, between turns 7 and 8.
const concrete = 0xa7a598,
  dark = 0x6e6c62;

const slabs = () => {
  const map = panel(512, 512, (c) => {
    c.fillStyle = "#b3b0a2";
    c.fillRect(0, 0, 512, 512);
    let seed = 7;
    const luck = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 2600; i++) {
      c.fillStyle = `rgba(${luck() < 0.5 ? "70,68,58" : "214,210,196"},${0.03 + luck() * 0.09})`;
      c.beginPath();
      c.ellipse(luck() * 512, luck() * 512, 2 + luck() * 26, 2 + luck() * 7, 0, 0, 7);
      c.fill();
    }
    // rain has drawn dark streaks down the bank. the joints between the slabs are full of moss.
    for (let i = 0; i < 90; i++) {
      c.fillStyle = `rgba(52,52,44,${0.05 + luck() * 0.12})`;
      c.fillRect(luck() * 512, luck() * 260, 1 + luck() * 5, 120 + luck() * 300);
    }
    c.fillStyle = "rgba(58,60,44,.75)";
    for (const at of [0, 256]) c.fillRect(at, 0, 4, 512);
    for (const at of [120, 250, 380]) c.fillRect(0, at, 512, 3);
    // the lower edge belongs to the inside. the yellow line lies a quarter up.
    c.fillStyle = "rgba(196,150,44,.8)";
    c.fillRect(0, 384, 512, 9);
  });
  map.wrapS = T.RepeatWrapping;
  map.anisotropy = 8;
  return new T.MeshLambertMaterial({ map, side: T.DoubleSide });
};

export function ovalRoad(ctx, ground) {
  const { track, spread, beam, block, quad, paint } = ctx,
    face = slabs();
  // where the lap runs below it, and nobody may stand in its way.
  const under = ([x, z]) => {
    let least = 1e9;
    for (let s = 3580; s < 3640; s += 4) {
      const p = track.at(s);
      least = Math.min(least, Math.hypot(p.x - x, p.z - z));
    }
    return least;
  };
  for (const rows of Object.values(oval)) {
    const pos = [],
      uv = [],
      idx = [],
      patches = [];
    let start = 0;
    const lines = rows.map(([ix, iz, ox, oz, ...tall]) =>
      tall.map((y, i) => new T.Vector3(ix + ((ox - ix) * i) / 4, y + 0.16, iz + ((oz - iz) * i) / 4)),
    );
    lines.forEach((line, i) => {
      line.forEach((p, j) => {
        pos.push(p.x, p.y, p.z);
        uv.push(i * 0.625, j / 4);
        if (i && j) {
          const k = i * 5 + j;
          idx.push(k - 6, k - 5, k, k - 6, k, k - 1);
        }
      });
      if (i % 6 === 0 && i && i < lines.length - 1) {
        patches.push({ start, count: idx.length - start, range: 900 });
        start = idx.length;
      }
    });
    patches.push({ start, count: idx.length - start, range: 900 });
    const shape = new T.BufferGeometry();
    shape.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    shape.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    shape.setIndex(idx);
    shape.computeVertexNormals();
    spread(shape, face, patches);
    for (let i = 0; i + 1 < lines.length; i++) {
      const [a, b] = [lines[i], lines[i + 1]],
        up = (v, y) => v.clone().setY(v.y + y),
        steep = a[4].y - a[0].y > 0.8,
        near = under(rows[i]) < 24;
      // the outer wall of the bank, and the rail on it.
      if (steep || near)
        for (const j of near ? [0, 4] : [4]) {
          quad(paint(j ? concrete : dark), up(a[j], -1.6), up(b[j], -1.6), up(b[j], near ? 0.35 : 0.02), up(a[j], near ? 0.35 : 0.02), 0, 0, 1, 1, 900);
          for (const y of [0.55, 0.95]) beam(up(a[j], y), up(b[j], y), 0.2, 0x6b6257, false, 620);
          for (const t of [0, 0.5]) {
            const v = a[j].clone().lerp(b[j], t);
            beam(up(v, -0.4), up(v, 1.1), 0.14, 0x4d4a44, false, 420);
          }
        }
    }
  }
  // the bridge over the lap: a slab on two walls, with ribs across the road below it.
  const p = track.at(3608),
    deck = oval.north.reduce((best, r) => (under(r) < under(best) ? r : best)),
    level = Math.min(...deck.slice(4)) - p.y;
  for (const side of [-1, 1]) {
    const wall = (side < 0 ? p.left : p.right).wall + 1.1;
    block(p, side * wall, 0, -1, 1.1, level + 0.6, 13.5, concrete, 0, 900);
    // wings of the same concrete hold the bank on both sides of the cut.
    for (const end of [-1, 1]) {
      const q = track.at(3608 + end * 9.5);
      block(q, side * ((side < 0 ? q.left : q.right).wall + 1.9), 0, -1, 1, (level + 0.4) * 0.72, 6.5, dark, 0, 700);
    }
  }
  const wide = p.left.wall + p.right.wall + 3.4;
  for (let i = -3; i <= 3; i++) block(p, (p.right.wall - p.left.wall) / 2, i * 2, level - 0.95, wide, 0.75, 0.4, dark, 0, 700);
  block(p, (p.right.wall - p.left.wall) / 2, 0, level - 0.3, wide, 0.36, 13.2, concrete, 0, 900);
}
