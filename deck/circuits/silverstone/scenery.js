import { crowd, loadCrowd } from "../../crowd.js";
import { loadFlora } from "../../flora.js";
import { loadLand } from "../land.js";
import { landscape } from "../landscape.js";
import { bleacher } from "../grandstands.js";
import { eventVillage } from "../landmarks.js";
import { pitRoad } from "../paddock.js";
import { hall, marshalPosts, screens, transport } from "../support.js";
import { audience } from "../people.js";
import { local } from "../kit.js";
import { stand, stands } from "../sites.js";
import { roofs, newer } from "../../survey/silverstone-roofs.js";
import { bridge, hotel, lanes, parks } from "../../survey/silverstone-map.js";
import { clubhouse } from "./clubhouse.js";
import { pits } from "./wing.js";

export const load = ({ key }, turn) =>
  Promise.all([loadLand(key, turn), loadFlora(new URL("../../forest/", import.meta.url)), loadCrowd()]);

const white = 0xe0e2e0,
  steel = 0x565f66,
  ink = 0x22282d;

// the posts of the marshals from the map of the circuit for 2026. less than nothing is on the left.
const posts = [
  [445, 1], [-520, 1.5], [680, 2.4], [850, 3], [-930, 3.5], [1085, 4.5], [1290, 5.2], [-1560, 5.6], [1810, 5.8],
  [1990, 6], [2200, 7], [-2370, 7.4], [-2480, 7.8], [-2680, 8.2], [2880, 8.6], [3040, 8.9], [-3130, 9], [-3350, 9.7],
  [-3600, 9.9], [-3740, 10], [3930, 10.5], [4010, 12], [-4190, 13.7], [4290, 14.2], [-4620, 14.5], [-5010, 14.9],
  [-5190, 15.2], [-5510, 15.7], [-5660, 17.4], [-5790, 18.1], [-190, 18.7],
];

// the raised banks beside the road, measured in the laser survey: from, to, side, and how far behind the barrier.
const slopes = [
  [440, 502, -1, 6, 22],
  [1700, 1792, -1, 6, 20],
  [3330, 3612, 1, 8, 25],
  [4120, 4204, 1, 9, 30],
  [5170, 5290, -1, 10, 36],
  [5300, 5444, 1, 7, 20],
  [5450, 5522, 1, 7, 16],
];

