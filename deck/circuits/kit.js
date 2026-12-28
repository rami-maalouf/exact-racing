import { paintWordmark } from "../brand.js";
import * as T from "../three.js";
import { panel } from "../armco.js";
import { board } from "../light.js";
import { facing, Patches } from "../patches.js";

export function local(p, side, up = 0, along = 0) {
  const sn = Math.sin(p.h),
    cs = Math.cos(p.h);
  return new T.Vector3(p.x + side * cs + along * sn, p.y + up, p.z + side * sn - along * cs);
}

export function onRoad(p, side, up = 0, along = 0) {
  return local(p, side, p.bank * side + p.grade * along + up, along);
}

export function anchor(p, side = 0, up = 0, along = 0) {
  const a = onRoad(p, side, up, along);
  return { x: a.x, y: a.y, z: a.z, h: p.h, grade: p.grade, bank: 0 };
}

// the ground that the picture of the shade covers: its south west corner, and one over its size.
function frame({ points }) {
  const xs = points.map((p) => p.x),
    zs = points.map((p) => p.z),
    room = 145;
  const x = Math.min(...xs) - room,
    z = Math.max(...zs) + room;
  return new T.Vector4(x, z, 1 / (Math.max(...xs) + room - x), 1 / (Math.min(...zs) - room - z));
}

