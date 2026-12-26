import * as T from "../../three.js";
import { panel } from "../../armco.js";
import { local, onRoad } from "../kit.js";
import { frame, pairs, route } from "./parts.js";
import { brim } from "./river.js";

// what stands on and beside the island. the plans are read from the open picture of 2018, and the heights from the
// survey of 2023. how the fronts look between the ground and the roof is an estimate. nothing here carries a name.
const white = 0xe2e4e2,
  wood = 0xa67c50,
  pane = 0x31424b,
  ink = 0x1f252b,
  steel = 0x66767a,
  concrete = 0xa7a49d;

// the road bridge from the island to its neighbour crosses the lap before turn 8.
function bridge({ track, block }) {
  const line = [[-800, -930], [-590, -885], [-530, -872], [-470, -859], [-400, -845], [-281, -827]];
  const deck = 20.1,
    road = track.at(1930);
  for (let i = 1; i < line.length; i++) {
    const [[ax, az], [bx, bz]] = [line[i - 1], line[i]];
    const long = Math.hypot(bx - ax, bz - az);
    const p = { x: (ax + bx) / 2, y: deck, z: (az + bz) / 2, h: Math.atan2(bx - ax, az - bz) };
    block(p, 0, 0, -0.35, 23, 0.35, long + 0.6, 0x54575a, 0, 1500);
    for (const side of [-1, 1]) {
      block(p, side * 11.6, 0, -1.7, 0.5, 2.0, long + 0.6, 0x8f9a98, 0, 1500);
      block(p, side * 11.6, 0, 1.25, 0.12, 0.12, long + 0.6, steel, 0, 700);
      block(p, side * 5.5, 0, -1.9, 0.6, 1.6, long, 0x5e6a69, 0, 900);
      for (let a = -long / 2; a < long / 2; a += 3) block(p, side * 11.6, a, 0.3, 0.1, 1, 0.1, steel, 0, 320);
    }
    // the columns leave the lap free.
    for (let a = -long / 2 + 8; a < long / 2; a += 34) {
      const x = p.x + a * Math.sin(p.h),
        z = p.z - a * Math.cos(p.h);
      if (Math.hypot(x - road.x, z - road.z) < 15) continue;
      block(p, 0, a, -18, 15, 16.3, 1.6, concrete, 0, 1100);
    }
  }
}

// the round lattice: every edge of a sphere of triangles is one thin bar.
function dome(ctx) {
  const radius = 37.6,
    ball = new T.IcosahedronGeometry(radius, 6),
    middle = new T.Vector3(-680.6, 15.5 + 60.3 - radius, -1555.4);
  const place = ball.attributes.position,
    bars = new Map(),
    [a, b, up] = [new T.Vector3(), new T.Vector3(), new T.Vector3(0, 1, 0)];
  const name = (v) => v.toArray().map((n) => Math.round(n * 20)).join();
  for (let i = 0; i < place.count; i += 3)
    for (let k = 0; k < 3; k++) {
      a.fromBufferAttribute(place, i + k);
      b.fromBufferAttribute(place, i + ((k + 1) % 3));
      if (Math.min(a.y, b.y) < 15.5 - middle.y) continue;
      const key = [name(a), name(b)].sort().join("|");
      if (!bars.has(key)) bars.set(key, [a.clone(), b.clone()]);
    }
  const mesh = new T.InstancedMesh(new T.BoxGeometry(0.34, 1, 0.34), new T.MeshStandardMaterial({ color: 0xb9c2c4, roughness: 0.55, metalness: 0.3 }), bars.size);
  const way = new T.Vector3(),
    turn = new T.Quaternion(),
    size = new T.Vector3(1, 1, 1),
    matrix = new T.Matrix4();
  [...bars.values()].forEach(([from, to], i) => {
    way.subVectors(to, from);
    size.y = way.length();
    turn.setFromUnitVectors(up, way.normalize());
    mesh.setMatrixAt(i, matrix.compose(from.clone().add(to).multiplyScalar(0.5), turn, size));
  });
  mesh.position.copy(middle);
  mesh.name = "dome";
  ctx.structure(mesh, 2400);
}

