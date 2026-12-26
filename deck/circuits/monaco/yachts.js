import * as T from "../../three.js";
import { SEA } from "./sea.js";

// the boats of the port. a row of berths: its two ends, the way that a bow points as metres east and south, how many boats
// lie there, and their length. the berths come from the air photograph of ign france,
// and those along the road lie far enough out that no stern comes through the barrier.
const berths = [
  [116, -187, 166, -193, 0.05, 1, 7, 34], [203, -206, 260, -214, 0.2, 1, 5, 62], [65, -173, 101, -183, 0.6, 1, 7, 17],
  [276, -202, 292, -102, 1, 0.05, 12, 38], [52, -140, 51, -60, 1, 0, 14, 12],
  [88, -108, 106, 22, -1, 0.08, 22, 10], [95, -108, 113, 22, 1, -0.08, 22, 11],
  [132, -112, 161, -44, 1, 0.15, 11, 31], [128, -112, 153, -38, -1, -0.15, 12, 13], [166, -22, 179, 44, 1, 0, 8, 56],
  [183, 70, 193, 106, 1, -0.1, 6, 30], [136, 60, 159, 172, 1, -0.1, 20, 11], [130, 62, 153, 172, -1, 0.1, 20, 10],
  [175, 60, 195, 158, -1, 0.1, 18, 12],
  [292, 74, 336, 206, 0.95, -0.3, 17, 19], [284, 78, 326, 206, -0.95, 0.3, 15, 16],
  [360, 92, 397, 190, 0.95, -0.3, 13, 15], [352, 94, 389, 192, -0.95, 0.3, 12, 13],
  [421, 106, 437, 176, 0.95, -0.2, 9, 18], [413, 108, 429, 178, -0.95, 0.2, 8, 14],
  [260, 146, 294, 226, 0.95, -0.3, 10, 14], [251, 148, 286, 228, -0.95, 0.3, 9, 12],
  [197, 180, 221, 246, 0.95, -0.3, 10, 10], [189, 182, 215, 248, -0.95, 0.3, 9, 9],
  [225, 176, 254, 242, 0.95, -0.3, 10, 10], [455, 150, 502, 142, 0.1, -1, 6, 17],
  [498, 12, 504, 66, -1, 0.05, 5, 38], [506, 74, 512, 112, -1, 0, 5, 22],
  [457, -228, 479, -128, 1, 0.05, 9, 40], [437, -226, 461, -116, -1, 0.1, 10, 42], [467, -106, 506, -96, 0.35, 0.9, 2, 46],
  [514, -262, 596, -276, 0.15, 1, 8, 26], [633, -244, 657, -168, -1, 0.35, 8, 34],
];
// ships that lie along the outer quay.
const ships = [[578, 2, 0.5, -0.87, 108], [611, 22, 0.52, -0.85, 118], [514, -18, 0.95, -0.3, 84], [679, -152, -0.86, 0.5, 52]];

const white = [0.86, 0.86, 0.84], glass = [0.012, 0.018, 0.026], teak = [0.5, 0.38, 0.25], metal = [0.5, 0.52, 0.54];

