import { panel, weather } from "../../armco.js";
import * as T from "../../three.js";
import { bleacher } from "../grandstands.js";
import { local } from "../kit.js";
import { stand } from "../sites.js";

// what stands at the circuit of austin. the laser points of 2017 give each place, width and height, and the
// picture of august 2024 gives what came later. colours and the parts between the points are a guess.
const white = 0xe9e9e4,
  steel = 0x8b9297,
  dark = 0x2c3136,
  concrete = 0xb7b3a8,
  crimson = 0x9e1b1c,
  pane = 0x24333d;

// a place on the map that looks to `turn`, in degrees from the east to the south.
const facing = (x, z, y, turn) => ({ x, z, y, h: (turn * Math.PI) / 180 });

// a lattice between two points: its lower and upper chords on both sides, posts and diagonals.
function lattice({ beam }, a, b, { deep, wide, bay = 3, r = 0.16, colour = steel, range = 900 }) {
  const way = b.clone().sub(a),
    n = Math.max(1, Math.round(way.length() / bay)),
    out = new T.Vector3(-way.z, 0, way.x).normalize().multiplyScalar(wide / 2);
  const at = (i, side, up) => a.clone().addScaledVector(way, i / n).addScaledVector(out, side).add(new T.Vector3(0, up, 0));
  for (const side of [-1, 1]) {
    for (const up of [0, deep]) beam(at(0, side, up), at(n, side, up), r * 1.4, colour, false, range + 500);
    for (let i = 0; i < n; i++) {
      beam(at(i, side, 0), at(i, side, deep), r, colour, false, range);
      beam(at(i, side, i % 2 ? deep : 0), at(i + 1, side, i % 2 ? 0 : deep), r, colour, false, range);
    }
    beam(at(n, side, 0), at(n, side, deep), r, colour, false, range);
  }
  for (let i = 0; i <= n; i++) for (const up of [0, deep]) beam(at(i, -1, up), at(i, 1, up), r * 0.8, colour, false, 420);
}

// four legs with a cross between them.
function pylon({ beam }, p, low, high, wide, colour = steel, range = 900) {
  const corner = (i, up) => local(p, i & 1 ? wide / 2 : -wide / 2, up, i & 2 ? wide / 2 : -wide / 2);
  const n = Math.max(1, Math.round((high - low) / wide));
  for (let i = 0; i < 4; i++) beam(corner(i, low), corner(i, high), 0.2, colour, false, range + 500);
  for (let k = 0; k < n; k++) {
    const u = low + ((high - low) * k) / n,
      v = low + ((high - low) * (k + 1)) / n;
    for (const [i, j] of [[0, 1], [1, 3], [3, 2], [2, 0]]) {
      beam(corner(k % 2 ? i : j, u), corner(k % 2 ? j : i, v), 0.12, colour, false, 620);
      beam(corner(i, v), corner(j, v), 0.12, colour, false, 620);
    }
  }
}

// a sheet from rows of points, seen from both sides.
function sheet(ctx, rows, material, range = 0) {
  const pos = [],
    uv = [],
    idx = [],
    n = rows[0].length;
  rows.forEach((row, i) =>
    row.forEach((p, j) => {
      pos.push(p.x, p.y, p.z);
      uv.push(j / (n - 1), i / (rows.length - 1));
      if (i && j) {
        const k = i * n + j;
        idx.push(k - n - 1, k - n, k, k - n - 1, k, k - 1);
      }
    }),
  );
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(idx);
  geometry.computeVertexNormals();
  return ctx.mesh(geometry, material, range);
}

const cloth = (color = 0xf3f2ec, emissive = 0x5e6063) => new T.MeshLambertMaterial({ color, emissive, side: T.DoubleSide });

