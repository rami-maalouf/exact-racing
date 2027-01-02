// turns the short lists of the coast into one mesh: houses, walls, quays and
// paving. it knows nothing of three.js, so the light baker in tools/coast uses
// the same mesh as the game.
//
// everything is a flat face with four numbers per corner more than its place:
// where it lies in its cell of the sheet of fronts, and where its light lies.

// cells of the sheet, see tools/coast/facades.py. the first 32 are windows.
export const cell = {
  plain: 32,
  pipe: 33,
  attic: 35,
  loggia: 38,
  shop: 40,
  portal: 43,
  door: 44,
  garage: 45,
  arch: 46,
  rubble: 48,
  ashlar: 49,
  dry: 50,
  marble: 51,
  cobble: 52,
  bloom: 53,
  ivy: 54,
  slab: 55,
  tile: 56,
  oldTile: 57,
  balcony: 58,
  modern: 59,
  lavender: 60,
  boards: 61,
};
// paints that more than one building needs.
export const tone = { stone: [255, 246, 228], iron: [38, 44, 48], cream: [240, 222, 186], white: [246, 241, 230] };
// one bay of one storey, in metres.
export const BAY = 2.8,
  STOREY = 3.1;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
  const n = Math.hypot(...a) || 1;
  return a.map((v) => v / n);
};

// walk along a line with the open side on the right hand. `at` places a point
// by metres along, metres into the wall, and height.
export function along(line, tell) {
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = line[i],
      [bx, bz] = line[i + 1],
      long = Math.hypot(bx - ax, bz - az),
      [tx, tz] = [(bx - ax) / long, (bz - az) / long];
    tell(long, (u, deep, y) => [ax + tx * u + tz * deep, y, az + tz * u - tx * deep]);
  }
}

export class Mason {
  faces = [];
  // what the sea mirrors: boats and lights, each with its size and its paint.
  afloat = [];
  // thin round things, for deck/tubes.js. the birds of the salt pans are such things too, and still water mirrors them.
  tubes = [];
  flock = [];
  // corners run around the face, counter-clockwise from outside. each is
  // [x, y, z, across, up], the last two in metres along the face.
  face(corners, look) {
    this.faces.push({ paint: [255, 255, 255], shutter: 0, dice: 0, street: 0, glow: 0, bay: BAY, storey: STOREY, fine: 2, ...look, corners });
  }

  // the same for corners in any order around the face, turned so that it looks `way`.
  toward(corners, way, look) {
    const n = cross(sub(corners[1], corners[0]), sub(corners[2], corners[0]));
    this.face(n[0] * way[0] + n[1] * way[1] + n[2] * way[2] < 0 ? corners.toReversed() : corners, look);
  }

  // a strip along a wall, `deep` metres into it, with a top if somebody can see it.
  band(at, long, deep, low, high, look, top = true) {
    this.face([[...at(0, deep, low), 0, 0], [...at(long, deep, low), long, 0], [...at(long, deep, high), long, high - low], [...at(0, deep, high), 0, high - low]], look);
    if (top) this.face([[...at(0, deep, high), 0, 0], [...at(long, deep, high), long, 0], [...at(long, 0.5, high), long, 0.5 - deep], [...at(0, 0.5, high), 0, 0.5 - deep]], look);
  }

  // a round thing on an upright axis: rings of a radius at a height, from the ground up.
  turned({ x, z, turn = 0, sides, rings, ...look }) {
    let up = 0;
    for (let i = 0; i + 1 < rings.length; i++) {
      const [[r, y], [q, top]] = [rings[i], rings[i + 1]],
        rise = Math.hypot(q - r, top - y);
      const wide = (2 * Math.PI * Math.max(r, q)) / sides;
      for (let k = 0; k < sides; k++) {
        const at = (n, radius, height) => {
          const a = turn - ((n + 0.5) / sides) * 2 * Math.PI;
          return [x + radius * Math.sin(a), height, z + radius * Math.cos(a)];
        };
        const [u, v] = [k * wide, up];
        this.face([[...at(k + 1, r, y), u, v], [...at(k, r, y), u + wide, v], [...at(k, q, top), u + wide, v + rise], [...at(k + 1, q, top), u, v + rise]], look);
      }
      up += rise;
    }
  }

  // a box around its middle, with any of its four sides, a top, and a paint.
  // sides count from the one that looks north when the box is not turned.
  box({ x, z, w, d, turn = 0, low, high, sides = 15, top = true, ...look }) {
    const c = Math.cos(turn),
      s = Math.sin(turn);
    const at = (u, v, y) => [x + u * c - v * s, y, z + u * s + v * c];
    const corner = [
      [w / 2, -d / 2],
      [w / 2, d / 2],
      [-w / 2, d / 2],
      [-w / 2, -d / 2],
    ];
    for (let k = 0; k < 4; k++) {
      if (!(sides & (1 << k))) continue;
      const a = corner[k],
        b = corner[(k + 3) % 4],
        long = Math.hypot(a[0] - b[0], a[1] - b[1]),
        tall = high - low;
      this.face(
        [
          [...at(...a, low), 0, 0],
          [...at(...b, low), long, 0],
          [...at(...b, high), long, tall],
          [...at(...a, high), 0, tall],
        ],
        look,
      );
    }
    if (top)
      this.face(
        [
          [...at(-w / 2, d / 2, high), 0, 0],
          [...at(w / 2, d / 2, high), w, 0],
          [...at(w / 2, -d / 2, high), w, d],
          [...at(-w / 2, -d / 2, high), 0, d],
        ],
        { ...look, ...top },
      );
  }

