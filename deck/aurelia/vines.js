// the vineyard on the southern point. its rows run towards the evening sun, so light lies between them.
import { cell } from "./built.js";
import { beside } from "./roadside.js";
import { inside } from "./saltworks.js";

const WAY = (243 * Math.PI) / 180;
const [dx, dz] = [Math.sin(WAY), -Math.cos(WAY)];
const GAP = 2.7;

// the field ends some metres before the barrier on all sides, and in the north at the wall of the olive hill.
const edge = () => [...Array.from({ length: 27 }, (_, i) => beside(1752 + i * 11.4, 21).slice(0, 2)), [190, 236], [222, 232], [262, 231], [298, 226]];

export function vineyard(mason, dice) {
  const field = edge(),
    across = field.map(([x, z]) => -x * dz + z * dx),
    [first, last] = [Math.min(...across), Math.max(...across)];
  for (let v = first + 1; v < last; v += GAP) {
    const from = [-dz * v, dx * v];
    for (const [a, b] of inside(field, from, [dx, dz])) {
      const count = Math.max(1, Math.round((b - a) / 4.4));
      // the row grows a little unevenly: its height and its width change from post to post.
      const posts = Array.from({ length: count + 1 }, (_, i) => ({ u: a + ((b - a) * i) / count, high: 1.02 + dice() * 0.42, half: 0.22 + dice() * 0.2, lean: dice() * 0.24 - 0.12 }));
      const at = ({ u, lean }, side, y) => [from[0] + dx * u - dz * (side + lean), y, from[1] + dz * u + dx * (side + lean)];
      const leaves = { skin: cell.ivy, paint: [206, 218, 140], fine: 0.7, glow: 110 };
      for (let i = 0; i < count; i++) {
        const [p, q] = [posts[i], posts[i + 1]],
          long = q.u - p.u;
        for (const side of [-1, 1])
          mason.toward([[...at(p, side * p.half, 0.28), 0, 0.28], [...at(q, side * q.half, 0.28), long, 0.28], [...at(q, side * q.half * 0.7, q.high), long, q.high], [...at(p, side * p.half * 0.7, p.high), 0, p.high]], [-dz * side, 0.2, dx * side], leaves);
        mason.toward([[...at(p, -p.half * 0.7, p.high), 0, 0], [...at(q, -q.half * 0.7, q.high), long, 0], [...at(q, q.half * 0.7, q.high), long, 0.5], [...at(p, p.half * 0.7, p.high), 0, 0.5]], [0, 1, 0], leaves);
      }
      // a leaning post of pale wood at each end.
      for (const [post, out] of [[posts[0], -0.7], [posts[count], 0.7]]) mason.tubes.push([[...at({ ...post, u: post.u + out }, 0, -0.1), 0.05], [...at(post, 0, 1.7), 0.045], [176, 158, 132]]);
    }
  }
}