// glass between posts, with a pale floor line. one picture is six metres of a storey.
function windows(texture) {
  const map = panel(512, 256, (c) => {
    c.fillStyle = "#2a3b46";
    c.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 4; i++) {
      const sky = c.createLinearGradient(0, 0, 0, 256);
      sky.addColorStop(0, "#6f8ea1");
      sky.addColorStop(0.55, i % 2 ? "#42596a" : "#36505f");
      sky.addColorStop(1, "#1d2b34");
      c.fillStyle = sky;
      c.fillRect(i * 128 + 5, 16, 118, 226);
    }
    c.fillStyle = "#c9ccca";
    c.fillRect(0, 0, 512, 14);
    c.fillRect(0, 244, 512, 12);
    for (let i = 0; i <= 4; i++) c.fillRect(i * 128 - 3, 0, 6, 256);
  });
  map.wrapS = map.wrapT = T.RepeatWrapping;
  return weather(new T.MeshLambertMaterial({ map, side: T.DoubleSide }), texture("wear"));
}

// the stand along the start: a low tier at the fence, a terrace, a storey of glass, the steep upper tier, and over it
// a white roof of cloth whose front edge hangs in bows between its frames.
function main(ctx, people, glass) {
  const { track, block, beam, quad, paint, clear } = ctx,
    turn = -54.5,
    long = 137,
    p = facing(76, 90, 0, turn);
  const spot = (side) => ({ x: p.x + side * Math.cos(p.h), z: p.z + side * Math.sin(p.h) });
  bleacher(ctx, people, stand(track, { ...spot(7), y: 156, turn, length: long, rows: 10, first: 0.9, rise: 0.27, seats: "steel" }));
  // in the afternoon the sun stands behind the roof, so nobody in the upper tier sits in it.
  const shaded = { ...people, seat: (p, side, along, foot) => people.seat(p, side, along, foot, 0, 0.5) };
  bleacher(ctx, shaded, stand(track, { ...spot(-1), y: 159, turn, length: long, rows: 23, first: 4.2, rise: 0.4, seats: "steel" }));
  clear({ ...spot(-15), h: p.h }, 40, long + 6);
  // the terrace and the rooms below the upper tier.
  block(p, -14, 0, 152, 25, 7, long + 2, concrete, 0, 1400);
  for (let a = -long / 2; a < long / 2 - 1; a += 6) quad(glass, local(p, -4.4, 159, a), local(p, -4.4, 159, a + 6), local(p, -4.4, 162.6, a + 6), local(p, -4.4, 162.6, a), 0, 0, 1, 1, 900);
  // the back wall: four floors behind a skin of thin ribs.
  block(p, -29.5, 0, 153, 8.6, 25.4, long, 0xa9adab, 0, 1600);
  for (const y of [163, 167, 171.5, 175.5]) block(p, -34, 0, y, 0.9, 0.5, long + 0.6, white, 0, 1200);
  for (let a = -long / 2; a <= long / 2; a += long / 36) block(p, -34.1, a, 158, 0.35, 20, 0.22, steel, 0, 700);
  block(p, -41.5, 0, 162.4, 15, 0.7, long - 12, white, 0, 1100);
  for (let a = -long / 2 + 8; a < long / 2; a += 12) block(p, -48, a, 153, 0.35, 9.4, 0.35, steel, 0, 500);
  // the roof.
  const bays = 9,
    wide = long / bays,
    rows = [];
  for (let i = 0; i <= 8; i++) {
    const u = i / 8,
      row = [];
    for (let j = 0; j <= bays * 6; j++) {
      const t = (j % 6) / 6,
        bow = Math.sin(Math.PI * t);
      row.push(local(p, -bow * 2.6 * (1 - u) - 25 * u, 178.4 - 2.6 * u - bow * (1.5 - 0.9 * u), (j / 6) * wide - long / 2));
    }
    rows.push(row);
  }
  sheet(ctx, rows, cloth());
  for (let k = 0; k <= bays; k++) {
    const a = k * wide - long / 2;
    beam(local(p, 0.5, 178.3, a), local(p, -26, 175.6, a), 0.5, white, false, 1500);
    beam(local(p, -4, 177.6, a), local(p, -25.5, 170, a), 0.34, white, false, 1100);
    beam(local(p, -25, 163, a), local(p, -25, 178.4, a), 0.6, white, false, 1300);
    if (k < bays) for (let i = 0; i < 6; i++) beam(rows[0][k * 6 + i], rows[0][k * 6 + i + 1], 0.16, white, false, 900);
  }
  // the low rows on both sides of it.
  bleacher(ctx, people, stand(track, { x: -2, z: 35, y: 158, turn, length: 52, rows: 7, first: 1.4, rise: 0.3, seats: "steel" }));
  bleacher(ctx, people, stand(track, { x: 183.5, z: 174.5, y: 157.4, turn, length: 116, rows: 7, first: 1.4, rise: 0.3, seats: "steel" }));
}