export function kit(scene, track, texture) {
  const spa = track.key === "spa";
  const shade = texture(track.key + "-shade"),
    atlas = frame(track);
  const glass = new T.MeshStandardMaterial({
    color: 0x254456,
    metalness: 0.64,
    roughness: 0.23,
    envMapIntensity: 1.58,
    side: T.DoubleSide,
  });
  // a tree only needs to check buildings that overlap its column of the map.
  const lots = new Map();
  const column = (x) => Math.floor(x / 100);
  function clear(p, w, d) {
    const lot = { x: p.x, z: p.z, cs: Math.cos(p.h), sn: Math.sin(p.h), w: w * 0.5 + 6, d: d * 0.5 + 6 };
    const span = Math.abs(lot.cs) * lot.w + Math.abs(lot.sn) * lot.d;
    for (let i = column(p.x - span); i <= column(p.x + span); i++) {
      if (!lots.has(i)) lots.set(i, []);
      lots.get(i).push(lot);
    }
  }
  function built(x, z) {
    const nearby = lots.get(column(x));
    if (!nearby) return false;
    return nearby.some(
      (p) =>
        Math.abs((x - p.x) * p.cs + (z - p.z) * p.sn) < p.w &&
        Math.abs((x - p.x) * p.sn - (z - p.z) * p.cs) < p.d,
    );
  }
  let seed = spa ? 1931 : 1970;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const visible = [],
    sheets = [],
    crates = [];
  // from how far away something with this ball around it can still be seen.
  const reach = ({ center: { x, z }, radius }, range) => ({ x, z, r2: (radius + range) ** 2 });
  function add(obj, cutoff = 0, ball = null) {
    obj.matrixAutoUpdate = false;
    obj.updateMatrix();
    if (cutoff) {
      if (!obj.geometry.boundingSphere) obj.geometry.computeBoundingSphere();
      visible.push({ obj, ...reach(ball ?? obj.geometry.boundingSphere, cutoff) });
    }
    scene.add(obj);
    return obj;
  }
  function structure(model, range) {
    scene.add(model);
    visible.push({ obj: model, ...reach(new T.Box3().setFromObject(model).getBoundingSphere(new T.Sphere()), range) });
    model.traverse((o) => {
      o.matrixAutoUpdate = false;
    });
  }
  const mesh = (geometry, material, cutoff) => add(new T.Mesh(geometry, material), cutoff);
  function spread(geometry, material, patches) {
    const sheet = add(new Patches(geometry, material, patches));
    if (patches.some(({ range }) => range)) {
      for (const patch of sheet.patches) Object.assign(patch, reach(patch.sphere, patch.range));
      sheets.push(sheet);
    }
    return sheet;
  }
  const shape = new T.BoxGeometry(),
    tube = new T.CylinderGeometry(0.5, 0.5, 1, 8);
  const stone = new T.IcosahedronGeometry(0.5, 1);
  const matte = new T.MeshLambertMaterial();
  const axis = new T.Object3D(),
    up = new T.Vector3(0, 1, 0);
  const batches = new Map();
  const cell = (x, z) => Math.floor(x / 300) + ":" + Math.floor(z / 300);
  function batch(key, make) {
    if (!batches.has(key)) batches.set(key, make());
    return batches.get(key);
  }
  function instance(geometry, tint, range) {
    const { x, z } = axis.position;
    const g = batch("i" + geometry.id + ":" + cell(x, z), () => ({ geometry, items: [] }));
    axis.updateMatrix();
    g.items.push({ matrix: axis.matrix.clone(), tint: new T.Color(tint), range });
  }
  function solid(
    pos,
    width,
    height,
    depth,
    color,
    h = 0,
    pitch = 0,
    roll = 0,
    range = 590,
    geometry = shape,
  ) {
    axis.position.copy(pos);
    axis.scale.set(width, height, depth);
    axis.rotation.set(pitch, -h, roll, "YXZ");
    instance(geometry, color, range);
  }
  function block(p, side, along, base, w, height, d, color, roll = 0, range = 590) {
    solid(local(p, side, base + height / 2, along), w, height, d, color, p.h, 0, roll, range);
  }
  function beam(a, b, r, color, round = false, range = 340) {
    const v = new T.Vector3().subVectors(b, a);
    axis.position.lerpVectors(a, b, 0.5);
    axis.scale.set(r, v.length() + r * 0.22, r);
    axis.quaternion.setFromUnitVectors(up, v.normalize());
    instance(round ? tube : shape, color, range);
  }

  // combine flat surfaces and signage into one draw for each material. what lies in one cell comes and goes together.
  function quad(material, a, b, c, d, u = 0, v = 0, w = 1, h = 1, range = 620) {
    const g = batch("q" + material.id + ":" + range + ":" + cell(a.x, a.z), () => ({
      material,
      range,
      pos: [],
      uv: [],
      idx: [],
    }));
    const k = g.pos.length / 3;
    for (const p of [a, b, c, d]) g.pos.push(p.x, p.y, p.z);
    g.uv.push(u, v, u + w, v, u + w, v + h, u, v + h);
    g.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  const paints = new Map();
  function paint(color) {
    if (!paints.has(color)) paints.set(color, new T.MeshLambertMaterial({ color, side: T.DoubleSide }));
    return paints.get(color);
  }
  const signs = new Map();
  function grandPrix(aspect = 9) {
    if (!signs.has(aspect)) {
      const map = panel(1024, Math.round(1024 / aspect), paintWordmark);
      signs.set(aspect, board({ map, side: T.DoubleSide }));
    }
    return signs.get(aspect);
  }
  // the flag of the country, as three stripes.
  const colours = {
    spa: ["#16181b", "#ffcd14", "#e63227"],
    spielberg: ["#e22631", "#fff", "#e22631"],
    suzuka: ["#fff", "#bc002d", "#fff"],
    interlagos: ["#0c8f45", "#ffd92e", "#0c8f45"],
    austin: ["#b22234", "#fff", "#26356b"],
    monza: ["#008c45", "#f4f5f0", "#cd212a"],
  };
  function label(text, bg, fg, aspect = 8, flags = false) {
    const key = [text, bg, fg, aspect, flags].join();
    if (!signs.has(key)) {
      const map = panel(1024, Math.round(1024 / aspect), (c) => {
        const h = c.canvas.height;
        c.fillStyle = bg;
        c.fillRect(0, 0, 1024, h);
        if (flags) {
          const stripes = colours[track.key] ?? colours.spielberg;
          c.save();
          c.transform(1, 0, -0.26, 1, h * 0.25, 0);
          stripes.forEach((v, i) => {
            c.fillStyle = v;
            c.fillRect(h * (0.3 + i * 0.21), 0, h * 0.21 + 1, h);
          });
          c.restore();
        }
        c.font = "italic 900 " + Math.round(h * 0.72) + "px Archivo,Arial,sans-serif";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillStyle = fg;
        c.fillText(text, flags ? 512 + h * 0.47 : 512, h * 0.54, flags ? 985 - 1.4 * h : 930);
      });
      signs.set(key, board({ map, side: T.DoubleSide }));
    }
    return signs.get(key);
  }
  function sign(p, side, along, bottom, width, height, material) {
    const a = local(p, side - width / 2, bottom, along),
      b = local(p, side + width / 2, bottom, along);
    quad(material, a, b, b.clone().addScaledVector(up, height), a.clone().addScaledVector(up, height));
  }
  function facade(
    p,
    side,
    along,
    bottom,
    length,
    height,
    material,
    lean = 0,
    repeat = 1,
    face = side < 0 ? -1 : 1,
  ) {
    const a = along + length * face * 0.5,
      b = along - length * face * 0.5;
    quad(
      material,
      local(p, side, bottom, a),
      local(p, side, bottom, b),
      local(p, side + lean, bottom + height, b),
      local(p, side + lean, bottom + height, a),
      0,
      0,
      repeat,
      1,
    );
  }
  // the copies of a shape in one cell. those that can be seen from far away come first, so one number says how many to draw.
  function crate({ geometry, items }) {
    const group = new T.InstancedMesh(geometry, matte, items.length),
      ball = new T.Sphere(),
      steps = [];
    group.boundingSphere = new T.Sphere().makeEmpty();
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    items.sort((a, b) => b.range - a.range);
    for (const [i, { matrix, tint, range }] of items.entries()) {
      group.setMatrixAt(i, matrix);
      group.setColorAt(i, tint);
      if (steps.at(-1)?.range !== range) steps.push({ range, sphere: new T.Sphere().makeEmpty() });
      const step = steps.at(-1);
      step.sphere.union(ball.copy(geometry.boundingSphere).applyMatrix4(matrix));
      step.count = i + 1;
      group.boundingSphere.union(ball);
    }
    crates.push({ group: add(group), steps: steps.map(({ range, sphere, count }) => ({ count, ...reach(sphere, range) })) });
  }
  async function finish(turn) {
    const flat = new Map();
    for (const g of batches.values()) {
      if (g.items) {
        await turn();
        crate(g);
      } else if (flat.has(g.material)) flat.get(g.material).push(g);
      else flat.set(g.material, [g]);
    }
    for (const [material, parts] of flat) {
      await turn();
      const count = parts.reduce((sum, { pos }) => sum + pos.length / 3, 0),
        pos = new Float32Array(3 * count),
        uv = new Float32Array(2 * count),
        idx = new (count > 65535 ? Uint32Array : Uint16Array)(1.5 * count),
        patches = [];
      let first = 0;
      for (const g of parts) {
        const start = 1.5 * first;
        patches.push({ start, count: g.idx.length, range: g.range });
        pos.set(g.pos, 3 * first);
        uv.set(g.uv, 2 * first);
        for (let i = 0; i < g.idx.length; i++) idx[start + i] = first + g.idx[i];
        first += g.pos.length / 3;
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.BufferAttribute(pos, 3));
      geo.setAttribute("uv", new T.BufferAttribute(uv, 2));
      geo.setAttribute("normal", new T.BufferAttribute(facing(pos, idx), 3));
      geo.setIndex(new T.BufferAttribute(idx, 1));
      await turn();
      spread(geo, material, patches);
    }
    batches.clear();
  }
  // a tool that looks at the circuit from the sky needs everything.
  function cull({ position: { x, z }, everywhere }) {
    const near = (place) => everywhere || (x - place.x) ** 2 + (z - place.z) ** 2 < place.r2;
    for (const place of visible) place.obj.visible = near(place);
    for (const sheet of sheets) sheet.show(near);
    for (const { group, steps } of crates) {
      group.count = steps.findLast(near)?.count ?? 0;
      group.visible = group.count > 0;
    }
  }
  return {
    scene,
    track,
    spa,
    texture,
    shade,
    atlas,
    glass,
    clear,
    built,
    add,
    mesh,
    spread,
    solid,
    structure,
    stone,
    block,
    beam,
    quad,
    paint,
    label,
    grandPrix,
    sign,
    facade,
    random,
    finish,
    cull,
  };
}
