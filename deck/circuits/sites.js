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
  // from tools/silverstone/stands.mjs, which reads them out of the laser survey and the map.
  silverstone: [
    { x: 808.5, z: -1241.87, y: 153.9, turn: 93, length: 86, rows: 30, seats: "blue", roof: "silver", room: 3.1, first: 1.7, rise: 0.21 },
    { x: 391.96, z: -1225.18, y: 150.9, turn: 84.6, length: 96.3, rows: 15, seats: "red", roof: "silver", room: 3.1, first: 1.7, rise: 0.39 },
    { x: 879.41, z: -1223.52, y: 152.3, turn: 131, length: 56.4, rows: 10, seats: "red", roof: "silver", room: 3.1, first: 1.7, rise: 0.39 },
    { x: 224.09, z: -1160.62, y: 150.3, turn: 50.2, length: 112, rows: 24, seats: "red", roof: "silver", room: 3.1, first: 1.92, rise: 0.215 },
    { x: 919.7, z: -1154.36, y: 155.8, turn: 164.8, length: 68.9, rows: 11, seats: "red", roof: "silver", room: 3.1, first: 1.7, rise: 0.182 },
    { x: 172.41, z: -1104.03, y: 150.3, turn: 32.6, length: 55.2, rows: 30, seats: "steel", roof: "silver", room: 3.1, first: 1.7, rise: 0.193 },
    { x: 149.17, z: -1069.09, y: 150.3, turn: 33.7, length: 28.3, rows: 26, seats: "steel", roof: "silver", room: 3.1, first: 1.7, rise: 0.219 },
    { x: 89.67, z: -949.86, y: 151.7, turn: 25.2, length: 173.7, rows: 18, seats: "steel", roof: "silver", room: 3.1, first: 1.7, rise: 0.289 },
    { x: 113.74, z: -808.2, y: 152.9, turn: -36.9, length: 125.9, rows: 26, seats: "blue", first: 1.96, rise: 0.295 },
    { x: 695.65, z: -550.28, y: 154.7, turn: 49.7, length: 74.7, rows: 19, seats: "blue", roof: "silver", room: 3.1, first: 1.7, rise: 0.374 },
    { x: 627.25, z: -494.64, y: 154.4, turn: 49.9, length: 79.2, rows: 16, seats: "blue", first: 3.78, rise: 0.248 },
    { x: 337.44, z: -434.65, y: 151.9, turn: 128.3, length: 69.4, rows: 17, seats: "blue", first: 3.02, rise: 0.25 },
    { x: 466.68, z: -429.31, y: 152.6, turn: 72.3, length: 80.7, rows: 16, seats: "steel", first: 5.5, rise: 0.15 },
    { x: 1020.09, z: -410.87, y: 155.8, turn: 171.9, length: 208.3, rows: 22, seats: "blue", roof: "silver", room: 3.1, first: 1.7, rise: 0.355 },
    { x: 200.75, z: -327.25, y: 151.5, turn: 40.6, length: 105.5, rows: 14, seats: "blue", roof: "silver", room: 3.1, first: 2.16, rise: 0.228 },
    { x: 152.23, z: -264.81, y: 151.5, turn: 38.9, length: 53, rows: 23, seats: "steel", roof: "silver", room: 3.1, first: 1.7, rise: 0.196 },
    { x: 129.31, z: -234.51, y: 151.5, turn: 32.5, length: 27.2, rows: 28, seats: "blue", roof: "silver", room: 3.1, first: 1.7, rise: 0.236 },
    { x: 113.38, z: -212.03, y: 151.5, turn: 41.2, length: 27.1, rows: 18, seats: "steel", first: 3.43, rise: 0.237 },
    { x: 950.07, z: -182.79, y: 151.8, turn: -106.9, length: 113.5, rows: 14, seats: "blue", first: 1.36, rise: 0.295 },
    { x: -32.86, z: -28.03, y: 144.9, turn: 38.2, length: 117, rows: 19, seats: "blue", roof: "silver", room: 3.1, first: 1.7, rise: 0.332 },
    { x: -97.99, z: 117.44, y: 148.2, turn: -5.2, length: 89.3, rows: 27, seats: "red", roof: "silver", room: 3.1, first: 1.7, rise: 0.248 },
    { x: -71.24, z: 190.53, y: 148.2, turn: -36.6, length: 88.7, rows: 26, seats: "steel", roof: "silver", room: 3.1, first: 1.92, rise: 0.218 },
    { x: -23.2, z: 248.2, y: 150.2, turn: -45, length: 40.4, rows: 12, seats: "blue", first: 2.29, rise: 0.272 },
    { x: 109.66, z: 356.81, y: 152.2, turn: -47.6, length: 149.6, rows: 20, seats: "blue", first: 2.9, rise: 0.236 },
    { x: 468.54, z: 561.72, y: 151.2, turn: -137.7, length: 103.4, rows: 32, seats: "blue", first: 1.1, rise: 0.371 },
    { x: 324.36, z: 574.81, y: 153.1, turn: -55.3, length: 72.8, rows: 30, seats: "blue", first: 1.1, rise: 0.4 },
    { x: 393.95, z: 598.26, y: 152.6, turn: -87.4, length: 72.7, rows: 29, seats: "blue", first: 1.1, rise: 0.403 },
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