// the pits lie on the left: a wall, the lane, and the long house with two floors of glass over its garages.
function pits(ctx, glass) {
  const { block, beam, quad, paint, clear } = ctx,
    long = 362,
    p = facing(161, 83, 155, 127.4),
    team = [0x1d3f72, 0xb3261e, 0xd9d9d2, 0x23705a, 0xc87a1c, 0x2b2f35, 0x5b8db8, 0x7b1f3a, 0x3f6f3b, 0x8d9094, 0x1b6f86];
  const half = long / 2;
  clear({ ...local(p, -12.5), h: p.h }, 30, long);
  // the lane: a fast one at the wall, a line, and the place before the garages.
  for (let a = -half - 20; a < half; a += 14) {
    const b = Math.min(a + 14, half + 20);
    const strip = (from, to, up, colour, range) => quad(paint(colour), local(p, from, up, a), local(p, from, up, b), local(p, to, up, b), local(p, to, up, a), 0, 0, 1, 1, range);
    strip(0, 21.6, 0.02, 0x4b4d4f, 1100);
    strip(11.7, 11.85, 0.05, 0xdeded8, 500);
    strip(0, 6, 0.04, 0x9a9a94, 900);
  }
  // the garages.
  const bays = 34,
    span = long / bays;
  for (let i = 0; i < bays; i++) {
    const a = -half + (i + 0.5) * span,
      tint = team[Math.floor(i / 3.1) % team.length];
    block(p, -12.6, a, -3, 24.6, 8.2, span + 0.05, 0xc4c4bd, 0, 1500);
    for (const d of [-0.25, 0.25]) {
      block(p, -0.18, a + d * span, 0, 0.3, 3.7, span * 0.42, 0x15191d, 0, 800);
      block(p, 0.05, a + d * span, 3.5, 0.3, 0.6, span * 0.45, tint, 0, 800);
    }
    block(p, 0.3, a + span / 2, 0, 0.7, 5.2, 0.55, white, 0, 800);
    // two floors of glass, each behind a balcony.
    for (const [side, y, up] of [[-3.2, 5.8, 4.2], [-3.2, 10.5, 4]]) {
      quad(glass, local(p, side, y, a - span / 2), local(p, side, y, a + span / 2), local(p, side, y + up, a + span / 2), local(p, side, y + up, a - span / 2), 0, 0, span / 6, 1, 1500);
      const back = -25.1;
      quad(glass, local(p, back, y, a + span / 2), local(p, back, y, a - span / 2), local(p, back, y + up, a - span / 2), local(p, back, y + up, a + span / 2), 0, 0, span / 6, 1, 1100);
    }
    for (const y of [5.2, 10]) {
      block(p, -12.2, a, y, 25.8, 0.6, span + 0.05, white, 0, 1500);
      block(p, 0.55, a, y + 1.5, 0.07, 0.08, span, steel, 0, 420);
      block(p, 0.55, a, y + 0.75, 0.04, 0.65, span, 0x9fb4ba, 0, 520);
    }
    beam(local(p, 1.6, 10.6, a + span / 2), local(p, 3.4, 15, a + span / 2), 0.24, steel, true, 700);
  }
  // the inside is dark behind the glass, and a thin roof reaches out over all of it.
  block(p, -14.1, 0, 5.8, 21, 9.3, long - 1, pane, 0, 1500);
  block(p, -10.6, 0, 14.9, 30.4, 0.45, long + 5, white, 0, 2200);
  block(p, 4.7, 0, 14.75, 0.35, 0.75, long + 5, 0xc9ccca, 0, 1800);
  for (const end of [-1, 1]) block(p, -12.6, end * (half - 0.2), 5.2, 24.6, 9.8, 0.5, 0xb9bcb8, 0, 1600);
  // the stands of the teams on the wall.
  for (let i = 0; i < 11; i++) {
    const a = -half + 60 + i * 27;
    block(p, 20.4, a, 0, 1.9, 0.9, 8.6, 0x373c42);
    block(p, 20.4, a, 2.7, 2.8, 0.2, 9, dark);
    block(p, 19.1, a, 2.3, 0.2, 0.5, 9, team[i]);
    for (const end of [-4.2, 0, 4.2]) block(p, 20.4, a + end, 0.9, 0.2, 1.8, 0.13, steel);
  }
  // the hall behind the last bend, a low house at the way out, and the mast of its flag.
  const west = facing(2, -84, 155, 37.4);
  clear(west, 56, 60);
  block(west, 0, 0, -3, 46, 10.9, 52, 0xc6c8c3, 0, 1500);
  block(west, 0, 0, 7.9, 47, 0.5, 53, white, 0, 1500);
  block(facing(357, 209, 155, 127.4), 0, 0, -3, 12, 7.5, 32, 0xcfcfc8, 0, 900);
}