// a wall of floors: glass between bands, with a post for every bay.
function floors(glass, band, post, posts) {
  const map = panel(128, 128, (c) => {
    c.fillStyle = glass;
    c.fillRect(0, 0, 128, 128);
    c.fillStyle = band;
    c.fillRect(0, 0, 128, 44);
    c.fillStyle = post;
    for (let i = 0; i < posts; i++) c.fillRect((i * 128) / posts, 0, posts > 2 ? 5 : 9, 128);
  });
  return new T.MeshLambertMaterial({ map, side: T.DoubleSide });
}

// an upright wall round some corners, with its picture repeated along it and up it.
function wall(ctx, material, corners, foot, top, wide, high, range, lean = 0) {
  const middle = corners.reduce((m, [x, z]) => [m[0] + x / corners.length, m[1] + z / corners.length], [0, 0]);
  const at = ([x, z], y, f) => new T.Vector3(x + (middle[0] - x) * f, y, z + (middle[1] - z) * f);
  for (const [a, b] of pairs([...corners, corners[0]]))
    ctx.quad(material, at(a, foot, 0), at(b, foot, 0), at(b, top, lean), at(a, top, lean), 0, 0, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / wide), Math.max(1, Math.round((top - foot) / high)), range);
}
const lid = (ctx, color, [a, b, c, d = c], y, range) =>
  ctx.quad(ctx.paint(color), ...[a, b, c, d].map(([x, z]) => new T.Vector3(x, y, z)), 0, 0, 1, 1, range);

