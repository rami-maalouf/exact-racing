import { panel, weather } from "../../armco.js";
import * as T from "../../three.js";
import { local, onRoad } from "../kit.js";
import { team } from "../paddock.js";
import { back, behind, lane } from "./lane.js";
import { tents } from "./tents.js";

const concrete = 0xb9b8b2,
  white = 0xe6e6e1,
  ink = 0x23282d,
  steel = 0x6b7379,
  asphalt = 0x56575a,
  apron = 0x8f908c,
  green = 0x1f8f63,
  bright = 0x2c8a52,
  navy = 0x26406b;

// before the tyres the lane is only paint on the wide asphalt beside the road: the place, and its two lines as the picture
// of 2020 shows them.
const entry = [
  [-305, 7.8, 12.9], [-289, 11.3, 15.8], [-273, 14.1, 18.7], [-257, 17, 22], [-241, 20.2, 25.7], [-225, 22.9, 28.6],
  [-209, 24.9, 29.7], [-197, 25.9, 29.7],
];

// before the last bend the lane lies on a wall over laranjinha: how far that wall stands to the left of the middle of the road.
// it follows the barrier of the road below. in front of it a car would drive through the wall.
const foot = [
  [-260, 31.1], [-252, 31.6], [-244, 32.8], [-236, 33.9], [-228, 34.9], [-220, 35.7], [-212, 36.3], [-204, 36.8], [-196, 36.9],
  [-164, 36.9], [-156, 36.5], [-148, 35.9], [-140, 35.5], [-132, 35.45], [-124, 35.9], [-116, 36.9], [-96, 36.9],
];

// beyond its end a table goes on as between its last two rows.
function measured(table, s) {
  const next = table.findIndex(([at]) => at >= s),
    i = next < 0 ? table.length - 1 : Math.max(1, next),
    [a, b] = [table[i - 1], table[i]];
  return a.map((v, k) => v + ((b[k] - v) * (s - a[0])) / (b[0] - a[0]));
}

// a house with a band of windows round each storey. the ground falls by up to 10 m behind the lane, so its storeys go on below it.
function storeys({ block, clear }, p, side, along, width, length, count, height, wall, edge = wall) {
  const under = Math.ceil(12 / height),
    tall = (count + under) * height;
  clear({ ...local(p, side, 0, along), h: p.h }, width, length);
  block(p, side, along, -under * height, width - 0.7, tall, length - 0.7, 0x2c3c48, 0, 1400);
  for (let i = 1 - under; i <= count; i++)
    block(p, side, along, i * height - 0.9, width, 1.5, length, i < count ? wall : edge, 0, 1400);
  for (let a = -length / 2 + 0.3; a <= length / 2; a += (length - 0.6) / Math.round(length / 5))
    for (const d of [-1, 1]) block(p, side + (d * (width - 0.4)) / 2, along + a, -under * height, 0.45, tall, 0.5, wall, 0, 700);
  for (const a of [-1, 1])
    for (let d = -width / 2 + 0.3; d <= width / 2; d += (width - 0.6) / Math.round(width / 5))
      block(p, side + d, along + (a * (length - 0.4)) / 2, -under * height, 0.5, tall, 0.45, wall, 0, 700);
}