// the tower. two shafts of stairs and lifts carry a platform 70 metres up. a veil of thin red tubes leaves its roof,
// follows the shafts down, bends away and spreads out over the stage as a fan.
function tower(ctx) {
  const { block, beam, clear, mesh } = ctx,
    ground = 161.5,
    // to the right of p lies the stage.
    p = facing(420.4, -90.6, 0, 227.7);
  clear(p, 24, 24);
  // the veil in a cut from the front of the platform to the stage, and how far it reaches to each side.
  const cut = [
    [-18.5, 237, 5.2], [-13, 238.2, 5.2], [-6, 238, 5.2], [-1.5, 236.8, 5.2], [0.6, 234.6, 5.2], [0.9, 228, 5.1], [1.4, 218, 4.9], [2.4, 210, 4.7],
    [3.4, 202, 4.5], [4.2, 195, 4.4], [4.9, 188.5, 4.6], [6.6, 184, 5.6], [9.4, 181, 7.4], [13, 179.9, 9.8], [22, 179.9, 14.5], [36, 180.4, 21.5], [50, 180.9, 27.5], [66, 181.3, 31],
  ];
  const curve = new T.CatmullRomCurve3(cut.map(([t, y, w]) => new T.Vector3(t, y, w)), false, "centripetal");
  const tubes = 21,
    red = new T.MeshLambertMaterial({ color: crimson, emissive: 0x120202 });
  const points = curve.getSpacedPoints(64);
  for (let i = 0; i < tubes; i++) {
    const side = (i / (tubes - 1)) * 2 - 1;
    const line = points
      // the outer tubes of the fan end earlier, so its front edge is an arc.
      .filter(({ x }) => x < 66 - 13 * side * side)
      .map(({ x, y, z }) => local(p, x, y, side * z));
    mesh(new T.TubeGeometry(new T.CatmullRomCurve3(line), line.length, 0.17, 5), red, 0);
  }
  // rings hold the tubes together.
  for (let k = 3; k < 62; k += 3) {
    const { x, y, z } = points[k];
    const reach = x > 53 ? Math.sqrt(Math.max(0, (66 - x) / 13)) : 1;
    beam(local(p, x, y, -z * reach), local(p, x, y, z * reach), 0.16, crimson, false, 1300);
  }
  // the shafts with their landings, every 7.3 metres.
  for (const a of [-3.1, 3.1]) {
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) beam(local(p, -2 + 1.7 * i, ground, a + 1.5 * j), local(p, -2 + 1.7 * i, 232, a + 1.5 * j), 0.3, 0xb9bcb8, false, 2400);
    block(p, -2, a, ground, 2.1, 70, 1.9, 0x59626a, 0, 2400);
    for (let y = ground + 7.3; y < 230; y += 7.3) {
      block(p, -1.4 + 0.3 * ((230 - y) / 30), a, y, 5, 0.3, 4, 0xc9ccca, 0, 1500);
      beam(local(p, -3.7, y - 7.3, a - 1.5), local(p, -3.7, y, a + 1.5), 0.13, 0xb9bcb8, false, 900);
      beam(local(p, -0.3, y - 7.3, a + 1.5), local(p, -0.3, y, a - 1.5), 0.13, 0xb9bcb8, false, 900);
    }
  }
  for (let y = ground + 7.3; y < 230; y += 14.6) beam(local(p, -2, y, -1.4), local(p, -2, y, 1.4), 0.3, 0xb9bcb8, false, 1200);
  // the platform reaches out to the other side. its floor is partly glass.
  block(p, -7.6, 0, 231.2, 16.4, 0.6, 10.6, 0xd7d9d5, 0, 3000);
  for (const [side, w, along, d] of [[-15.7, 0.12, 0, 10.6], [-7.6, 16.4, 5.25, 0.12], [-7.6, 16.4, -5.25, 0.12]]) block(p, side, along, 231.8, w, 1.4, d, 0x9fb4ba, 0, 1500);
  for (const a of [-4.6, 4.6]) {
    beam(local(p, -4.2, 224, a), local(p, -14.6, 231.2, a), 0.4, 0xb9bcb8, false, 2000);
    beam(local(p, -15.2, 231.8, a), local(p, -15.2, 237.4, a), 0.22, 0xb9bcb8, false, 2000);
  }
}