// the casino. a round house whose white fins lean out to a wide ring and back again, a white tower with a mast, a flat
// house of two triangles beside the pool, and over the water a block of gold glass that grows narrower to its roof.
// the plan and the heights are measured, and the parts between them follow photographs.
function casino(ctx) {
  const { solid } = ctx,
    range = 2200;
  const [cx, cz] = [-240, -606];
  const { bar, finish } = frame(ctx);
  const spot = (r, h, y) => new T.Vector3(cx + r * Math.sin(h), y, cz - r * Math.cos(h));
  const fins = (count, r, foot, s, top, wide, deep) => {
    for (let i = 0; i < count; i++) {
      const h = (i / count) * 2 * Math.PI;
      bar(spot(r, h, foot), spot(s, h, top), wide, deep, white);
    }
  };
  // white fins with a dark gap as wide as they are.
  fins(108, 28, 13, 39, 28.6, 0.62, 1.7);
  fins(108, 39, 28.4, 29.6, 38.8, 0.66, 1.2);
  fins(72, 29.2, 38.6, 29.25, 48.4, 0.7, 0.7);
  for (const [r, y, tall, wide] of [[39, 28.5, 0.7, 1.4], [29.4, 38.7, 0.8, 0.9], [29.2, 43.6, 1.3, 0.7], [29.3, 48.3, 1.1, 0.8]])
    for (let i = 0; i < 54; i++) bar(spot(r, (i / 54) * 2 * Math.PI, y), spot(r, ((i + 1) / 54) * 2 * Math.PI, y), wide, tall, white);
  finish("fins of the casino", range);
  const drum = (r, s, foot, top, color) => {
    const shape = new T.CylinderGeometry(s, r, top - foot, 48);
    const mesh = new T.Mesh(shape, new T.MeshLambertMaterial({ color }));
    mesh.position.set(cx, (foot + top) / 2, cz);
    ctx.structure(mesh, range);
  };
  drum(26.6, 37.6, 12, 28.5, 0x39464c);
  drum(37.8, 28.4, 28.5, 38.8, 0x55626a);
  drum(28.6, 28.6, 38.7, 48.3, 0x6b767b);
  drum(28.9, 28.9, 48.2, 48.6, 0xc6c9c7);
  const at = (x, y, z) => new T.Vector3(x, y, z);
  solid(at(-242, 49.7, -604), 17, 3.6, 30, white, 0, 0, 0, range);
  // the tower for the stairs steps down to the water.
  solid(at(-250, 33, -576.5), 9, 42, 8, white, 0, 0, 0, range);
  solid(at(-243.5, 31, -580), 6, 38, 12, 0xd4d7d6, 0, 0, 0, range);
  solid(at(-257, 28, -578), 7, 31, 11, 0xd4d7d6, 0, 0, 0, range);
  solid(at(-248, 24, -569), 13, 23, 8, white, 0, 0, 0, range);
  solid(at(-250, 62, -577), 0.7, 18, 0.7, white, 0, 0, 0, range);
  const offices = floors("#33424c", "#e4e6e4", "#dfe2e1", 2);
  wall(ctx, offices, [[-262, -584], [-211, -584], [-211, -553], [-262, -553]], 9, 21.9, 5, 4.3, range);
  lid(ctx, 0xc3c7c6, [[-262, -584], [-211, -584], [-211, -553], [-262, -553]], 21.9, range);
  for (const [corners, foot, top] of [[[[-201, -606], [-158, -563], [-200, -565]], 9.5, 24.2], [[[-209, -672], [-211, -636], [-243, -659]], 12, 20.2]]) {
    wall(ctx, offices, corners, foot, top - 1.2, 5, 4.3, range);
    wall(ctx, ctx.paint(0xeceeec), corners, top - 1.2, top, 5, 2, range);
    lid(ctx, 0xc9cccb, corners, top, range);
  }
  solid(at(-254.5, 20.6, -552.5), 25, 23, 9, white, 0, 0, 0, range);
  solid(at(-256, 21, -535), 8, 4.6, 28, 0xd9dcdb, 0, 0, 0, range);
  // the golden glass stands on a dark floor over the water.
  const gold = floors("#8a6430", "#7d5a2b", "#d8d2c0", 4);
  const block = [[-284, -524.5], [-231, -524.5], [-231, -471.5], [-284, -471.5]];
  wall(ctx, ctx.paint(0x232a2e), [[-279, -519], [-236, -519], [-236, -477], [-279, -477]], 7, 17, 5, 5, range);
  wall(ctx, gold, block, 16.6, 35, 5.4, 3.7, range, 0.085);
  wall(ctx, ctx.paint(0xe9ebe9), block, 16, 17, 5, 5, range);
  wall(ctx, offices, [[-280, -520], [-235, -520], [-235, -476], [-280, -476]], 35, 38.6, 5, 3.6, range);
  lid(ctx, 0xdcdfdd, [[-282, -522.5], [-233, -522.5], [-233, -473.5], [-282, -473.5]], 35.1, range);
  lid(ctx, 0xb9bdbc, [[-280, -520], [-235, -520], [-235, -476], [-280, -476]], 38.6, range);
  // the flat white pavilion beside turn 7, with its pyramid of glass.
  const q = { x: -497, y: 14.3, z: -401, h: 0.05 };
  ctx.block(q, 0, 0, -1, 72, 7.6, 82, white, 0, 900);
  ctx.block(q, 0, 0, 1.2, 72.3, 2.6, 82.3, pane, 0, 900);
  for (let i = 0; i < 8; i++) ctx.block(q, 5, 0, 6.6 + i * 1.9, 34 - i * 4.2, 1.95, 34 - i * 4.2, i % 2 ? 0x9fb0b6 : 0x8ea2aa, 0, 900);
}

