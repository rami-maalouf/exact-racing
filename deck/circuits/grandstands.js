import { spectators } from "../circuit.js";
import { anchor, local } from "./kit.js";

const silver = 0xb5b9b9,
  white = 0xdbdcdb,
  iron = 0x555e66,
  dark = 0x202733;
const rows = { steel: 0x767e88, blue: 0x265f9b, red: 0x952a27, black: 0x263641 };

function roof(ctx, p, length, depth, level, type) {
  const { block, beam, shadow } = ctx;
  const top = type === "red" ? 0xb92a2d : silver;
  const front = type === "raidillon" ? 1.8 : 3.5;
  const back = -depth - 1.5;
  const pitch = type === "red" ? 0.094 : type === "raidillon" ? -0.026 : 0.045;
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

function suite(ctx, p, length, level, depth) {
  const { block, facade, glass, beam } = ctx;
  block(p, -depth / 2 - 1, 0, level, depth, 0.65, length, 0x969798);
  block(p, -depth / 2 - 1.4, 0, level + 0.62, depth - 0.85, 3.55, length - 0.3, dark);
  facade(p, -1.68, 0, level + 0.83, length - 0.6, 3.06, glass, 0.48);
  block(p, -depth / 2 - 0.85, 0, level + 4.01, depth + 1.6, 0.33, length + 0.5, white);
  block(p, -0.3, 0, level + 4.32, 0.28, 0.28, length, silver);
  for (let a = -length / 2; a <= length / 2; a += 2.75) {
    beam(local(p, -1.6, level + 0.6, a), local(p, -1.14, level + 4, a), 0.106, silver);
    block(p, -0.13, a, level + 4.34, 0.07, 1.06, 0.07, iron);
  }
  block(p, -0.13, 0, level + 5.35, 0.08, 0.08, length, iron);
}

function stand(ctx, crowd, p, length, count, style, shade = "", height = 1.7) {
  // p is the front edge of a level bank, looking into the direction of travel.
  const { block, beam, clear, shadow, random } = ctx;
  const tread = 0.81,
    rise = 0.39,
    depth = count * tread,
    half = length / 2;
  const level = height + count * rise;
  const top = level + (shade === "raidillon" ? 4.45 : 5.1);
  const centre = { ...local(p, -depth * 0.5), h: p.h };
  clear(centre, depth + 5, length);
  shadow(centre, depth + 1, length, 4, 0.42);
  const darkSeat = 0x333b45;
  if (shade === "raidillon") {
    suite(ctx, p, length, 1.12, depth);
    block(p, -depth / 2, 0, -12, depth, 13.28, length - 0.52, 0x55524c, 0, 1160);
    block(p, -0.12, 0, -2, 0.73, 3.58, length, 0x25493f);
    const title = ctx.label("SPA   FRANCORCHAMPS", "#18473b", "#f6d578", 10);
    for (let a = -half + 11; a < half; a += 22) ctx.facade(p, 0.26, a, -1.32, 20, 2, title, 0, 1, -1);
  } else if (height > 3.3) {
    block(p, -depth / 2, 0, -4, depth, 4 + height - 0.7, length - 0.7, iron);
  }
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
  if (shade !== "raidillon")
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
  if (shade) roof(ctx, p, length, depth, top, shade);
}

// the hospitality building cantilevers over the middle of the austrian stand.
function wing(ctx, p) {
  const { block, beam, facade, glass, sign, clear } = ctx;
  const width = 28.5,
    length = 93,
    top = 24.4;
  clear({ ...local(p, -16), h: p.h }, 42, 94);
  for (const a of [-26, 26]) {
    block(p, -18, a, 0.2, 18, 15.4, 8, 0x86888b, 0, 1120);
    beam(local(p, -21, 3, a), local(p, -6, 16, a), 4.2, iron, false, 920);
    block(p, -12.5, a, 14.2, 24, 1.48, 7.8, dark);
  }
  block(p, -11.4, 0, 15.25, width, 1.35, length, dark, 0, 1150);
  block(p, -11.2, 0, 16.34, width + 0.71, 0.51, length + 0.11, silver, 0, 1150);
  block(p, -12, 0, 16.8, width - 2, 6.4, length, 0x273848, 0, 1150);
  block(p, -10.84, 0, 23.02, width + 3.28, 1.16, length + 0.44, 0xcfd2d1, 0, 1150);
  facade(p, 3.8, 0, 16.87, length, 6.19, glass, 1.06);
  for (const a of [-46.5, 46.5]) {
    block(p, -12, a, 16.82, width - 1.06, 6.33, 0.24, white);
    sign(p, -2.82, a - 0.15, 17.04, 12.8, 5.55, glass);
    beam(local(p, -9.34, 16.8, a - 0.2), local(p, -8.39, 23.42, a - 0.2), 0.21, iron);
  }
  for (let i = 0; i <= 36; i++) {
    const a = (i / 36 - 0.5) * length;
    beam(local(p, 3.87, 16.66, a), local(p, 4.99, 23.3, a), 0.153, i % 3 ? iron : dark, false, 730);
    if (i % 3 === 0) {
      beam(local(p, 4.39, 19.14, a), local(p, 4.95, 22.79, a + 2.45), 0.1, silver);
      block(p, -12, a, top - 0.2, width - 2, 0.4, 0.15, silver);
    }
  }
  block(p, 4.55, 0, 20.15, 0.18, 0.16, length, iron);
  block(p, 4.91, 0, 22.9, 0.24, 0.22, length, silver);
  block(p, 3.82, 0, 16.78, 0.33, 0.23, length, white);
  ctx.shadow({ ...local(p, -11), h: p.h }, width, length, 22, 0.61);
}

export function grandstands(ctx) {
  const { track, mesh, random, spa } = ctx;
  const crowd = spectators(mesh, random);
  const add = (...args) => stand(ctx, crowd, ...args);
  const left = (s, d, y = 0) => anchor(track.at(s), -d, y);
  const right = (s, d, y = 0) => {
    const p = anchor(track.at(s), d, y);
    p.h += Math.PI;
    return p;
  };
  const fixed = (x, z, y, deg) => ({ x, z, y, h: (deg * Math.PI) / 180 });
  if (spa) {
    add(left(58, 20.1, 1.2), 90, 23, "red", "red", 2.7);
    add(left(153, 21.3, 1), 91, 17, "steel");
    add(fixed(-183, -398, 424, 79), 89, 14, "steel", "silver");
    add(fixed(-101, -361, 420.8, 115), 76, 15, "red");
    add(fixed(60, -261, 412.4, 122), 98, 15, "steel");
    add(fixed(147, -188, 406, 132), 93, 25, "steel", "silver", 2.7);
    add(fixed(253, -67, 394, 139), 111, 15, "blue");
    add(fixed(480.2, 210.6, 411, 164), 127, 30, "steel", "raidillon", 6.22);
    add(left(2460, 60, 2.2), 78, 13, "steel");
    add(right(3930, 71, 5.2), 157, 17, "blue");
    add(left(4552, 63, 4), 73, 14, "steel");
    add(left(6723, 56, 1.8), 87, 16, "red", "silver");
    add(fixed(17, 94, 416, -31.6), 53, 15, "steel");
  } else {
    for (let index = 0; index < 4; index++) {
      const p = left(-62.5 + index * 106, 19.7, 1.05);
      if (index === 3) p.y += 1.87;
      add(p, 105.68, 21, "steel", "silver", 1.82);
    }
    wing(ctx, left(138, 19.7, 1.08));
    add(fixed(-365, 146, 694, -101), 101, 20, "steel");
    add(fixed(-555, 49, 701, -33.3), 65, 21, "blue", "silver", 1.92);
    add(fixed(-618, -49, 703, -33.3), 161, 22, "steel", "silver", 1.92);
    add(fixed(-706, -198, 703, -28.8), 152, 20, "blue");
    add(fixed(-758, -291, 705, -25), 57, 19, "blue");
    add(left(1360, 53, 3.2), 83, 17, "red");
    add(left(1446, 62, 4.1), 130, 15, "steel");
    add(left(2190, 72, 6), 120, 22, "blue");
    add(left(2362, 60, 6.3), 124, 18, "red");
    add(right(3100, 61, 4), 74, 12, "blue");
    add(left(3947, 53, 2.9), 99, 24, "steel");
  }
  return crowd;
}