// a shape in parts of the length of a boat, which is one. x goes to the right, y up and -z ahead.
function builder() {
  const position = [], paint = [];
  const face = (a, b, c, d, colour) => {
    for (const p of [a, b, c, a, c, d]) position.push(...p), paint.push(...colour);
  };
  // a room on deck: half its width at both ends, where it ends, its height, and how far its front leans back.
  const room = (back, front, wide, narrow, low, high, lean, colour, roof = colour) => {
    const [w, n] = [wide * 0.94, narrow * 0.9], top = front + lean;
    for (const s of [-1, 1]) {
      const wall = [[s * wide, low, back], [s * narrow, low, front], [s * n, high, top], [s * w, high, back]];
      face(...(s > 0 ? wall : wall.toReversed()), colour);
    }
    face([narrow, low, front], [-narrow, low, front], [-n, high, top], [n, high, top], colour);
    face([-wide, low, back], [wide, low, back], [w, high, back], [-w, high, back], colour);
    face([-w, high, back], [w, high, back], [n, high, top], [-n, high, top], roof);
  };
  // the hull from the stern to the bow: where a rib stands, half its width at the water and at the deck, and the deck.
  const hull = (few, colour, band, floor = teak) => {
    // more ribs between the few that give the shape, on a smooth curve through them.
    const ribs = [], at4 = (i) => few[Math.max(0, Math.min(few.length - 1, i))];
    for (let i = 0; i < few.length - 1; i++)
      for (let k = 0; k < 4; k++) {
        const t = k / 4, [a, b, c, d] = [-1, 0, 1, 2].map((j) => at4(i + j));
        ribs.push(b.map((v, n) => Math.max(n ? 0 : -1, v + 0.5 * t * (c[n] - a[n] + t * (2 * a[n] - 5 * v + 4 * c[n] - d[n] + t * (3 * (v - c[n]) + d[n] - a[n]))))));
      }
    ribs.push(few.at(-1));
    ribs.slice(1).forEach((q, i) => {
      const p = ribs[i];
      const at = ([z, w, d, y], s, t) => [s * (w + (d - w) * t), -0.01 + (y + 0.01) * t, z];
      for (const [low, high, tint] of [[0, 0.16, band], [0.16, 1, colour]])
        for (const s of [-1, 1]) {
          const side = [at(p, s, low), at(q, s, low), at(q, s, high), at(p, s, high)];
          face(...(s > 0 ? side : side.toReversed()), tint);
        }
      // the deck is wood behind and painted at the bow.
      face(at(p, -1, 0.97), at(p, 1, 0.97), at(q, 1, 0.97), at(q, -1, 0.97), p[0] > -0.2 ? floor : colour);
    });
    const [z, w, d, y] = ribs[0];
    face([-w, -0.01, z], [w, -0.01, z], [d, y, z], [-d, y, z], colour);
  };
  const pole = (z, low, high, r, colour, x = 0) => {
    for (const [a, b] of [[-r, -r], [r, -r], [r, r], [-r, r]].map((p, i, all) => [p, all[(i + 1) % 4]]))
      face([x + a[0], low, z + a[1]], [x + a[0], high, z + a[1]], [x + b[0], high, z + b[1]], [x + b[0], low, z + b[1]], colour);
  };
  const done = () => {
    const shape = new T.BufferGeometry();
    shape.setAttribute("position", new T.Float32BufferAttribute(position, 3));
    shape.setAttribute("color", new T.Float32BufferAttribute(paint, 3));
    shape.computeVertexNormals();
    return shape;
  };
  return { room, hull, pole, face, done };
}

// decks one over the other, each with a dark band of glass. the size of a boat decides how many it has.
function motor(decks) {
  const b = builder(), y = decks > 2 ? 0.062 : 0.085, step = decks > 2 ? 0.043 : 0.062;
  const w = decks > 2 ? 0.088 : 0.12;
  b.hull([[0.5, w * 0.86, w * 0.92, y * 0.8], [0.3, w * 0.96, w, y * 0.9], [0, w * 0.96, w, y], [-0.22, w * 0.7, w * 0.93, y * 1.12], [-0.38, w * 0.32, w * 0.62, y * 1.26], [-0.5, 0, 0.004, y * 1.42]], white, [0.05, 0.07, 0.12]);
  let back = 0.36, front = -0.2, wide = w * 0.86, low = y * 0.98;
  for (let k = 0; k < decks; k++) {
    const narrow = wide * (k === decks - 1 ? 0.72 : 0.6);
    b.room(back, front, wide, narrow, low, low + step * 0.36, 0.012, white);
    b.room(back - 0.012, front + 0.014, wide * 0.985, narrow * 0.98, low + step * 0.36, low + step * 0.8, 0.028, glass);
    // the deck above goes further back and gives shade.
    b.room(back + 0.07, front + 0.03, wide * 1.04, narrow * 1.02, low + step * 0.8, low + step, 0.012, white, k < decks - 1 ? teak : white);
    low += step;
    back -= 0.075;
    front += 0.085;
    wide *= 0.88;
  }
  const z = (back + front) / 2;
  b.room(z + 0.03, z - 0.03, 0.05, 0.045, low, low + 0.014, 0.01, white);
  b.pole(z, low, low + 0.06, 0.004, metal);
  b.room(z + 0.012, z - 0.012, 0.03, 0.03, low + 0.045, low + 0.05, 0, metal);
  return b.done();
}