// the buildings that are not stands. the survey knows their outline and height, and a map of 2026 the outline of the newer ones.
function buildings(ctx, people, ground) {
  const { block, facade, glass, clear } = ctx;
  const places = stands.silverstone.map((site) => {
    const p = stand(ctx.track, site),
      middle = local(p, -p.depth / 2);
    return { x: middle.x, z: middle.z, reach: 6 + Math.min(p.depth, p.length) / 2, h: p.h, half: p.length / 2 };
  });
  const seated = (x, z) =>
    places.some((p) => {
      const dx = x - p.x,
        dz = z - p.z,
        along = dx * Math.sin(p.h) - dz * Math.cos(p.h),
        side = dx * Math.cos(p.h) + dz * Math.sin(p.h);
      return Math.abs(along) < p.half + 4 && Math.abs(side) < p.reach;
    });
  const sheds = [0x9aa1a4, 0xb9bcb8, 0x7d868b, 0xa8a49a, 0x8b9398];
  function shed(x, z, h, length, depth, height, i) {
    const p = { x, z, h, y: ground(x, z) };
    clear(p, depth, length);
    block(p, 0, 0, -3, depth, height + 3, length, sheds[i % sheds.length], 0, 900);
    block(p, 0, 0, height, depth + 0.5, 0.34, length + 0.5, i % 3 ? white : 0x6d757a, 0, 900);
    if (length < 16 || height < 3.2) return;
    // joints of the panels, a gutter with its pipes, and a wide door here and there.
    if (length > 40)
      for (const side of [-1, 1]) {
        const wall = (side * depth) / 2;
        block(p, wall + side * 0.32, 0, height - 0.12, 0.3, 0.26, length + 0.4, steel, 0, 620);
        for (let a = -length / 2, n = 0; a <= length / 2; a += 6, n++) {
          block(p, wall + side * 0.03, a, 0, 0.1, height - 0.2, 0.09, 0x6b7277, 0, 420);
          if (n % 4 === 2) block(p, wall + side * 0.2, a, 0, 0.16, height - 0.1, 0.16, steel, 0, 420);
          if (n % 6 === 4) block(p, wall + side * 0.06, a + 3, 0, 0.14, Math.min(4.4, height - 1), 5, 0x4a5359, 0, 620);
        }
      }
    for (const side of [-1, 1]) {
      facade(p, (side * depth) / 2 + side * 0.06, 0, height > 6 ? height - 3 : 1, length - 1.4, height > 6 ? 1.9 : 1.6, glass);
      for (let a = 4 - length / 2; a < length / 2 - 3; a += 9) block(p, (side * depth) / 2, a, 0, 0.24, 2.9, 3.6, steel, 0, 480);
    }
  }
  // the garages of a pit building look at the road.
  function garages([x, z, h, length, depth, , ...rest], side) {
    const height = Math.max(...rest.slice(0, 4)),
      p = { x, z, h, y: rest.at(-1) };
    clear(p, depth, length);
    block(p, 0, 0, -3, depth, height + 3, length, 0xa7acac, 0, 900);
    for (const end of [-1, 1])
      for (let x = 1.5 - depth / 2; x < depth / 2; x += 3) block(p, x, (end * length) / 2, 0, 0.09, height - 0.2, 0.12, 0x7f8687, 0, 420);
    // the roof stands three metres out. what is below it looks grey, not green like the grass that lights it.
    block(p, (side * 3) / 2, 0, height, depth + 3, 0.5, length + 1, white, 0, 900);
    block(p, (side * 3) / 2, 0, height - 0.16, depth + 2.8, 0.18, length + 0.8, 0x8b8ba8, 0, 900);
    // rooms above the garages, behind a balcony when there is height for them.
    const rooms = Math.min(2.3, height - 5.2);
    if (rooms > 0.8) {
      facade(p, (side * depth) / 2 + side * 0.1, 0, 5, length - 1, rooms, glass);
      block(p, (side * (depth + 1.4)) / 2, 0, 4.2, 1.8, 0.3, length, white, 0, 760);
      block(p, (side * (depth + 3)) / 2, 0, 5.3, 0.06, 0.07, length, steel);
      for (let a = -length / 2; a < length / 2; a += 2.8) block(p, (side * depth) / 2 + side * 0.14, a, 5, 0.12, rooms, 0.2, white);
    }
    for (let a = 3 - length / 2; a < length / 2 - 2; a += 5.6) {
      block(p, (side * depth) / 2, a, 0, 0.3, 3.4, 4.4, ink, 0, 620);
      block(p, (side * depth) / 2 + side * 0.12, a + 2.8, 0, 0.5, 4, 0.5, white, 0, 620);
    }
  }
  roofs.forEach((row, i) => {
    const [x, z, h, length, depth, , ...rest] = row,
      height = Math.max(...rest.slice(0, 4)),
      s = row[10];
    if (s === 186 || seated(x, z)) return;
    if (s === 2554) return clubhouse(ctx, people, ground, row);
    if (s === 2790 || s === 582) return garages(row, -1);
    if (length > 40 && depth > 15) return hall(ctx, ground, x, z, h, length, depth, height);
    shed(x, z, h, length, depth, height, i);
  });
  newer.forEach(([x, z, h, length, depth], i) => {
    if (seated(x, z)) return;
    // the long ones beside copse are halls for guests, and the small ones the new houses along the road to becketts.
    shed(x, z, h, length, depth, length > 100 ? 8.4 : length > 27 && length < 31 ? 9.6 : 6.5, i);
  });
}

