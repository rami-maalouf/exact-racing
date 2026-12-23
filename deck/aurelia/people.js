import { beside, stands, step, tables } from "./roadside.js";

// who watches at costa aurelia, and from where. each row is a person for deck/crowd.js.
export function people(set, quay) {
  let seed = 91;
  const dice = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const pick = (list) => list[Math.floor(dice() * list.length)];
  const loose = (size) => (dice() - 0.5) * 2 * size;
  const rows = [];
  // sun is -1 where the shade picture knows the ground, and else the share of the sun.
  const put = (x, y, z, facing, kinds, sun = -1, sky = 1, walk = 0) => rows.push([x, y, z, facing, pick(kinds), sun, sky, walk]);

  // friends beside the road, shoulder to shoulder, some of them behind the others. one in five looks at a neighbour.
  function friends(s, side, foot, count, sun, sky) {
    for (let i = 0; i < count; i++) {
      const behind = count > 3 && i % 3 === 2 ? 0.75 : 0;
      const [x, z, h] = beside(s + (i - (count - 1) / 2) * (0.62 - behind * 0.1) + loose(0.12), side + Math.sign(side) * (behind + dice() * 0.25));
      put(x, foot, z, h - (Math.sign(side) * Math.PI) / 2 + (dice() < 0.2 ? loose(1.5) : loose(0.35)), dice() < 0.04 ? set.fans : set.stand, sun, sky);
    }
  }
  function along(from, to, every, side, most, foot = 0.04, sun, sky) {
    for (let s = from + dice() * every; s < to; s += every * (0.6 + dice() * 0.8)) friends(s, side + Math.sign(side) * dice() * 0.3, foot, 1 + Math.floor(dice() * most), sun, sky);
  }
  // somebody who strolls along the road and back.
  function stroll(s, side, foot, metres) {
    const [x, z, h] = beside(s, side);
    put(x, foot, z, h, set.walk, -1, 1, metres);
  }

  // the promenade: friends at the rail with the sea between them, and people who walk under the palms.
  along(2272, 2398, 13, -13, 5);
  along(2, 236, 13, -13, 5);
  for (const s of [12, 48, 71, 104, 133, 168, 196]) stroll(s, -14.8 - dice() * 0.6, 0.04, 14 + dice() * 14);
  for (const s of [22, 90, 150, 205]) stroll(s, -18, 0.04, 16 + dice() * 10);
  // some look at the boats.
  for (let s = 6; s < 240; s += 17 + dice() * 14) {
    const [x, z, h] = beside(s, -18.7);
    for (let i = 0; i < 1 + dice() * 2; i++) put(x, 0.04, z + i * 0.6, h - Math.PI / 2 + loose(0.5), set.stand);
  }
  // the harbour of the last corners: on the wall over the boats, and in front of the houses.
  along(2092, 2256, 15, -13, 4);
  along(2094, 2256, 9, 14.4, 6);
  for (const s of [2100, 2134, 2168, 2206, 2232]) stroll(s, 18.6 + dice(), 0.04, 16);
  // fishermen sit on the edge with their feet over the water.
  for (const s of [2098, 2127, 2131, 2180, 2224, 2227]) {
    const [x, z, h] = beside(s, -17.1);
    put(x, -0.45, z, h - Math.PI / 2 + loose(0.3), set.sit);
  }
  // the terrace of the cafe: somebody on every chair, and those who stand at its edge.
  for (const { seats } of tables()) for (const [x, z, facing] of seats) if (dice() < 0.9) put(x, 2.5, z, facing, set.sit, 0.35, 0.6);
  along(746, 799, 6, 17.5, 4, 2.5, 1, 1);
  // the terrace over the pits, and the bridge.
  along(4, 60, 3.4, 23.2, 4, 5.16, 1, 0.8);
  for (let u = -11; u < 11.5; u += 0.8 + dice() * 0.9) {
    const [x, z] = beside(1076.3, u);
    put(x, 11 - 0.0135 * u * u, z, beside(1078, 0)[2] + Math.PI + loose(0.4), dice() < 0.12 ? set.fans : set.stand, 1, 1);
  }
  // the stands.
  for (const { s, side, width, sun } of stands)
    for (let row = 0; row < 10; row++)
      for (let v = -width / 2 + 0.5; v < width / 2 - 0.3; v += 0.62) {
        // the way up between the seats.
        if (Math.abs(((v + width / 2) % 11) - 5.5) < 0.5 || dice() < 0.13) continue;
        const [x, z, h] = beside(s, side * (16.2 + row + 0.66)),
          facing = h - (side * Math.PI) / 2;
        put(x + v * Math.sin(h), step(row), z - v * Math.cos(h), facing + loose(0.25), dice() < 0.02 ? set.fans : set.sit, sun, 0.55);
      }
  // the town looks down from the street on its wall.
  let run = 0;
  for (let i = 0; i + 1 < quay.length; i++) {
    const [[ax, az], [bx, bz]] = [quay[i], quay[i + 1]],
      long = Math.hypot(bx - ax, bz - az),
      [tx, tz] = [(bx - ax) / long, (bz - az) / long];
    // fewer come to the long wall behind the fields.
    const rare = long > 100 ? 0.75 : 0.3;
    for (; run < long; run += dice() < rare ? 3.5 + dice() * 4 : 0.6 + dice() * 0.5) {
      const deep = 0.55 + (dice() < 0.25 ? 0.8 : dice() * 0.2);
      put(ax + tx * run + tz * deep, 4.3, az + tz * run - tx * deep, Math.atan2(-tz, -tx) + loose(0.4), set.stand);
    }
    run -= long;
  }
  // the fields inside of the lap, and the rocks by the sea.
  for (const [from, to, side] of [[70, 230, 14], [300, 470, 14], [520, 640, 14], [840, 960, 14], [1110, 1280, 14], [1310, 1470, 14], [1500, 1780, 14.6], [1820, 1900, 14], [1920, 2070, 14]]) along(from, to, 21, side, 6, 0);
  for (const s of [1348, 1352, 1492, 1500, 1568, 1645, 1660, 1838, 1846, 1990]) friends(s, -13.1, 0, 1 + Math.floor(dice() * 3));
  // on the rock of the lighthouse, on its causeway and on the mole.
  for (const [x, y, z] of [[293.6, 0.22, 356], [293.2, 0.22, 357], [294, 0.22, 368], [289, 1.3, 383], [290, 1.3, 382.6], [300, 1.3, 384]]) put(x, y, z, loose(0.6), set.stand, 1);
  for (const [x, z] of [[-30, 238], [12, 254.6], [13, 255], [56, 268.6], [110, 283]]) put(x, -1.5, z, 0.4 + loose(0.8), set.stand, 1);
  return rows;
}
