import * as T from "../three.js";
import { sun } from "../coast.js";
import { panel } from "../armco.js";
import { grounds } from "./grounds.js";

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

function footprint(track) {
  const xs = track.points.map((p) => p.x),
    zs = track.points.map((p) => p.z);
  const x = Math.min(...xs) - 145,
    z = Math.min(...zs) - 145;
  const width = Math.max(...xs) - x + 145,
    depth = Math.max(...zs) - z + 145;
  const canvas = document.createElement("canvas");
  canvas.width = Math.min(4096, Math.ceil(width * 1.65));
  canvas.height = Math.min(4096, Math.ceil(depth * 1.65));
  const c = canvas.getContext("2d", { alpha: false });
  c.fillStyle = "#ff0000";
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.scale(canvas.width / width, canvas.height / depth);
  c.translate(-x, -z);
  grounds(c, track);
  // a compact occupancy grid keeps trunks out of parking bays and paths.
  const mask = document.createElement("canvas");
  mask.width = Math.ceil(width / 4);
  mask.height = Math.ceil(depth / 4);
  const occupancy = mask.getContext("2d");
  occupancy.imageSmoothingQuality = "high";
  occupancy.drawImage(canvas, 0, 0, mask.width, mask.height);
  const cells = occupancy.getImageData(0, 0, mask.width, mask.height).data;
  function paved(px, pz) {
    const col = Math.floor(((px - x) * mask.width) / width),
      row = Math.floor(((pz - z) * mask.height) / depth);
    return (
      col >= 0 &&
      col < mask.width &&
      row >= 0 &&
      row < mask.height &&
      cells[4 * (row * mask.width + col) + 1] > 95
    );
  }
  c.globalCompositeOperation = "multiply";
  const shade = new T.CanvasTexture(canvas);
  shade.flipY = false;
  const atlas = new T.Vector4(x, z, 1 / width, 1 / depth);
  // project stationary structures into one world-space light mask.
  function shadow(p, w, d, height, alpha = 0.4, round = false) {
    const sx = p.x - (height * sun.x) / sun.y,
      sz = p.z - (height * sun.z) / sun.y;
    // most of the surrounding forest lies outside the shadow atlas.
    const reach = (w + d) * 0.5;
    if (sx + reach < x || sz + reach < z || sx - reach > x + width || sz - reach > z + depth) return;
    c.fillStyle = "rgba(20,20,20," + alpha + ")";
    if (round) {
      c.beginPath();
      c.ellipse(sx, sz, w * 0.5, d * 0.5, p.h ?? 0, 0, Math.PI * 2);
      c.fill();
    } else {
      c.save();
      c.translate(sx, sz);
      c.rotate(p.h ?? 0);
      c.fillRect(-w / 2, -d / 2, w, d);
      c.restore();
    }
  }
  return { shade, atlas, shadow, paved };
}

export function kit(scene, track, texture) {
  const spa = track.key === "spa";
  const { shade, atlas, shadow, paved } = footprint(track);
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
    if (paved(x, z)) return true;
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
  const visible = [];
  function add(obj, cutoff = 0) {
    obj.matrixAutoUpdate = false;
    obj.updateMatrix();
    if (cutoff) {
      if (obj.isInstancedMesh) obj.computeBoundingSphere();
      else if (!obj.geometry.boundingSphere) obj.geometry.computeBoundingSphere();
      const { center, radius } = obj.boundingSphere ?? obj.geometry.boundingSphere;
      visible.push({ obj, x: center.x, z: center.z, r2: (radius + cutoff) ** 2 });
    }
    scene.add(obj);
    return obj;
  }
  function structure(model, range) {
    scene.add(model);
    const bounds = new T.Box3().setFromObject(model).getBoundingSphere(new T.Sphere());
    visible.push({ obj: model, x: bounds.center.x, z: bounds.center.z, r2: (range + bounds.radius) ** 2 });
    model.traverse((o) => {
      o.matrixAutoUpdate = false;
    });
  }
  const mesh = (geometry, material, cutoff) => add(new T.Mesh(geometry, material), cutoff);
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
    const g = batch("i" + geometry.id + ":" + range + ":" + cell(x, z), () => ({
      geometry,
      range,
      items: [],
    }));
    axis.updateMatrix();
    g.items.push(axis.matrix.clone(), new T.Color(tint));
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

  // combine flat surfaces and signage into spatially culled draws.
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
  function label(text, bg, fg, aspect = 8, flags = false) {
    const key = [text, bg, fg, aspect, flags].join();
    if (!signs.has(key)) {
      const map = panel(1024, Math.round(1024 / aspect), (c) => {
        const h = c.canvas.height;
        c.fillStyle = bg;
        c.fillRect(0, 0, 1024, h);
        if (flags) {
          const stripes = spa ? ["#16181b", "#ffcd14", "#e63227"] : ["#e22631", "#fff", "#e22631"];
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
      signs.set(key, new T.MeshBasicMaterial({ map, side: T.DoubleSide }));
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
  function finish() {
    for (const g of batches.values()) {
      if (g.items) {
        const group = new T.InstancedMesh(g.geometry, matte, g.items.length / 2);
        for (let i = 0; i < group.count; i++) {
          group.setMatrixAt(i, g.items[i * 2]);
          group.setColorAt(i, g.items[i * 2 + 1]);
        }
        add(group, g.range);
      } else {
        const geo = new T.BufferGeometry();
        geo.setAttribute("position", new T.Float32BufferAttribute(g.pos, 3));
        geo.setAttribute("uv", new T.Float32BufferAttribute(g.uv, 2));
        geo.setIndex(g.idx);
        geo.computeVertexNormals();
        mesh(geo, g.material, g.range);
      }
    }
    batches.clear();
    shade.needsUpdate = true;
  }
  function cull(camera) {
    const { x, z } = camera.position;
    for (const g of visible) g.obj.visible = (x - g.x) ** 2 + (z - g.z) ** 2 < g.r2;
  }
  return {
    scene,
    track,
    spa,
    texture,
    shadow,
    shade,
    atlas,
    glass,
    clear,
    built,
    mesh,
    solid,
    structure,
    stone,
    block,
    beam,
    quad,
    paint,
    label,
    sign,
    facade,
    random,
    finish,
    cull,
  };
}