function sail() {
  const b = builder();
  b.hull([[0.5, 0.1, 0.12, 0.1], [0.2, 0.13, 0.155, 0.1], [-0.1, 0.12, 0.155, 0.105], [-0.34, 0.05, 0.095, 0.12], [-0.5, 0, 0.005, 0.138]], white, [0.03, 0.05, 0.11]);
  b.room(0.12, -0.24, 0.092, 0.05, 0.1, 0.142, 0.05, white);
  b.room(0.1, -0.17, 0.093, 0.062, 0.115, 0.131, 0.02, glass);
  b.pole(-0.07, 0.1, 1.3, 0.006, metal);
  b.room(0.38, -0.06, 0.013, 0.013, 0.19, 0.225, 0, [0.03, 0.06, 0.16]);
  b.pole(-0.07, 0.72, 0.724, 0.07, metal);
  return b.done();
}

export function yachts(ctx) {
  let seed = 929;
  const dice = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const kinds = [sail(), motor(1), motor(2), motor(3), motor(4)].map((shape) => ({ shape, boats: [] }));
  const lay = (x, z, east, south, long) => {
    const kind = long < 18 ? (dice() < 0.5 ? 0 : 1) : long < 27 ? 2 : long < 50 ? (dice() < 0.35 ? 2 : 3) : dice() < 0.4 ? 3 : 4;
    kinds[kind].boats.push({ x, z, turn: Math.atan2(-east, -south), long });
  };
  for (const [ax, az, bx, bz, east, south, count, usual] of berths) {
    const way = Math.hypot(east, south);
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count, long = usual * (0.7 + 0.45 * dice()), out = long / 2 + 1.5;
      lay(ax + (bx - ax) * t + (east / way) * out, az + (bz - az) * t + (south / way) * out, east + 0.05 * (dice() - 0.5), south, long);
    }
  }
  for (const ship of ships) lay(...ship);
  const spot = new T.Object3D(), tint = new T.Color();
  const material = new T.MeshLambertMaterial({ vertexColors: true });
  for (const { shape, boats } of kinds) {
    const mesh = new T.InstancedMesh(shape, material, boats.length);
    boats.forEach(({ x, z, turn, long }, i) => {
      spot.position.set(x, SEA, z);
      spot.rotation.set(0, turn, 0);
      // no two owners order the same ship.
      spot.scale.set(long * (0.9 + 0.2 * dice()), long * (0.86 + 0.3 * dice()), long);
      spot.updateMatrix();
      mesh.setMatrixAt(i, spot.matrix);
      // most are white, some grey or dark blue.
      const luck = dice();
      mesh.setColorAt(i, luck < 0.66 ? tint.setScalar(0.9 + 0.1 * dice()) : luck < 0.8 ? tint.setRGB(0.95, 0.88, 0.76) : luck < 0.91 ? tint.setRGB(0.42, 0.46, 0.5) : tint.setRGB(0.1, 0.14, 0.24));
    });
    mesh.computeBoundingSphere();
    mesh.matrixAutoUpdate = false;
    mesh.name = "yachts";
    ctx.scene.add(mesh);
  }
}
