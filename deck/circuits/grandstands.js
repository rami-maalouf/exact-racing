import * as T from "../three.js";
import { spectators } from "../circuit.js";
import { local } from "./kit.js";
import { rise, sites, stand, stands, tread } from "./sites.js";

const silver = 0xb5b9b9,
  white = 0xdbdcdb,
  iron = 0x555e66,
  dark = 0x202733;
const rows = { steel: 0x767e88, blue: 0x265f9b, red: 0x952a27, black: 0x263641 };

function roof(ctx, p, length, depth, level, type) {
  const { block, beam, shadow } = ctx;
  const top = type === "red" ? 0xb92a2d : silver;
  const front = 3.5;
  const back = -depth - 1.5;
  const pitch = type === "red" ? 0.094 : 0.045;
  const drop = (s) => s * pitch + level;
  const mid = (front + back) / 2;
  block(p, mid, 0, drop(mid), front - back, 0.38, length + 0.85, top, pitch, 1160);
  block(p, front, 0, drop(front) - 0.23, 0.24, 0.79, length + 0.88, top, 0, 1160);
  block(p, front + 0.05, 0, drop(front) - 0.34, 0.17, 0.11, length + 0.8, iron);
  block(p, back, 0, drop(back) - 0.38, 0.23, 0.67, length + 0.8, iron);
  for (let v = front - 0.8; v > back; v -= 2.4) block(p, v, 0, drop(v) - 0.22, 0.14, 0.24, length, iron);
  const spans = Math.max(1, Math.round(length / 10.2));
  for (let i = 0; i <= spans; i++) {
    const a = (i / spans - 0.5) * (length - 0.5),
      s = back + 1.6;
    block(p, s, a, -2, 0.53, drop(s) + 2, 0.58, silver, 0, 960);
    beam(local(p, s, drop(s) - 2.6, a), local(p, front - 1, drop(front) - 0.15, a), 0.26, iron, false, 660);
    beam(local(p, s, drop(s) - 2.6, a), local(p, back, drop(back), a), 0.22, iron, false, 660);
    block(p, mid, a - 0.1, drop(mid) + 0.39, front - back, 0.14, 0.22, white, pitch);
    for (let j = 0; j < 7; j++) {
      const side = (t) => s + ((front - 1 - s) * t) / 7;
      const join = (v, h) => local(p, v, drop(v) + h, a);
      beam(join(side(j), -0.09), join(side(j + 0.56), -2.57 + (j + 0.56) * 0.346), 0.115, silver);
      beam(join(side(j + 0.56), -2.57 + (j + 0.56) * 0.346), join(side(j + 1), -0.09), 0.105, iron);
    }
    block(p, front - 0.9, a, drop(front) - 0.67, 0.54, 0.38, 0.85, 0x33373a);
    block(p, front - 0.6, a, drop(front) - 0.6, 0.1, 0.23, 0.65, 0xd4d3bf);
  }
  shadow({ ...local(p, mid), h: p.h }, front - back, length, level, 0.65);
}

