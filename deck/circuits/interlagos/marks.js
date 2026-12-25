import * as T from "../../three.js";
import { local } from "../kit.js";

const red = 0xb5382c,
  white = 0xe8e8e4;

// what everybody at interlagos steers by. the laser points of 2017 give the place and the height of the mast at the last
// bend and of the water tower two kilometres behind it, a photograph of 2023 their form. the two white towers in the
// bowl are younger than that survey: their places are estimates from two photographs of 2026.
export function marks({ beam, mesh, paint, block }, ground) {
  const at = (x, z) => ({ x, y: ground(x, z), z, h: 0 });

  const mast = at(-94, -145),
    corner = (i, y) => {
      const r = 4.4 - y * 0.049,
        a = (i * Math.PI) / 2;
      return local(mast, r * Math.cos(a), y, r * Math.sin(a));
    };
  for (let k = 0; k < 9; k++) {
    const [low, high] = [(k * 72) / 9, ((k + 1) * 72) / 9],
      tint = k % 2 ? white : red;
    for (let i = 0; i < 4; i++) {
      beam(corner(i, low), corner(i, high), 0.34, tint, false, 2600);
      beam(corner(i, low), corner(i + 1, high), 0.16, tint, false, 900);
      beam(corner(i + 1, low), corner(i, high), 0.16, tint, false, 900);
      beam(corner(i, high), corner(i + 1, high), 0.18, tint, false, 900);
    }
  }
  beam(local(mast, 0, 70), local(mast, 0, 77), 0.3, red, false, 2600);
  for (const [y, a] of [[52, 1], [58, 2.4], [63, 4]]) block({ ...mast, h: a }, 2.4, 0, y, 0.5, 1.8, 1.8, white, 0, 900);

  const water = at(-357, -1771),
    side = [[4.2, -2], [3.6, 30], [4.4, 46], [8, 56], [15.5, 65], [15.5, 68], [2, 71], [0.4, 78]];
  mesh(
    new T.LatheGeometry(side.map(([r, y]) => new T.Vector2(r, y)), 14).translate(water.x, water.y, water.z),
    paint(0x5f8fae),
    7000,
  );

  for (const [x, z] of [[316, 281], [304, 182]]) {
    const foot = at(x, z),
      ribs = 10,
      // wide at the foot, narrow in the middle, and wide again below the platform.
      rib = (i, y) => {
        const r = 2.8 + 2.6 * Math.abs((y - 11.5) / 11.5) ** 1.8 + (y > 11.5 ? (y - 11.5) * 0.42 : 0),
          a = (i * 2 * Math.PI) / ribs;
        return local(foot, r * Math.cos(a), y, r * Math.sin(a));
      },
      levels = [-0.5, 4, 8, 11.5, 14.5, 17];
    for (let i = 0; i < ribs; i++) {
      levels.slice(1).forEach((y, k) => {
        beam(rib(i, levels[k]), rib(i, y), 0.3, white, false, 1400);
        beam(rib(i, levels[k]), rib(i + 1, y), 0.13, white, false, 700);
        beam(rib(i, y), rib(i + 1, y), 0.16, white, false, 700);
      });
      // the platform with its rail, and a crown of bars over it.
      const edge = (up, r) => local(foot, r * Math.cos((i * 2 * Math.PI) / ribs), up, r * Math.sin((i * 2 * Math.PI) / ribs)),
        next = (up, r) => local(foot, r * Math.cos(((i + 1) * 2 * Math.PI) / ribs), up, r * Math.sin(((i + 1) * 2 * Math.PI) / ribs));
      beam(edge(17, 6.6), next(17, 6.6), 0.35, white, false, 1400);
      beam(edge(18.1, 6.6), next(18.1, 6.6), 0.1, white, false, 500);
      beam(edge(17, 6.6), edge(18.1, 6.6), 0.1, white, false, 500);
      beam(edge(17, 6.6), edge(17, 0.4), 0.2, white, false, 700);
      beam(edge(17, 3), edge(20.6, 5.2 + (i % 3)), 0.16, white, false, 1000);
      beam(edge(20.6, 5.2 + (i % 3)), next(20.6, 5.2 + ((i + 1) % 3)), 0.12, white, false, 700);
    }
  }
}