// the open theatre at the foot of the tower: the stage below its white roof, and a bowl of red seats around it.
function theatre(ctx) {
  const { block, beam, clear, paint } = ctx,
    p = facing(385, -130, 0, 227.7);
  clear(p, 40, 62);
  const roof = [];
  for (let i = 0; i <= 6; i++) {
    const row = [];
    for (let j = 0; j <= 14; j++) {
      const a = (j / 14) * 2 - 1,
        half = 12.6 * Math.sqrt(1 - 0.72 * a * a);
      row.push(local(p, ((i / 6) * 2 - 1) * half, 177.6 - 0.9 * a * a - 0.5 * ((i / 6) * 2 - 1) ** 2, a * 23));
    }
    roof.push(row);
  }
  sheet(ctx, roof, cloth(0xe4e5e2));
  block(p, -2, 0, 159, 22, 2.2, 44, 0x3a3d40, 0, 1200);
  block(p, -14, 0, 161, 1, 9, 46, 0x25282b, 0, 1200);
  block(p, -21, 0, 159, 14, 9, 40, concrete, 0, 1200);
  for (const a of [-21, 21]) for (const side of [-8, 7]) beam(local(p, side, 160, a), local(p, side, 177, a), 0.5, dark, false, 1200);
  // rows of seats in the arc of the bowl, in sectors with ways between them.
  const seats = paint(0x8f2a26),
    way = paint(concrete);
  const { quad } = ctx,
    rows = 26;
  const place = (r, a) => {
    const t = (227.7 + a) * (Math.PI / 180);
    return new T.Vector3(p.x + 12 * Math.cos(p.h) + r * Math.cos(t), 160.3 + (r - 20) * 0.088, p.z + 12 * Math.sin(p.h) + r * Math.sin(t));
  };
  for (let k = 0; k < 9; k++) {
    const from = -77 + k * 17.2;
    for (let i = 0; i < rows; i++) {
      const r = 20 + i * 2.05 + (i > 9 ? 5 : 0);
      for (let j = 0; j < 3; j++) {
        const a = from + 0.9 + j * 5.2,
          b = a + 5.2;
        const [u, v] = [place(r, a), place(r, b)];
        for (const q of [u, v]) q.y += 0.42;
        quad(seats, u, v, v.clone().setY(v.y + 0.5), u.clone().setY(u.y + 0.5), 0, 0, 1, 1, 900);
        quad(way, place(r - 0.9, a).setY(u.y - 0.32), place(r - 0.9, b).setY(v.y - 0.32), place(r + 1.2, b).setY(v.y - 0.3), place(r + 1.2, a).setY(u.y - 0.3), 0, 0, 1, 1, 1200);
      }
    }
  }
}

