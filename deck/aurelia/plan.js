// what people built on this coast, as one list of flat faces. the light baker
// in tools/coast lays the same list, so its picture always fits the walls.
import { boat } from "./boats.js";
import { along, cell, Mason, tone } from "./built.js";
import { fishery } from "./lagoon.js";
import { lavender } from "./lavender.js";
import { arcade, roadside } from "./roadside.js";
import { saltworks } from "./saltworks.js";
import { vineyard } from "./vines.js";

// the street on the quay wall stands this many metres above the road.
const STREET = 4.3;

const { stone } = tone;

// the bell tower of the old town: a square shaft, a storey of arches, an
// octagon and a small dome.
function belfry(mason, x, z, turn, foot) {
  const shaft = { skin: cell.plain, paint: [236, 206, 158], fine: 1 },
    ledge = { skin: cell.slab, paint: stone, fine: 1 };
  const box = (w, low, high, look, top = false) => mason.box({ x, z, w, d: w, turn, low, high, top, ...look });
  box(7.4, foot, 55, shaft);
  box(8.2, 55, 55.7, ledge, true);
  box(6.7, 55.7, 64.4, { ...shaft, skin: cell.arch, bay: 3.35, storey: 8.7 });
  box(7.6, 64.4, 65.1, ledge, true);
  mason.turned({ x, z, turn, sides: 8, rings: [[2.7, 65.1], [2.7, 71.6]], ...shaft, skin: cell.arch, bay: 2.07, storey: 6.5 });
  mason.turned({ x, z, turn, sides: 8, rings: [[3.2, 71.6], [3.2, 72.1], [2.5, 72.1]], ...ledge });
  mason.turned({ x, z, turn, sides: 8, rings: [[2.6, 72.1], [2.3, 74], [1.5, 75.6], [0.5, 76.5], [0.45, 78], [0.06, 78.6], [0.06, 80.6]], ...ledge, skin: cell.oldTile });
}

// the lighthouse on the point.
function lighthouse(mason, x, z, foot, size) {
  const white = { skin: cell.plain, paint: [244, 238, 224], fine: 2 },
    red = { ...white, paint: [178, 52, 38] };
  const spin = (rings, look) => mason.turned({ x, z, turn: 0.2, sides: 16, rings: rings.map(([r, y]) => [r * size, foot + y * size]), ...look });
  spin([[4.2, 0], [4.2, 1.2], [3.1, 1.2], [2.35, 9]], white);
  spin([[2.35, 9], [2.05, 13]], red);
  spin([[2.05, 13], [1.8, 17.4], [2.7, 18.2], [2.7, 18.6], [1.5, 18.6]], white);
  spin([[1.35, 18.6], [1.35, 21.2]], { ...white, skin: cell.modern, paint: [255, 236, 190], bay: (1.35 * Math.PI) / 8, storey: 2.6 });
  spin([[1.8, 21.2], [1.7, 21.5], [0.7, 22.7], [0.12, 23], [0.05, 24.6]], red);
  // a door, and windows that climb with the stairs. they look at the road, which passes in the north.
  const opening = (turn, low, high, wide, look) => {
    const [s, c] = [Math.sin(turn), Math.cos(turn)];
    const radius = (y) => 3.1 - (y - 1.2) * (y < 9 ? 0.0962 : 0.09) + 0.04;
    const at = (u, y, out) => {
      const r = (radius(y) + out) * size;
      return [x + r * s + u * c, foot + y * size, z - r * c + u * s, u + wide / 2, y - low];
    };
    for (const [grow, out, more] of [[0.16, 0, { paint: [222, 210, 186] }], [0, 0.03, look]])
      mason.toward([at(-wide / 2 - grow, low - grow, out), at(wide / 2 + grow, low - grow, out), at(wide / 2 + grow, high + grow, out), at(-wide / 2 - grow, high + grow, out)], [s, 0, -c], { skin: cell.plain, fine: 1, ...more });
  };
  const pane = { paint: [44, 54, 62] };
  opening(0.18, 1.2, 3.4, 1.1, { skin: cell.door, bay: 1.1, storey: 2.2 });
  for (const [turn, low] of [[-0.35, 5.2], [0.5, 8.4], [-0.2, 11.4], [0.35, 14.4]]) opening(turn, low, low + 1.05, 0.5, pane);
  // the rail of the gallery.
  const gallery = Array.from({ length: 13 }, (_, i) => [x + 2.6 * size * Math.sin((i * Math.PI) / 6), z - 2.6 * size * Math.cos((i * Math.PI) / 6)]);
  gallery.forEach(([px, pz], i) => {
    if (!i) return;
    const [qx, qz] = gallery[i - 1];
    mason.tubes.push([[px, foot + 18.6 * size, pz, 0.03], [px, foot + 19.7 * size, pz, 0.03], tone.iron]);
    for (const y of [19.1, 19.7]) mason.tubes.push([[qx, foot + y * size, qz, 0.025], [px, foot + y * size, pz, 0.025], tone.iron]);
  });
}