  // a house: walls with whole bays and storeys, a roof with eaves, a chimney.
  house([x, z, w, d, turn, low, high, kind, slope, sides, fine, dice, style, tone, shutter, street]) {
    const c = Math.cos(turn),
      s = Math.sin(turn);
    const at = (u, v, y) => [x + u * c - v * s, y, z + u * s + v * c];
    // the height of the roof over a point of the plan. 0 is flat, 1 and 2 have a ridge, 3 and 4 lean.
    const lift = (u, v) => slope * [0, -Math.abs(v), -Math.abs(u), u, -v][kind];
    // the edge of a roof is too thin to see across the bay.
    const eaves = kind && fine > 0.5 ? 0.35 : 0;
    const paint = tone,
      look = { paint, shutter, dice, fine };
    const corner = [
      [w / 2, -d / 2],
      [w / 2, d / 2],
      [-w / 2, d / 2],
      [-w / 2, -d / 2],
    ];
    for (let k = 0; k < 4; k++) {
      if (!(sides & (1 << k))) continue;
      const a = corner[k],
        b = corner[(k + 3) % 4],
        long = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const tops = [high + lift(...a), high + lift(...b)],
        tall = Math.min(...tops) - low;
      // whole windows only: the bays stretch a little to fill the wall.
      const bay = long / Math.max(1, Math.round(long / BAY)),
        storey = tall / Math.max(1, Math.round(tall / STOREY));
      const wall = { ...look, skin: style, bay, storey, street: street & (1 << k) ? 1 : 0 };
      const eave = low + tall;
      this.face(
        [
          [...at(...a, low), 0, 0],
          [...at(...b, low), long, 0],
          [...at(...b, eave), long, tall],
          [...at(...a, eave), 0, tall],
        ],
        wall,
      );
      // the wall runs on to a gable or a lean-to roof without windows.
      const peak = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
        ridge = high + lift(...peak);
      const crown = [
        [...at(...a, eave), 0, 0],
        [...at(...b, eave), long, 0],
      ];
      if (tops[1] > eave + 0.05) crown.push([...at(...b, tops[1]), long, tops[1] - eave]);
      if (ridge > eave + 0.05 && kind < 3) crown.push([...at(...peak, ridge), long / 2, ridge - eave]);
      if (tops[0] > eave + 0.05) crown.push([...at(...a, tops[0]), 0, tops[0] - eave]);
      if (crown.length > 2) this.face(crown, { ...look, skin: cell.plain });
      if (!eaves) continue;
      // the edge of the roof and its shadow side, along a wall that somebody sees.
      const out = [Math.sign(a[0] + b[0]) * (a[0] === b[0]), Math.sign(a[1] + b[1]) * (a[1] === b[1])];
      const over = (p) => [p[0] + Math.sign(p[0]) * eaves, p[1] + Math.sign(p[1]) * eaves];
      const [pa, pb] = [over(a), over(b)],
        middle = [peak[0] + out[0] * eaves, peak[1] + out[1] * eaves];
      const edge = kind < 3 && Math.abs(lift(...middle) - lift(...pa)) > 0.05 ? [pa, middle, pb] : [pa, pb];
      for (let i = 0; i + 1 < edge.length; i++) {
        const [p, q] = [edge[i], edge[i + 1]],
          [yp, yq] = [high + lift(...p), high + lift(...q)],
          run = Math.hypot(p[0] - q[0], p[1] - q[1]);
        this.face(
          [
            [...at(...p, yp - 0.16), 0, 0],
            [...at(...q, yq - 0.16), run, 0],
            [...at(...q, yq + 0.05), run, 0.2],
            [...at(...p, yp + 0.05), 0, 0.2],
          ],
          { ...look, skin: cell.tile, paint: [255, 255, 255] },
        );
        const inside = (v) => [v[0] - out[0] * eaves, v[1] - out[1] * eaves];
        this.face(
          [
            [...at(...inside(p), yp - 0.16), 0, 0],
            [...at(...inside(q), yq - 0.16), run, 0],
            [...at(...q, yq - 0.16), run, eaves],
            [...at(...p, yp - 0.16), 0, eaves],
          ],
          { ...look, skin: cell.plain, paint: paint.map((v) => v * 0.8) },
        );
      }
    }
    const skin = kind ? (dice % 3 ? cell.tile : cell.oldTile) : cell.slab;
    const [hw, hd] = [w / 2 + eaves, d / 2 + eaves];
    // each pitch of the roof as a rectangle of the plan, its lowest edge first.
    const pitches = [
      [[-hw, hd, hw, hd, hw, -hd, -hw, -hd]],
      [
        [-hw, hd, hw, hd, hw, 0, -hw, 0],
        [hw, -hd, -hw, -hd, -hw, 0, hw, 0],
      ],
      [
        [hw, hd, hw, -hd, 0, -hd, 0, hd],
        [-hw, -hd, -hw, hd, 0, hd, 0, -hd],
      ],
      [[-hw, -hd, -hw, hd, hw, hd, hw, -hd]],
      [[-hw, hd, hw, hd, hw, -hd, -hw, -hd]],
    ][kind];
    for (const p of pitches) {
      const run = Math.hypot(p[2] - p[0], p[3] - p[1]),
        up = Math.hypot(p[4] - p[2], p[5] - p[3], lift(p[4], p[5]) - lift(p[2], p[3]));
      const flip = lift(p[4], p[5]) < lift(p[0], p[1]);
      this.face(
        [0, 1, 2, 3].map((i) => [
          ...at(p[i * 2], p[i * 2 + 1], high + 0.05 + lift(p[i * 2], p[i * 2 + 1])),
          i === 1 || i === 2 ? run : 0,
          i > 1 !== flip ? up : 0,
        ]),
        { ...look, skin, paint: [255, 255, 255], bay: BAY, storey: BAY },
      );
    }
    if (dice % 2 && Math.min(w, d) > 4) {
      const u = (((dice >> 3) % 7) / 7 - 0.5) * w * 0.7,
        v = (((dice >> 5) % 5) / 5 - 0.5) * d * 0.7,
        [px, , pz] = at(u, v, 0),
        base = high + lift(u, v);
      this.box({ x: px, z: pz, w: 0.9, d: 0.6, turn, low: base - 0.4, high: base + 1.3, sides, top: false, skin: cell.plain, paint, fine: 0.5 });
      this.box({ x: px, z: pz, w: 1.1, d: 0.8, turn, low: base + 1.3, high: base + 1.45, sides, top: false, skin: cell.tile, fine: 0.5 });
    }
  }