// everything here lies on the left of the road, so a place counts from the middle of the road to the left.
export function pits(ctx) {
  const { track, block, beam, quad, paint, texture, clear } = ctx;
  // the road seen from its other end: its left side is then the right one of the kit.
  const from = (s, up = measured(lane, s)[4]) => {
    const p = track.at(s);
    return { ...p, h: p.h + Math.PI, y: p.y + up };
  };

  // one cut across the lane: the ground before its right line, the lane between its lines, the ground behind, a skirt.
  const step = 4;
  const cut = (a, b, before, after, deep, colours, rail) => {
    const way = b.clone().sub(a),
      width = way.length(),
      at = (d) => a.clone().addScaledVector(way, d / width),
      end = at(width + after);
    const points = [at(-before), at(-Math.min(before, 2)), at(-0.15), a, b, at(width + 0.15), at(width + Math.min(after, 2)), end];
    for (const p of points) p.y += 0.04;
    return { points: [...points, end.clone().setY(end.y - deep)], colours, rail };
  };
  const beside = (table, s, kind) => {
    const [, a, b, far, up] = measured(table, s),
      end = table === lane && s < -96 ? Math.min(far, measured(foot, s)[1] - 0.3) : far,
      p = from(s, 0),
      // the asphalt before the tyres falls away from the road, the rest is level.
      high = (d) => (s < -90 ? (up * d) / ((a + b) / 2) : up);
    return cut(local(p, a, high(a)), local(p, b, high(b)), Math.max(0.2, a - track.at(s).left.wall - 0.4), end - b, s < -94 ? 9 : 1.6, ...kind);
  };
  const plain = [asphalt, asphalt, white, asphalt, white, asphalt, asphalt, concrete],
    painted = [asphalt, green, white, asphalt, white, green, asphalt, concrete],
    boxes = [asphalt, asphalt, white, asphalt, white, apron, apron, concrete];
  const along = (table, first, last, kind) =>
    Array.from({ length: Math.round((last - first) / step) + 1 }, (_, i) => beside(table, first + i * step, kind));
  const cuts = [
    ...along(lane, -176, 36, [painted]),
    ...along(lane, 40, 328, [boxes]),
    ...behind.map(([x, z, y, u, w, v]) => cut(new T.Vector3(x, y, z), new T.Vector3(u, v, w), 2.2, 2.2, 1.6, painted, true)),
    ...along(back, 600, 848, [plain, true]),
  ];
  // the paint of the entry: a worn nose between the road and the lane, then two lines with green beside the first.
  const flat = (color) => new T.MeshLambertMaterial({ color, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    [chalk, worn, moss] = [white, 0xb9bdad, green].map(flat);
  const strip = (colour, first, last, edges) => {
    for (let s = first; s < last; s += step) {
      const [a, b] = [s, s + step].map((s) => {
        const p = track.at(s);
        return edges(...measured(entry, s).slice(1), p.half).map((d) => onRoad(p, -d, 0.03));
      });
      quad(colour, a[0], b[0], b[1], a[1], 0, 0, 1, 1, 900);
    }
  };
  strip(worn, -305, -257, (left, right, half) => [half, left]);
  strip(chalk, -257, -197, (left) => [left - 0.2, left]);
  strip(moss, -257, -197, (left) => [left - 2.4, left - 0.2]);
  strip(chalk, -305, -197, (left, right) => [right, right + 0.2]);

  // broken stones on 6.4 m, and the grey that tyres leave along the lane.
  let seed = 11;
  const luck = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    size = 6.4;
  const tar = new T.MeshLambertMaterial({
    color: asphalt,
    side: T.DoubleSide,
    map: panel(512, 512, (c) => {
      c.fillStyle = "#e2e1de";
      c.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 24; i++) {
        c.fillStyle = luck() < 0.5 ? "#00000009" : "#ffffff12";
        c.fillRect(0, luck() * 512, 512, 6 + luck() * 40);
      }
      for (let i = 0; i < 30000; i++) {
        c.fillStyle = luck() < 0.55 ? "#00000038" : "#ffffff48";
        c.fillRect(luck() * 512, luck() * 512, 1 + luck() * 1.6, 1 + luck() * 1.6);
      }
    }),
  });
  let way = 0;
  cuts.slice(1).forEach(({ points, colours, rail }, i) => {
    const last = cuts[i].points,
      from = way;
    way += last[3].distanceTo(points[3]) / size;
    colours.forEach((colour, k) => {
      const ends = [last[k], points[k], points[k + 1], last[k + 1]];
      if (colour === asphalt) quad(tar, ...ends, from, last[0].distanceTo(last[k]) / size, way - from, last[k].distanceTo(last[k + 1]) / size, 900);
      else quad(paint(colour), ...ends, 0, 0, 1, 1, 900);
    });
    if (rail) {
      const [a, b] = [last[7], points[7]];
      quad(paint(steel), a, b, b.clone().setY(b.y + 0.95), a.clone().setY(a.y + 0.95));
    }
    const p = points[3].clone().lerp(points[4], 0.5),
      over = points[4].clone().sub(points[3]);
    clear({ x: p.x, z: p.z, h: Math.atan2(over.z, over.x) }, over.length() + 5, 14);
  });
  // concrete in plates, bare or painted, with the weather that the other walls have.
  const plates = panel(256, 256, (c) => {
    c.fillStyle = "#fff";
    c.fillRect(0, 0, 256, 256);
    c.fillStyle = "#0000000d";
    for (const [x, wide] of [[14, 30], [70, 12], [96, 44], [168, 18], [204, 36]]) c.fillRect(x, 0, wide, 256);
    c.fillStyle = "#00000059";
    c.fillRect(0, 0, 3, 256);
    c.fillRect(128, 0, 2, 256);
  });
  const cast = (color) => weather(new T.MeshLambertMaterial({ color, map: plates, side: T.DoubleSide }), texture("wear"));
  const bare = cast(concrete),
    coat = cast(bright);
  // before the last bend the lane lies on a wall of concrete, 8 m above the tyres of laranjinha.
  for (let s = -260; s < -96; s += step) {
    const [p, q] = [from(s, 0), from(s + step, 0)],
      [a, b] = [measured(foot, s)[1], measured(foot, s + step)[1]];
    quad(bare, local(p, a, -11), local(q, b, -11), local(q, b - 0.1, -1), local(p, a - 0.1, -1), s / 8, 0, step / 8, 1, 900);
    quad(paint(white), local(p, a - 0.2, -1), local(q, b - 0.2, -1), local(q, b - 0.2, -0.2), local(p, a - 0.2, -0.2), 0, 0, 1, 1, 900);
  }
  // along the start both walls are painted, as in the photographs of 2026. they hide the rail of the kit.
  for (let s = -170; s < 344; s += step)
    for (const sign of [-1, 1]) {
      const [p, q] = [s, s + step].map((s) => {
        const at = track.at(s);
        return (up) => onRoad(at, sign * (at[sign < 0 ? "left" : "right"].wall - 0.03), up);
      });
      quad(coat, p(0), q(0), q(1.2), p(1.2), s / 8, 0, step / 8, 1, 900);
    }
  // where the lane lies above the road, the wall between them is as high as the lane and a rail more.
  for (let s = -40; s < 120; s += step) {
    const [p, q] = [from(s), from(s + step)],
      [a, b] = [track.at(s).left.wall + 0.5, track.at(s + step).left.wall + 0.5];
    quad(paint(concrete), local(p, a, -3), local(q, b, -3), local(q, b, 1.1), local(p, a, 1.1));
    quad(paint(white), local(p, a, 1.1), local(q, b, 1.1), local(q, b + 0.35, 1.1), local(p, a + 0.35, 1.1));
  }

  // the stands of the teams at the wall.
  for (let i = 0; i < 11; i++) {
    const s = 56 + i * 25,
      p = from(s),
      d = track.at(s).left.wall + 1.9,
      tint = team[i % team.length];
    block(p, d, 0, 0, 1.9, 0.9, 8.6, 0x373c42);
    block(p, d, 0, 2.6, 2.7, 0.2, 9, ink);
    block(p, d + 1.25, 0, 2.2, 0.2, 0.5, 9, tint);
    for (const end of [-4.2, 0, 4.2]) block(p, d, end, 0.9, 0.2, 1.7, 0.13, steel);
    for (let j = 0; j < 5; j++) block(p, d - 0.4, j * 1.54 - 3.1, 1.2, 0.12, 0.5, 0.95, 0x101b26);
  }

  // the building: garages below, an open deck over them, and the tents.
  const front = 25.4,
    depth = 23,
    span = 12,
    middle = front + depth / 2;
  for (let i = 0; i < 24; i++) {
    const p = from(42 + (i + 0.5) * span);
    clear({ ...local(p, middle), h: p.h }, depth + 4, span);
    block(p, middle, 0, -4, depth, 8.1, span + 0.1, 0xc9c9c4, 0, 1200);
    block(p, front - 0.5, 0, 3.55, 1.6, 0.62, span + 0.1, white, 0, 1100);
    block(p, front - 1.2, 0, 4.17, 0.07, 1.05, span, 0xb4c6c9, 0, 700);
    block(p, front - 1.2, 0, 5.22, 0.1, 0.07, span, steel, 0, 420);
    const tint = team[Math.floor(i / 2) % team.length];
    for (const a of [-2.9, 2.9]) {
      block(p, front - 0.12, a, 0, 0.3, 3.35, 5, 0x15191d, 0, 700);
      block(p, front - 0.3, a, 3.1, 0.4, 0.42, 5.4, tint, 0, 700);
      block(p, front - 0.35, a + 2.9, 0, 0.6, 3.6, 0.5, white, 0, 700);
      block(p, front - 0.4, a - 1.5, 0, 0.3, 1.5, 1.4, tint, 0, 420);
    }
  }
  tents(ctx, from, 42, 24, span, 4.17);

  // the house of the paddock behind a yard. the laser points give its place, its roof and where it has a second storey, the
  // picture of 2020 its stair towers, and a photograph of 2026 its white walls below a navy edge.
  for (const [s, long, count, height] of [[60, 36, 1, 4.2], [145, 134, 2, 3.75], [244.5, 65, 2, 3.75], [306, 58, 1, 4.2]])
    storeys(ctx, from(s), 64.7, 0, 12.6, long, count, height, 0xd6d6d0, navy);
  for (const [s, top] of [[139, 8.1], [209, 8.1], [303, 4.8]]) block(from(s), 72, 0, -8, 2.2, top + 8, 5, navy, 0, 1400);

  // the race control at the line: a high house, a higher one behind it, and a lower one towards the garages.
  const wall = 0xd2d2cd;
  storeys(ctx, from(8.5), 37.5, 0, 19.5, 30, 4, 3.7, wall);
  storeys(ctx, from(8.5), 53.5, 0, 8, 30, 5, 3.5, white);
  // two photographs of 2026 show its side to the access road: glass with one light storey, then a high wall without windows.
  block(from(8.5), 37.5, 15, -3.7, 18.6, 18.2, 0.5, 0x3a5261, 0, 1400);
  block(from(8.5), 37.5, 15.2, 0, 18.6, 3.7, 0.5, 0xb3b4b0, 0, 1400);
  block(from(8.5), 53.5, 15, -12, 8, 29.6, 0.5, white, 0, 1400);
  storeys(ctx, from(33), 37.5, 0, 19.5, 17, 3, 4.1, wall);

  // the footbridge at the end of the straight: a closed box 6.4 m over the road, with stairs on the right.
  const p = track.at(322);
  block(p, -12, 0, 6.5, 62, 0.45, 4.2, concrete, 0, 1300);
  block(p, -12, 0, 10.4, 62, 0.3, 4.6, white, 0, 1300);
  for (const a of [-2, 2]) {
    beam(local(p, -43, 8.2, a), local(p, 19, 8.2, a), 0.14, steel, false, 900);
    for (let x = -43; x < 19; x += 3.1) {
      beam(local(p, x, 6.9, a), local(p, x + 3.1, 10.4, a), 0.12, white, false, 700);
      beam(local(p, x, 6.9, a), local(p, x, 10.4, a), 0.14, white, false, 700);
    }
  }
  for (const side of [-24, 14.5]) block(p, side, 0, -3, 1, 9.6, 3, concrete, 0, 1000);
  beam(local(p, 19, 6.8), local(p, 30, 2), 2.2, concrete, false, 700);
}
