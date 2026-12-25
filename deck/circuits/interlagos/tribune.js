import { panel } from "../../armco.js";
import { board } from "../../light.js";
import * as T from "../../three.js";
import { local } from "../kit.js";

const white = 0xe4e4df,
  grey = 0x9aa0a4,
  pane = 0x1c3a33,
  rail = 0x1f6b46;

// the flag of brazil, without the words on its band.
const flag = (c) => {
  c.fillStyle = "#0a9a45";
  c.fillRect(0, 0, 640, 300);
  c.fillStyle = "#ffdc1e";
  c.beginPath();
  for (const [x, y] of [[90, 150], [320, 28], [550, 150], [320, 272]]) c.lineTo(x, y);
  c.fill();
  c.fillStyle = "#1c2f7c";
  c.beginPath();
  c.arc(320, 150, 74, 0, 7);
  c.fill();
  c.strokeStyle = "#f6f7f4";
  c.lineWidth = 12;
  c.beginPath();
  c.arc(292, 262, 118, -1.98, -0.72);
  c.stroke();
};

// beside the line: over the rows two storeys of the guests, below a high roof on white arms. the laser points of 2017
// give the length, the depth and the roof. what hangs below the roof is an estimate from photographs of 2026.
export function tribune({ track, block, beam, sign, facade, glass, clear }) {
  const p = track.at(11.5),
    long = 101;
  clear({ ...local(p, 24), h: p.h }, 24, long);
  // the house behind the rows, and the two floors that reach out over them.
  block(p, 29.5, 0, -7, 9, 19, long, 0xb9bab6, 0, 1300);
  for (const [y, side] of [[12, 19.4], [15.4, 18.4]]) {
    block(p, (side + 34.4) / 2, 0, y, 34.4 - side, 0.55, long, white, 0, 1300);
    block(p, side + 0.05, 0, y + 0.55, 0.06, 1.1, long, rail, 0, 900);
    block(p, side + 0.05, 0, y + 1.65, 0.12, 0.08, long, white, 0, 500);
  }
  block(p, 28, 0, 12.5, 12.4, 2.9, long - 0.5, pane, 0, 1300);
  facade(p, 21.7, 0, 12.55, long - 0.6, 2.85, glass, 0, 10, -1);
  block(p, 32, 0, 15.9, 4.4, 3.6, long - 0.5, 0x59605f, 0, 1300);
  // the roof with its arms.
  block(p, 23.2, 0, 19.65, 22.6, 0.3, long + 1, grey, 0.012, 1400);
  block(p, 11.9, 0, 19.2, 0.3, 0.8, long + 1, white, 0, 1400);
  for (const side of [15.5, 19, 22.5, 26]) block(p, side, 0, 19.4, 0.16, 0.2, long, white, 0, 500);
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10 - 0.5) * (long - 0.8),
      at = (side, y) => local(p, side, y, a);
    block(p, 27.5, a, 15.9, 0.42, 3.7, 0.42, white, 0, 900);
    block(p, 20, a, 0, 0.5, 12, 0.5, 0xb9bab6, 0, 700);
    beam(at(27.5, 16.5), at(12.2, 19.3), 0.36, white, false, 1000);
    for (const [low, high] of [[24.4, 22.4], [20.6, 18.6], [16.8, 15.2]]) {
      const y = 16.5 + ((27.5 - low) * 2.8) / 15.3;
      beam(at(low, y), at(high, 19.5), 0.13, white, false, 480);
      beam(at(low, y), at(low + 1.8, 19.5), 0.13, white, false, 480);
    }
    if (i < 10) beam(at(27.5, 16.4), local(p, 13, 19.4, a + 10), 0.12, white, false, 480);
  }
  const cloth = board({ map: panel(640, 300, flag), side: T.DoubleSide });
  for (const a of [-39.6, 39.6]) {
    const q = local(p, 19.3, 0, a);
    // it hangs along the rail, so it is a sign that looks across the road.
    sign({ x: q.x, y: p.y, z: q.z, h: p.h - Math.PI / 2 }, 0, 0, 12.3, 7.6, 3.5, cloth);
  }

  // the roof of the long stand after it ends in a girder.
  for (let s = 151; s < 309; s += 3.2) {
    const [a, b, c] = [track.at(s), track.at(s + 1.6), track.at(s + 3.2)],
      up = 18.5 - (s - 150) * 0.0045;
    beam(local(a, 16.4, up - 2), local(b, 16.4, up - 0.2), 0.16, white, false, 700);
    beam(local(b, 16.4, up - 0.2), local(c, 16.4, up - 2), 0.16, white, false, 700);
    beam(local(a, 16.4, up - 2), local(c, 16.4, up - 2), 0.2, white, false, 1000);
  }
}