  // lay out the light and write the buffers. `size` is the width of the picture
  // of the light in texels, `fine` says how many texels a metre gets.
  finish(size) {
    for (const f of this.faces) {
      const along = f.corners.map((c) => c[3]),
        up = f.corners.map((c) => c[4]);
      f.low = [Math.min(...along), Math.min(...up)];
      f.span = [Math.max(...along) - f.low[0], Math.max(...up) - f.low[1]];
      f.chart = f.span.map((v) => Math.min(size, Math.ceil(v * f.fine - 0.01) + 1));
    }
    // shelves, tallest first. the sort is stable, so every machine gets the same plan.
    let [x, y, shelf] = [0, 0, 0];
    for (const f of [...this.faces].sort((a, b) => b.chart[1] - a.chart[1] || b.chart[0] - a.chart[0])) {
      if (x + f.chart[0] > size) [x, y, shelf] = [0, y + shelf, 0];
      f.spot = [x, y];
      x += f.chart[0];
      shelf = Math.max(shelf, f.chart[1]);
    }
    const rows = y + shelf;
    const count = this.faces.reduce((n, f) => n + f.corners.length, 0);
    const mesh = {
      position: new Float32Array(count * 3),
      normal: new Int8Array(count * 4),
      coord: new Float32Array(count * 2),
      spot: new Float32Array(count * 2),
      paint: new Uint8Array(count * 4),
      skin: new Uint8Array(count * 4),
      index: [],
      // the faces that stand in still water once more, for their mirror.
      sunk: [],
      size: [size, rows],
    };
    let i = 0;
    for (const f of this.faces) {
      const [a, b, c] = f.corners,
        n = unit(cross(sub(b, a), sub(c, a)));
      for (let k = 2; k < f.corners.length; k++) for (const list of f.mirror ? [mesh.index, mesh.sunk] : [mesh.index]) list.push(i, i + k - 1, i + k);
      for (const [px, py, pz, u, v] of f.corners) {
        mesh.position.set([px, py, pz], i * 3);
        mesh.normal.set(n.map((value) => Math.round(value * 127)), i * 4);
        mesh.coord.set([u / f.bay, v / f.storey], i * 2);
        // the light sits in the middle of the texels, so neighbours never mix.
        for (let k = 0; k < 2; k++) {
          const t = f.span[k] ? ([u, v][k] - f.low[k]) / f.span[k] : 0;
          mesh.spot[i * 2 + k] = f.spot[k] + 0.5 + t * (f.chart[k] - 1);
        }
        mesh.paint.set([...f.paint, f.shutter], i * 4);
        mesh.skin.set([f.skin, f.dice & 255, f.street, f.glow], i * 4);
        i++;
      }
    }
    mesh.index = new Uint32Array(mesh.index);
    mesh.sunk = new Uint32Array(mesh.sunk);
    return mesh;
  }
}
