import * as T from "../../three.js";
import { local } from "../kit.js";

// the white tents over the pits: one for each bay, which hangs from masts at its two edges and stands on two funnels.
// the picture of 2020 gives the bays, the laser points of 2017 the heights over the lane, photographs of 2023 and 2026
// the form. from is the road seen from the other side, and the deck under the tents lies so many metres over the lane.
const white = 0xf1f0ea,
  front = 22.6,
  back = 51,
  feet = [26.8, 46.4];
const height = (a, d) => 12.8 - (3 * (d - front)) / (back - front) + 1.3 * Math.abs(a / 6) ** 1.7;

export function tents({ mesh, beam }, from, first, bays, span, deck) {
  const pos = [],
    idx = [];
  // a sheet of rows by columns, seen from both sides.
  const sheet = (rows) => {
    const k = pos.length / 3,
      wide = rows[0].length;
    for (const row of rows) for (const p of row) pos.push(p.x, p.y, p.z);
    for (let i = 0; i + 1 < rows.length; i++)
      for (let j = 0; j + 1 < wide; j++) {
        const a = k + i * wide + j;
        idx.push(a, a + 1, a + wide, a + 1, a + wide + 1, a + wide);
      }
  };
  const steps = (n) => Array.from({ length: n + 1 }, (_, i) => i / n);
  for (let i = 0; i < bays; i++) {
    const p = from(first + (i + 0.5) * span);
    sheet(
      steps(7).map((t) =>
        steps(6).map((u) => {
          const a = (u - 0.5) * span,
            // between two masts the edge draws in.
            edge = 1.5 * (1 - (a / 6) ** 2),
            d = front + edge + (back - front - 2 * edge) * t;
          return local(p, d, height(a, d), a);
        }),
      ),
    );
    for (const d of feet) {
      const top = height(0, d) + 0.25,
        foot = deck + 2.5;
      sheet(
        steps(5).map((t) =>
          steps(9).map((u) => {
            const turn = u * 2 * Math.PI,
              r = 0.32 + 3.1 * t ** 3;
            return local(p, d + r * Math.cos(turn), foot + (top - foot) * t ** 0.75, r * Math.sin(turn));
          }),
        ),
      );
      for (const a of [-0.8, 0.8]) beam(local(p, d + 0.5, deck, a), local(p, d, foot + 0.1, 0), 0.2, white, false, 700);
    }
  }
  const cloth = new T.BufferGeometry();
  cloth.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  cloth.setIndex(idx);
  cloth.computeVertexNormals();
  // the sun shines a little through the cloth.
  mesh(cloth, new T.MeshLambertMaterial({ color: white, emissive: 0x3a3833, side: T.DoubleSide }), 1500);

  // the masts lean out over the lane, and their ropes hold the tips of the cloth.
  for (let i = 0; i <= bays; i++) {
    const p = from(first + i * span);
    for (const [edge, out] of [[front, -1], [back, 1]]) {
      const tip = local(p, edge + out * 1.6, height(6, edge) + 4.6),
        end = local(p, edge, height(6, edge));
      for (const a of [-0.75, 0.75]) beam(local(p, edge - out * 2.6, height(6, edge) - 0.3, a), tip, 0.2, white, false, 1100);
      beam(tip, end, 0.07, white, false, 420);
      beam(tip, local(p, edge - out * 9, height(6, edge - out * 9)), 0.07, white, false, 420);
    }
  }
}