// the pool beside the casino, with four sails, a row of white posts and a bent bridge. the picture of 2018 has the plan
// and the survey the heights. how high the sails are is an estimate from a photograph. the water is in river.js.
function pool(ctx) {
  const { bar, finish } = frame(ctx),
    stone = 0xc4c2b9,
    range = 700;
  const at = (x, z, y) => new T.Vector3(x, y, z);
  // the wall to the lake, the bank beside the road, the low weir and the promenade.
  bar(at(-201, -555, 8.2), at(-106, -546.4, 8.2), 0.8, 5.6, concrete);
  bar(at(-120.7, -621, brim), at(-106.4, -546.4, brim), 0.6, 0.6, concrete);
  bar(at(-186, -618.6, brim), at(-119.4, -612, brim), 0.7, 0.36, 0x9aa3a1);
  bar(at(-197, -627.4, 11.2), at(-115.4, -620.4, 11.2), 0.8, 2, stone);
  ctx.quad(ctx.paint(stone), ...[[-197, -627.4], [-115.4, -620.4], [-116.6, -629.2], [-172, -630.7]].map(([x, z]) => at(x, z, 12.16)), 0, 0, 1, 1, range);
  const walk = route([-201, -561.5], [-184, -560], [-167, -558], [-155, -559.6], [-144, -563.4], [-133, -569.4], [-122, -578.2], [-114, -587.6], [-109, -595.6]);
  for (let s = 0; s < 103; s += 3.5)
    for (const [side, y, w, t, color] of [[0, 0.27, 4.8, 0.34, 0xc9cbc6], [-2.4, 0.42, 0.24, 0.62, white], [2.4, 0.42, 0.24, 0.62, white]])
      bar(walk(s, side, brim + y), walk(s + 3.7, side, brim + y), w, t, color);
  for (const [x, z] of [[-134.5, -620], [-135, -617], [-136, -611.5], [-137, -608], [-138, -605], [-139, -602.5], [-140.3, -599.8], [-141.5, -597], [-143, -594.2], [-144.8, -591.5], [-146.5, -589], [-148.3, -586.5], [-150.5, -584], [-152.6, -581.5], [-154.8, -579], [-157.4, -577]]) {
    bar(at(x, z, brim - 0.1), at(x, z, brim + 0.22), 0.9, 0.9, white);
    bar(at(x, z, brim), at(x, z, brim + 3), 0.2, 0.2, white);
  }
  // a sail rises in a hollow curve from its long foot to the tip above its mast.
  const tall = 8.8;
  for (const [ax, az, bx, bz] of [[-157.6, -620.8, -152, -622.6], [-162.4, -611.6, -155.6, -612.9], [-169, -603.9, -162.2, -603.8], [-177.4, -597.3, -171.1, -595.9]]) {
    const foot = (u, y) => at(ax + (bx - ax) * u, az + (bz - az) * u - 0.9 * (y / tall) ** 2, brim + 0.1 + y),
      edge = (u) => 0.35 + (tall - 0.35) * u ** 3;
    bar(at(ax, az, brim + 0.05), at(bx, bz, brim + 0.05), 0.8, 0.5, white);
    bar(foot(1, 0), foot(0.99, tall), 0.2, 0.2, white);
    for (let i = 0; i < 8; i++) {
      const [u, v] = [i / 8, (i + 1) / 8];
      ctx.quad(ctx.paint(0xf3f4f2), foot(u, 0), foot(v, 0), foot(v, edge(v)), foot(u, edge(u)), 0, 0, 1, 1, range);
    }
  }
  finish("pool of the casino", range);
}

