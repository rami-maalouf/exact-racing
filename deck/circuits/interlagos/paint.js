import * as T from "../../three.js";

// the painted run-off, from the picture of 2020 with the colours of photographs of 2022: green, and blue where the names
// of the sponsors were. the names stay away. a field runs from one place of the lap to another, on the left (-1) or on
// the right, and lies between two distances from the middle of the road. two more numbers: what they are at its end.
const green = 0,
  blue = 1;
const fields = [
  [0, 344, 1, 7, 11, green],
  [0, 250, -1, 7, 11, green],
  [396, 516, 1, 14, 24, green, 18, 38],
  [418, 470, 1, 18, 28, blue, 20, 32],
  [470, 590, -1, 8.4, 18, green],
  [500, 566, -1, 10.5, 17, blue],
  [686, 992, 1, 7.6, 17, green],
  [1452, 1516, 1, 8, 50, green],
  [1516, 1604, 1, 8, 50, green, 8, 26],
  [1530, 1590, 1, 14, 34, blue, 14, 24],
  [1660, 1776, 1, 9.4, 19.5, green],
  [1796, 1984, 1, 6, 9, green],
  [1876, 2046, -1, 6, 9, green],
  [2040, 2146, -1, 10, 39, green],
  [2062, 2122, -1, 16, 32, blue],
  [2340, 2440, -1, 6.2, 9.5, green],
  [2976, 3244, 1, 8.6, 31, green, 8.6, 22],
  [3010, 3130, 1, 13, 26, blue],
  [3240, 3264, 1, 7, 10.5, green],
  [3096, 3154, -1, 6, 9, green],
  [3586, 3624, -1, 9, 18, green],
  [3664, 3964, 1, 7.4, 10.2, green],
  [3716, 3964, -1, 7.4, 10.2, green],
  [4139, 4309, 1, 7, 11, green],
  [4190, 4309, -1, 7, 11, green],
];

// one row for each side: where the paint begins and ends, and what part of it is blue, and where that lies.
export function paintwork(track) {
  const wide = 1440,
    cells = new Float32Array(wide * 2 * 2 * 4);
  for (const [from, to, side, inner, outer, kind, lastInner = inner, lastOuter = outer] of fields)
    for (let i = Math.ceil((from / track.length) * wide - 0.5); i < (to / track.length) * wide - 0.5; i++) {
      const t = ((i + 0.5) * track.length) / wide / (to - from) - from / (to - from),
        at = 4 * ((side < 0 ? 0 : wide) + i) + 2 * kind;
      cells[at] = inner + (lastInner - inner) * t;
      cells[at + 1] = outer + (lastOuter - outer) * t;
    }
  const map = new T.DataTexture(Uint16Array.from(cells.subarray(0, wide * 8), T.DataUtils.toHalfFloat), wide, 2, T.RGBAFormat, T.HalfFloatType);
  map.wrapS = T.RepeatWrapping;
  map.minFilter = map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}