function bleacher(ctx, crowd, p) {
  // p is the front edge of a level bank, looking into the direction of travel.
  const { block, beam, clear, shadow, random } = ctx;
  const { length, depth, rows: count, first: height, seats: style } = p;
  const half = length / 2;
  const level = height + count * rise;
  const top = level + 5.1;
  const centre = { ...local(p, -depth * 0.5), h: p.h };
  clear(centre, depth + 5, length);
  shadow(centre, depth + 1, length, 4, 0.42);
  const darkSeat = 0x333b45;
  for (let i = 0; i < count; i++) {
    const side = -(i + 0.5) * tread;
    const y = height + i * rise;
    const seat = style === "steel" && i > count * 0.66 ? darkSeat : rows[style];
    block(p, side, 0, y - rise - 0.09, tread + 0.015, rise + 0.11, length, i % 7 ? seat : iron, 0, 880);
    block(p, side - 0.2, 0, y + 0.02, 0.16, 0.28, length, seat);
    for (let a = -half + 0.83; a < half - 0.5; a += 0.66) {
      const aisle = (a + half + 0.4) % 15.9;
      if (aisle < 1.36 || random() < 0.066) continue;
      crowd.seat(p, side + 0.07, a, p.y + y + 0.04, 1.16 + random() * 0.24);
    }
  }
  crowd.finish(585);
  const incline = -Math.atan(rise / tread);
  const width = depth / Math.cos(incline);
  block(p, -depth / 2, 0, (height + level) * 0.5 - 0.98, width, 0.49, length + 0.17, 0x767c80, incline, 930);
  block(p, -depth, 0, level - 0.35, 0.17, 1.61, length, silver);
  block(p, 0.04, 0, height - 0.78, 0.24, 0.68, length, silver);
  for (const y of [0.41, 1.05]) block(p, 0, 0, height + y, 0.065, 0.07, length, iron);
  for (let a = -half; a < half; a += 2.6) block(p, 0.02, a, height, 0.069, 1.1, 0.072, iron);
  for (let a = -half + 0.61; a < half; a += 15.9) {
    block(p, -depth / 2, a, (height + level) / 2 - 0.16, width, 0.14, 1.16, silver, incline);
    beam(local(p, 0, height + 1.02, a), local(p, -depth, level + 1.02, a), 0.069, dark);
    for (let i = 0; i < count; i += 4) block(p, -i * tread, a, height + i * rise, 0.07, 1, 0.076, iron);
  }
  for (const a of [-half, half]) {
    block(p, -depth / 2, a, (height + level) * 0.5 - 0.84, width, 1.07, 0.29, white, incline, 930);
    beam(local(p, 0, height + 1.1, a), local(p, -depth, level + 1.1, a), 0.12, iron);
  }
  for (let a = -half + 0.8; a <= half; a += 8) {
    for (const t of [0, 0.48, 0.94]) {
      const y = height + count * rise * t - 1.12;
      block(p, -0.3 - t * depth, a, -17, 0.28, y + 17, 0.24, iron, 0, 820);
    }
    beam(local(p, -depth, level - 0.85, a), local(p, -3, -0.55, a), 0.16, iron);
    beam(local(p, -depth, level - 1.1, a), local(p, -depth, -0.4, a + 7), 0.13, iron);
    if (a + 8 < half) {
      beam(local(p, -depth * 0.94, -7, a), local(p, -depth * 0.94, 0.5, a + 8), 0.12, iron);
      beam(local(p, -depth * 0.94, 0.5, a), local(p, -depth * 0.94, -7, a + 8), 0.12, iron);
      beam(local(p, -0.3, -6, a), local(p, -0.3, height - 1, a + 8), 0.12, iron);
      beam(local(p, -0.3, height - 1, a), local(p, -0.3, -6, a + 8), 0.12, iron);
    }
  }
  if (p.roof) roof(ctx, p, length, depth, top, p.roof);
}

const models = new Map();

export async function loadStand(key) {
  const { name } = sites[key];
  if (models.has(name)) return;
  const file = new URL("./" + name + ".glb", import.meta.url).href;
  models.set(name, (await new T.GLTFLoader().loadAsync(file)).scene);
}

function featureStand(ctx, crowd) {
  const p = sites[ctx.track.key];
  const { random, clear, shadow } = ctx;
  const centre = { ...local(p, -p.width / 2, 0, p.mid), h: p.h };
  clear(centre, p.width, p.length);
  shadow(centre, p.width, p.length, p.roof, 0.65);
  if (!ctx.spa) {
    shadow({ ...local(p, -11), h: p.h }, 20, 92, 26, 0.54);
    const title = ctx.label("SPIELBERG", "#d6d9dd", "#172f46", 5, true);
    ctx.sign(p, -14.38, -46.077, 23.07, 8.74, 1.75, title);
    const back = { ...p, h: p.h + Math.PI };
    ctx.sign(back, 14.38, -46.077, 23.07, 8.74, 1.75, title);
  }
  // the windows use a view from this building captured in the game.
  const view = ctx.texture(ctx.track.key + "-view");
  view.mapping = T.EquirectangularReflectionMapping;
  const model = models.get(p.name).clone();
  model.position.set(p.x, p.y, p.z);
  model.rotation.y = -p.h;
  model.traverse((obj) => {
    const mat = obj.material;
    if (mat?.name === "Glass") {
      mat.envMap = view;
      mat.envMapIntensity = 2.75;
      mat.roughness = 0.062;
      mat.metalness = 0.91;
    }
    const seating = obj.userData.seating;
    if (!seating) return;
    // the row positions are stored on the seating mesh in blender.
    const { centres, chairs, spacing, rows, tread, base, rise, sunlight } = seating;
    let row = 0;
    for (const along of centres) {
      for (let i = 0; i < rows; i++) {
        const x = -(i + 0.46) * tread;
        const y = p.y + base + i * rise;
        // one mask per row, one bit per chair, including empty seats.
        const sun = sunlight[row++];
        for (let j = 0; j < chairs; j++) {
          if (random() < 0.067) continue;
          const a = along + (j - (chairs - 1) * 0.5) * spacing;
          crowd.seat(p, x, a, y, 1.17 + random() * 0.22, (sun >>> j) & 1);
        }
      }
    }
    crowd.finish(615);
  });
  ctx.structure(model, 1170);
}

export function grandstands(ctx) {
  const { track, mesh, random } = ctx;
  const crowd = spectators(mesh, random);
  featureStand(ctx, crowd);
  for (const site of stands[track.key]) bleacher(ctx, crowd, stand(track, site));
  return crowd;
}
