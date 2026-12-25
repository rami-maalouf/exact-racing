import * as T from "../../three.js";

// what stands on and beside the island. the plans are read from the open picture of 2018, and the heights from the
// survey of 2023. how the fronts look between the ground and the roof is an estimate. nothing here carries a name.
const white = 0xe2e4e2,
  wood = 0xa67c50,
  pane = 0x31424b,
  ink = 0x1f252b,
  steel = 0x66767a,
  concrete = 0xa7a49d;

// the pit building: garages below, two storeys of glass behind wooden posts and one flat white roof.
function pits({ track, block, clear }) {
  const bay = 6.1;
  for (let i = 0, s = 4066; s < 4378; i++, s += bay) {
    const p = track.at(s);
    if (i % 4 === 0) clear({ ...p, x: p.x - 34 * Math.cos(p.h), z: p.z - 34 * Math.sin(p.h) }, 28, 26);
    block(p, -34.5, 0, -1, 23, 5.6, bay + 0.05, concrete, 0, 900);
    block(p, -22.95, 0, 0, 0.12, 3.7, 5.1, i % 3 ? ink : 0x39424a, 0, 700);
    block(p, -34, 0, 4.6, 26, 0.5, bay + 0.05, white, 0, 900);
    block(p, -35, 0, 5.1, 22, 3.7, bay + 0.05, pane, 0, 900);
    block(p, -34.4, 0, 8.8, 24.6, 0.45, bay + 0.05, white, 0, 900);
    block(p, -36.5, 0, 9.25, 18, 3.9, bay + 0.05, pane, 0, 900);
    block(p, -34, 0, 13.15, 27, 0.75, bay + 0.05, white, 0, 1300);
    for (const a of [-bay / 2, 0]) block(p, -23.2, a, 5.1, 0.24, 8.05, 0.24, wood, 0, 700);
    block(p, -21.2, 0, 6.1, 0.06, 0.07, bay, steel, 0, 420);
    block(p, -22.3, 0, 10.2, 0.06, 0.07, bay, steel, 0, 420);
  }
}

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

// the casino: a round house of glass behind white fins, and a dark gold block beside it.
function casino({ block }) {
  const p = { x: -238, y: 12.5, z: -621, h: 0 };
  const ring = (radius, base, height, color, count, width, deep) => {
    for (let i = 0; i < count; i++) {
      const h = (i / count) * 2 * Math.PI;
      block({ ...p, x: p.x + radius * Math.cos(h), z: p.z + radius * Math.sin(h), h }, 0, 0, base, deep, height, width, color, 0, 1800);
    }
  };
  for (const [radius, base, height] of [[33, -2, 21], [26, 19, 7], [17, 26, 6]]) {
    ring(radius, base, height, pane, 28, (2 * Math.PI * (radius + 1)) / 28, 2);
    ring(radius / 2, base + height - 0.5, 0.8, 0xb9bfc0, 14, radius * 0.5, radius + 1);
  }
  ring(37.5, -1, 25, white, 56, 0.55, 5.2);
  ring(30, 20, 11, white, 40, 0.5, 4);
  ring(20, 27, 9, white, 28, 0.45, 3);
  block({ x: -292, y: 12.5, z: -603, h: 0.1 }, 0, 0, -2, 40, 24, 46, 0x8a6a35, 0, 1800);
  block({ x: -292, y: 12.5, z: -603, h: 0.1 }, 0, 0, 22, 30, 5, 36, 0x6b5530, 0, 1800);
  // the flat white pavilion beside turn 7, with its pyramid of glass.
  const q = { x: -497, y: 14.3, z: -401, h: 0.05 };
  block(q, 0, 0, -1, 72, 7.6, 82, white, 0, 900);
  block(q, 0, 0, 1.2, 72.3, 2.6, 82.3, pane, 0, 900);
  for (let i = 0; i < 8; i++) block(q, 5, 0, 6.6 + i * 1.9, 34 - i * 4.2, 1.95, 34 - i * 4.2, i % 2 ? 0x9fb0b6 : 0x8ea2aa, 0, 900);
}

export function island(ctx) {
  pits(ctx);
  bridge(ctx);
  dome(ctx);
  casino(ctx);
}