// six storeys of rooms look over the straight, and a glass bridge leads from there to the wing.
function guests(ctx) {
  const { block, facade, glass, clear, beam } = ctx;
  {
    const [x, z, h, length, depth] = hotel[0],
      p = { x, z, h, y: 146 };
    clear(p, depth, length);
    block(p, 0, 0, -3, depth, 23.4, length, 0x3f464c, 0, 1300);
    block(p, 0, 0, 20.4, depth + 1, 0.5, length + 1, white, 0, 1300);
    for (const side of [-1, 1]) {
      facade(p, side * (depth / 2 + 0.05), 0, 0.4, length - 1, 3.4, glass);
      for (let storey = 1; storey < 6; storey++) {
        const y = 1.1 + storey * 3.25;
        facade(p, side * (depth / 2 + 0.05), 0, y, length - 1, 1.9, glass);
        block(p, side * (depth / 2 + 0.3), 0, y - 0.7, 0.8, 0.3, length, white, 0, 1000);
      }
      const end = local(p, 0, 0, (side * length) / 2 + side * 0.06),
        gable = { x: end.x, z: end.z, y: p.y, h: p.h };
      for (let storey = 1; storey < 6; storey++)
        for (const across of [-6, 0, 6]) ctx.sign(gable, across, 0, 1.1 + storey * 3.25, 3.2, 1.9, glass);
      for (let a = -length / 2; a <= length / 2; a += length / 28)
        block(p, side * (depth / 2 + 0.2), a, 3.6, 0.5, 16.8, 0.34, 0x69727a, 0, 760);
    }
  }
  const [x, z, h, length, depth] = bridge.find(([x]) => x > 0),
    p = { x, z, h, y: 146 };
  block(p, 0, 0, 14.5, depth, 0.5, length, white, 0, 1100);
  block(p, 0, 0, 18, depth + 0.4, 0.5, length, white, 0, 1100);
  for (const side of [-1, 1]) {
    facade(p, (side * depth) / 2, 0, 15, length, 3, glass);
    for (let a = -length / 2; a < length / 2; a += 4.4) {
      const post = (a, y) => local(p, (side * depth) / 2, y, a);
      beam(post(a, 15), post(Math.min(length / 2, a + 4.4), 18), 0.16, white, false, 760);
    }
  }
}

const spot = (x, z) => Math.floor(x / 5) * 4096 + Math.floor(z / 5);
// the ground between the barriers and a little more.
function course(track) {
  const cells = new Set();
  for (const p of track.points)
    for (let d = -p.left.wall - 9; d < p.right.wall + 9; d += 2.5) {
      const { x, z } = local(p, d);
      cells.add(spot(x, z));
    }
  return cells;
}

// the lanes of the pits lie on the ground behind the barriers. in front of the garages wing.js and pitRoad() draw them.
function pitLane(ctx, ground, line, level) {
  const { track, quad, paint, clear } = ctx;
  const bands = [-4, -3.75, -3.6, 3.6, 3.75, 4],
    colours = [0x696b6c, white, 0x646667, white, 0x696b6c].map(paint);
  const section = ([x, z], i) => {
    const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]],
      p = { x, z, y: 0, h: Math.atan2(b[0] - a[0], a[1] - b[1]) };
    const s = track.points.reduce((best, q, k) => (Math.hypot(q.x - x, q.z - z) < Math.hypot(track.points[best].x - x, track.points[best].z - z) ? k : best), 0),
      q = track.points[s],
      right = (x - q.x) * Math.cos(q.h) + (z - q.z) * Math.sin(q.h),
      foot = Math.max(...[-4, 0, 4].map((d) => ground(local(p, d).x, local(p, d).z))) + 0.05;
    return {
      p,
      row: bands.map((d) => local(p, d, Math.abs(foot - level) < 0.6 ? Math.max(foot, level - 0.01) : foot)),
      open: right > q.right.wall + 4.4 && !(right < 34 && (s < 192 || (s > 1349 && s < 1496))),
    };
  };
  const rows = line.map(section);
  for (let i = 1; i < rows.length; i++) {
    const [p, q] = [rows[i - 1], rows[i]];
    if (!p.open || !q.open) continue;
    colours.forEach((colour, k) => quad(colour, p.row[k], q.row[k], q.row[k + 1], p.row[k + 1]));
    if (i % 3 === 0) clear(p.p, 10, 12);
  }
}