// what goes over the road. the survey of 2023 has the place, the ends and the height of every beam and bridge.
function crossings(ctx) {
  const light = 0xc3cacb;
  // a beam of light steel tubes for cameras and signs: station, from, to, its top and how wide it is.
  for (const [s, from, to, top, wide] of [[870, -11.2, 9, 6.2, 0.9], [1112, -9, 8.6, 6.2, 0.9], [3428, -9.4, 11, 6.5, 2.8], [4073, -9, 23, 11, 2.8]]) {
    const p = ctx.track.at(s),
      { bar, lattice, finish } = frame(ctx);
    const at = (side, along, y) => local(p, side, y, along);
    lattice(at, from, to, 1.3, [-wide / 2, wide / 2], () => top - 1.1, () => top, 0.11, light);
    for (let a = from; a <= to; a += 2.6) for (const y of [top - 1.1, top]) bar(at(a, -wide / 2, y), at(a, wide / 2, y), 0.07, 0.07, light);
    for (const end of [from, to])
      for (const side of [-wide / 2, wide / 2]) {
        bar(at(end, side, -2), at(end, side, top), 0.16, 0.16, light);
        bar(at(end - Math.sign(end) * 1.1, side, -2), at(end - Math.sign(end) * 1.1, side, top - 1), 0.16, 0.16, light);
        for (let y = -0.5; y < top - 1.5; y += 1.4) bar(at(end, side, y), at(end - Math.sign(end) * 1.1, side, y + 1.4), 0.07, 0.07, light);
      }
    finish("beam over the road", 800);
  }
  // foot bridges on scaffolds: station, from, to, the floor, the top, how wide, the colour of its sides and of its edge.
  for (const [s, from, to, floor, top, wide, side, edge] of [[483, -16, 13.5, 5.2, 7.8, 5.4, 0x5d5b54, 0x2f5fae], [2240.5, -20, 23, 4.9, 7.2, 4.6, 0xb9c6cf, 0x8b979d]]) {
    const p = ctx.track.at(s),
      { bar, lattice, finish } = frame(ctx);
    const at = (a, along, y) => local(p, a, y, along);
    const middle = (from + to) / 2,
      long = to - from;
    bar(at(from, 0, floor - 0.2), at(to, 0, floor - 0.2), wide, 0.4, 0x6a6c69);
    for (const a of [-wide / 2, wide / 2]) {
      bar(at(from, a, floor - 0.25), at(to, a, floor - 0.25), 0.14, 0.5, edge);
      // boards close the sides, and the frame looks out above them.
      for (let k = from; k < to - 1; k += 2.45) bar(at(k, a, (floor + top) / 2 - 0.15), at(k + 2.45, a, (floor + top) / 2 - 0.15), 0.08, top - floor - 0.5, side);
      lattice(at, from, to, 2.45, [a * 1.04], () => floor, () => top, 0.09, light);
      for (const [b, c] of [[from, -9.3], [9.3, to]]) lattice(at, b, c, 1.6, [a], () => -1.5, () => floor - 0.4, 0.1, light);
    }
    bar(at(from, 0, top), at(to, 0, top), wide, 0.08, 0x73736d);
    finish("foot bridge", 900);
    if (s < 500) ctx.block(p, -10.6, -wide / 2 - 0.09, floor + 0.1, 2.6, 2.1, 0.06, 0xd9a04a, 0, 700);
    else ctx.sign(p, middle - 1.5, -wide / 2 - 0.12, floor + 0.25, Math.min(17, long), 1.7, ctx.label("BONNE   ROUTE", "#0d5a4a", "#faf6df", 10));
  }
  // the flat house behind boards of wood on the way to the hairpin.
  const p = ctx.track.at(2452.5);
  ctx.block(p, -22, 0, -1, 24.6, 7.2, 43, 0x8d9190, 0, 800);
  ctx.block(p, -9.55, 0, 0.3, 0.2, 5.9, 43.2, wood, 0, 800);
  for (let y = 0.6; y < 6.1; y += 0.42) ctx.block(p, -9.42, 0, y, 0.1, 0.1, 43.2, 0x7a5636, 0, 160);
}

// marmots live on the island, and they come out to watch the race. station, metres to the right, and where they look.
function marmots({ track, solid, stone }) {
  const fur = 0x5d4129,
    chest = 0x94704a;
  for (const [s, side, turn] of [[2664, 9.6, -1.4], [2667.5, 11.2, -0.6], [3893, 9.7, -1.9], [3896, 11.4, 2.4], [2060, -15, 1.2]]) {
    const p = track.at(s),
      h = p.h + turn;
    const at = (ahead, up) => onRoad(p, side, up).add({ x: ahead * Math.sin(h), y: 0, z: -ahead * Math.cos(h) });
    const part = (ahead, up, w, tall, deep, color, pitch = 0) => solid(at(ahead, up), w, tall, deep, color, h, pitch, 0, 260, stone);
    part(0, 0.17, 0.27, 0.4, 0.27, fur);
    part(0.04, 0.27, 0.2, 0.34, 0.19, chest);
    part(0.05, 0.49, 0.15, 0.15, 0.21, fur);
    part(0.13, 0.465, 0.08, 0.07, 0.08, 0x2b2019);
    part(-0.2, 0.05, 0.1, 0.08, 0.26, 0x3d2b1d, 0.3);
    for (const x of [-0.06, 0.06]) solid(at(0.13, 0.36).add({ x: x * Math.cos(h), y: 0, z: x * Math.sin(h) }), 0.05, 0.14, 0.05, fur, h, 0.5, 0, 160, stone);
  }
}

export async function island(ctx) {
  for (const raise of [bridge, dome, casino, pool, crossings, marmots]) {
    raise(ctx);
    await ctx.turn();
  }
}