// boats at the quay of the old harbour with their sterns to the promenade, and some at anchor.
function fleet(mason, dice) {
  const moor = (x, z, turn, more) => boat(mason, { x, z, turn, dice, ...more });
  for (let z = -238; z < -62; z += dice() < 0.2 ? 11 : 5.2 + dice() * 0.8) moor(-28.5 - dice() * 1.5, z, -Math.PI / 2 + (dice() - 0.5) * 0.06);
  for (let z = -226; z < -110; z += 5.8) for (const side of [-1, 1]) moor(-84 + side * 8.5, z, (side * Math.PI) / 2 + (dice() - 0.5) * 0.08);
  mason.box({ x: -84, z: -168, w: 2.4, d: 130, low: -3.3, high: -2.25, skin: cell.slab, paint: stone, fine: 0.5 });
  for (const [x, z] of [[598, -78], [640, -24], [576, -8], [690, -96], [622, 58], [586, 122], [720, 30], [-92, 66], [-138, 10], [-70, 168], [-168, 120], [74, 268], [18, 262], [96, 322], [404, 262], [452, 236]]) moor(x + dice() * 8, z, 4.3 + (dice() - 0.5) * 0.7, { kind: "yacht", long: 11 + dice() * 6 });
}

export function lay({ houses, quay, terraces, pans }) {
  const mason = new Mason();
  for (const house of houses) mason.house(house);
  arcade(mason, quay, STREET, {
    front: { skin: cell.ashlar, paint: stone, fine: 1.6 },
    // behind the vaults: shops, boat sheds and doors.
    backs: [cell.shop, cell.door, cell.shop + 1, cell.arch, cell.shop + 2, cell.portal, cell.garage].map((skin) => ({ skin })),
  });
  belfry(mason, 81.5, -386.6, 0.28, 26);
  lighthouse(mason, 294, 390, 1, 1);
  mason.afloat.push({ x: 294, z: 404, along: [1, 0], long: 5, wide: 5, high: 9, paint: [244, 238, 224], mast: 23, thick: 2 });
  let seed = 17;
  const dice = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  fleet(mason, dice);
  roadside(mason, dice);
  saltworks(mason, pans, dice);
  fishery(mason, dice);
  vineyard(mason, dice);
  lavender(mason, dice);
  // olives stand on low terraces, each held by a wall of dry stone.
  for (const [step, ...line] of terraces) {
    const points = [];
    for (let i = 0; i < line.length; i += 2) points.push([line[i], line[i + 1]]);
    along(points, (long, at) =>
      mason.face([[...at(0, 0, step * 1.25 - 0.2), 0, 0], [...at(long, 0, step * 1.25 - 0.2), long, 0], [...at(long, 0, step * 1.25 + 1.4), long, 1.6], [...at(0, 0, step * 1.25 + 1.4), 0, 1.6]], { skin: cell.dry, paint: stone, fine: 1 }),
    );
  }
  return mason;
}