// the ways over the road for people: a deck between two trusses, with stairs in a tower.
function bridges(ctx) {
  const { block, beam, clear } = ctx;
  for (const [ax, az, bx, bz, foot, deck, top, low, tint] of [
    [644, -38.7, 680.7, 25.7, 164.6, 173.6, 176.5, 171.2, steel],
    [497.8, -158.6, 562, -178.7, 160.2, 168.1, 171.2, 166.6, 0xa9adab],
    [1441, -372, 1458, -318, 172.5, 181.8, 184.9, 180, steel],
  ]) {
    const a = new T.Vector3(ax, low, az),
      b = new T.Vector3(bx, low, bz),
      way = b.clone().sub(a),
      long = way.length();
    // p looks along the bridge.
    const p = { x: (ax + bx) / 2, z: (az + bz) / 2, y: 0, h: Math.atan2(way.x, -way.z) };
    lattice(ctx, a, b, { deep: top - low, wide: 3.4, bay: 3, r: 0.17, colour: tint, range: 1000 });
    block(p, 0, 0, deck - 0.35, 3.2, 0.35, long, concrete, 0, 1500);
    for (const side of [-1.6, 1.6]) block(p, side, 0, deck, 0.05, 1.3, long, 0x7d868b, 0, 700);
    // stairs in a black cage at each end.
    for (const end of [-1, 1]) {
      const at = { ...local(p, 0, 0, end * (long / 2 + 1.8)), h: p.h, y: 0 };
      clear(at, 8, 8);
      for (const side of [-1.7, 1.7]) for (const along of [-1.6, 1.6]) block(at, side, along, foot - 3, 0.24, top - foot + 5.4, 0.24, dark, 0, 1200);
      block(at, 0, 0, top + 2.3, 3.8, 0.25, 3.6, dark, 0, 1200);
      for (let y = foot + 1.9, k = 0; y < deck; y += 1.9, k++) {
        block(at, k % 2 ? 1.2 : -1.2, 0, y, 1.2, 0.16, 3.2, 0x5b6166, 0, 700);
        beam(local(at, k % 2 ? 1.2 : -1.2, y - 1.9, -0.8), local(at, k % 2 ? -1.2 : 1.2, y, -0.8), 0.5, 0x5b6166, false, 700);
      }
      for (const side of [-1.5, 1.5]) block(p, side, end * (long / 2 - 3), foot - 3, 0.5, low - foot + 3, 0.5, 0x9a9d9b, 0, 900);
    }
  }
  // the slope at the inner end of the first one, and the straight way to the second.
  beam(new T.Vector3(681, 173.3, 26), new T.Vector3(694.4, 172, 44.4), 0.5, concrete, false, 900);
  const [c, d] = [new T.Vector3(463, 167.6, -147.4), new T.Vector3(497.8, 167.9, -158.6)];
  for (const side of [-1.1, 0, 1.1]) beam(c.clone().add(new T.Vector3(side * 0.3, 0, side)), d.clone().add(new T.Vector3(side * 0.3, 0, side)), 0.6, concrete, false, 900);
}