// cars of the people who came. a park is full to its rim, with ways between the rows.
function parked(ctx, ground, road, [x, z, h, length, depth], share) {
  const { block, random, built } = ctx;
  const paints = [0xd9dbdb, 0x1c1f22, 0x7b8186, 0x9b1e22, 0x24406e, 0x3a4044, 0xb8bcbf, 0x53646b];
  const p = { x, z, h, y: 0 };
  for (let side = 3 - depth / 2; side < depth / 2 - 2; side += 7.6)
    for (let a = 2 - length / 2; a < length / 2 - 1; a += 2.7) {
      if (random() > share) continue;
      const q = { ...local(p, side, 0, a), h };
      if (built(q.x, q.z) || road.has(spot(q.x, q.z))) continue;
      q.y = ground(q.x, q.z);
      const van = random() < 0.12;
      block(q, 0, 0, 0.25, 4.3, van ? 1.5 : 0.62, 1.78, paints[Math.floor(random() * paints.length)], 0, 360);
      block(q, 0.2, 0, van ? 1.75 : 0.87, van ? 3.9 : 2.3, 0.5, 1.6, van ? white : 0x20272d, 0, 360);
    }
}

export async function build(ctx, [land, forest, bodies]) {
  const { scene, turn, track } = ctx;
  Object.assign(ctx, { land, forest });
  let watchScreens;
  const people = audience(ctx, bodies);
  const show = await landscape(ctx, async (ground, wood) => {
    for (const site of stands.silverstone) {
      await turn();
      bleacher(ctx, people, stand(track, site));
    }
    await turn();
    pits(ctx);
    guests(ctx);
    pitRoad(ctx, 2700, 2992, 21);
    for (const line of lanes) pitLane(ctx, ground, line, 146.5);
    await turn();
    buildings(ctx, people, ground);
    await turn();
    marshalPosts(ctx, ground, posts);
    for (const slope of slopes) {
      const places = people.slope(slope, ground, wood);
      for (let i = 20; i < places.length; i += 90) ctx.flags.hoist({ ...places[i], h: 0 }, 3.6 + ctx.random(), 1.2, "britain");
      await turn();
    }
    for (let i = 0; i < 9; i++) {
      const p = track.at(24 + 40 * i),
        { x, z } = local(p, p.right.wall + 1.1);
      ctx.flags.hoist({ x, y: Math.max(146.5, p.y) + 1, z, h: 0 }, 5.4, 1.4, "britain");
    }
    const beside = (s, side) => {
      const p = track.at(s),
        { x, z } = local(p, side);
      return [x, z, p.h - Math.sign(side) * 0.35];
    };
    watchScreens = screens(ctx, ground, [beside(620, 50), beside(2330, 60), beside(3180, 62), beside(4190, 58), beside(5190, 60), beside(5830, 58)]);
    transport(ctx, ground, 196, -118, 0.6 - Math.PI / 2, 24, 9);
    transport(ctx, ground, 168, -78, 0.6 - Math.PI / 2, 20, 9);
    eventVillage(ctx, ground, 236, -72, 0.6, 22);
    eventVillage(ctx, ground, 640, -1070, 1.48, 16);
    await turn();
    const road = course(track);
    for (const park of parks) {
      const away = Math.min(...track.points.filter((_, i) => i % 8 === 0).map((p) => Math.hypot(p.x - park[0], p.z - park[1])));
      if (away < 260) parked(ctx, ground, road, park, 0.55 * park[5]);
      await turn();
    }
  });
  const watch = await crowd(scene, bodies, people.rows, turn, people.tops);
  return (time, camera, state) => {
    show(camera);
    watch(time, camera.position);
    watchScreens(state);
  };
}
