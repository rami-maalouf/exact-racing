// the finish-line surveys and the buildings use the same frame, in metres.
// each model is centred where the front of the upper tier meets the terrace.
export const sites = {
  spa: {
    name: "raidillon",
    x: 481.08,
    z: 213.68,
    y: 411,
    h: (164 * Math.PI) / 180,
    width: 31,
    length: 126,
    mid: 0,
    roof: 23,
  },
  spielberg: {
    name: "wing",
    x: -128.18,
    z: 54.8,
    y: 677.55,
    h: (-105 * Math.PI) / 180,
    width: 25,
    length: 418,
    mid: -41.8,
    roof: 16.3,
  },
};

// the other stands. each one is the middle of its front edge, beside the road at s or at
// a measured place, and it looks to the right of its direction, in degrees or along the road.
// up is the height of its foot above the road, and first the height of the first row above that.
export const stands = {
  spa: [
    { s: 58, side: -20.1, up: 1.2, length: 90, rows: 23, seats: "red", roof: "red", first: 2.7 },
    { s: 153, side: -21.3, up: 1, length: 91, rows: 17, seats: "steel" },
    { x: -183, z: -398, y: 424, turn: 79, length: 89, rows: 14, seats: "steel", roof: "silver" },
    { x: -101, z: -361, y: 420.8, turn: 115, length: 76, rows: 15, seats: "red" },
    { x: 60, z: -261, y: 412.4, turn: 122, length: 98, rows: 15, seats: "steel" },
    { x: 147, z: -188, y: 406, turn: 132, length: 93, rows: 25, seats: "steel", roof: "silver", first: 2.7 },
    { x: 253, z: -67, y: 394, turn: 139, length: 111, rows: 15, seats: "blue" },
    { s: 2460, side: -60, up: 2.2, length: 78, rows: 13, seats: "steel" },
    { s: 3930, side: 71, up: 5.2, length: 157, rows: 17, seats: "blue" },
    { s: 4552, side: -63, up: 4, length: 73, rows: 14, seats: "steel" },
    { s: 6745, side: -18.5, up: 0.6, length: 72, rows: 14, seats: "red", roof: "silver" },
    { x: 17, z: 94, y: 416, turn: -31.6, length: 53, rows: 15, seats: "steel" },
  ],
  spielberg: [
    { x: -365, z: 146, y: 694, turn: -101, length: 101, rows: 20, seats: "steel" },
    { x: -555, z: 49, y: 701, turn: -33.3, length: 65, rows: 21, seats: "blue", roof: "silver", first: 1.92 },
    {
      x: -618,
      z: -49,
      y: 703,
      turn: -33.3,
      length: 161,
      rows: 22,
      seats: "steel",
      roof: "silver",
      first: 1.92,
    },
    { x: -706, z: -198, y: 703, turn: -28.8, length: 152, rows: 20, seats: "blue" },
    { x: -758, z: -291, y: 705, turn: -25, length: 57, rows: 19, seats: "blue" },
    { s: 1360, side: -53, up: 3.2, length: 83, rows: 17, seats: "red" },
    { s: 1446, side: -62, up: 4.1, length: 130, rows: 15, seats: "steel" },
    { s: 2190, side: -72, up: 6, length: 120, rows: 22, seats: "blue" },
    { s: 2362, side: -60, up: 6.3, length: 124, rows: 18, seats: "red" },
    { s: 3100, side: 61, up: 4, length: 74, rows: 12, seats: "blue" },
    { s: 3947, side: -53, up: 2.9, length: 99, rows: 24, seats: "steel" },
  ],
};

export const tread = 0.81,
  rise = 0.39;

export function stand(track, { s, side, up, x, z, y, turn, rows, first = 1.7, ...rest }) {
  const place = { rows, first, depth: rows * tread, ...rest };
  if (s === undefined) return { x, z, y, h: (turn * Math.PI) / 180, ...place };
  const p = track.at(s);
  return {
    x: p.x + side * Math.cos(p.h),
    z: p.z + side * Math.sin(p.h),
    y: p.y + p.bank * side + up,
    h: p.h + (side > 0 ? Math.PI : 0),
    ...place,
  };
}