// boxes of lattice over the road, for lamps and cameras: metres after the line, the side of the tower, from and to.
const gantries = [[763, 1, -12, 14], [1583, -1, -14, 12], [2413, 1, -12, 13], [3383, 1, -13, 13], [5235, 1, -1.8, 13]];

function lights(ctx) {
  const { track, block } = ctx;
  for (const [s, side, from, to] of gantries) {
    const at = track.at(s),
      p = { ...at },
      foot = side > 0 ? to : from;
    lattice(ctx, local(p, from, 5.8), local(p, to, 5.8), { deep: 2, wide: 1.6, bay: 2, r: 0.11, colour: 0x767d82, range: 800 });
    pylon(ctx, { ...local(p, foot + side * 1.1), y: at.y + at.bank * foot, h: at.h }, -2, 7.8, 2.2, 0x767d82, 900);
    for (let d = from + 2; d < to - 1; d += 4) block(p, d, 0, 5.3, 0.7, 0.45, 0.5, dark, 0, 420);
  }
}

// white halls and tents, from above: the middle, the height of the ground, the turn, then width, height and length.
const halls = [
  [627, -78, 163.4, 340, 26, 7, 38, 0xf1f1ec],
  [742, 72, 171.8, 25, 22, 6, 46, 0xeeeee9],
  [985, -212, 163, 60, 14, 6.5, 54, 0xf1f1ec],
  [495, -477, 159.4, 97, 26, 7.5, 88, 0xf3f3ee],
  [426, -466, 158.5, 131, 9, 4.5, 28, 0xf1f1ec],
  [504, 499, 190.5, 199, 25, 4.5, 28, 0xd9d6cc],
  [207, 200, 157, 125.5, 12, 6, 24, 0xf3f3ee],
  [255, 226, 157, 125.5, 28, 7, 60, 0xf3f3ee],
  [772, -372, 161, 12, 26, 5.5, 52, 0xeeeee9],
];

function tents({ block, clear, quad, paint }, ground) {
  for (const [x, z, , turn, wide, high, long, colour] of halls) {
    const p = facing(x, z, ground(x, z), turn);
    clear(p, wide + 2, long + 2);
    block(p, 0, 0, -2, wide, high * 0.72 + 2, long, colour, 0, 1300);
    // a roof with a low ridge along its middle.
    const eave = high * 0.72;
    for (const side of [-1, 1]) {
      const [a, b] = [-long / 2, long / 2];
      quad(paint(0xfbfbf7), local(p, (side * wide) / 2, eave, a), local(p, (side * wide) / 2, eave, b), local(p, 0, high, b), local(p, 0, high, a), 0, 0, 1, 1, 1500);
    }
    for (const a of [-long / 2, long / 2]) quad(paint(colour), local(p, -wide / 2, eave, a), local(p, wide / 2, eave, a), local(p, 0, high, a), local(p, 0, high, a), 0, 0, 1, 1, 1100);
    for (let a = -long / 2 + 3; a < long / 2; a += 6) for (const side of [-1, 1]) block(p, (side * (wide + 0.1)) / 2, a, 0.4, 0.1, eave * 0.62, 3.6, 0x56656f, 0, 500);
  }
}

export async function buildings(ctx, people, ground) {
  const glass = windows(ctx.texture);
  main(ctx, people, glass);
  await ctx.turn();
  pits(ctx, glass);
  await ctx.turn();
  tower(ctx);
  theatre(ctx);
  await ctx.turn();
  bridges(ctx);
  lights(ctx);
  tents(ctx, ground);
}
