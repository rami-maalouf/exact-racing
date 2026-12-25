import * as T from "./three.js";
import { circuit } from "./track.js";

// a circuit at night. rows of lamps on masts light the road as evenly as the sun does by day, so the game keeps one
// light with one shadow. what changes is how much of it reaches a place: all of it between the walls, less between two
// masts, and little on the ground behind the walls. a picture of the lap from above holds that, where the clouds are by day.
const texel = 2.5,
  room = 60;

// one over the size of the picture, where its corner lies, and the share of the light that is missing.
export function lampLight(key, { pitch, fall, stray }) {
  const { points, step } = circuit(key);
  const xs = points.map((p) => p.x),
    zs = points.map((p) => p.z);
  const west = Math.min(...xs) - room,
    north = Math.min(...zs) - room;
  const width = Math.ceil((Math.max(...xs) + room - west) / texel),
    height = Math.ceil((Math.max(...zs) + room - north) / texel);
  const lit = new Float32Array(width * height);
  const reach = 3 * fall;
  points.forEach((p, i) => {
    // a pool of light under each mast, and less of it half way to the next.
    const from = (i * step) % pitch,
      mast = 0.5 + 0.5 * Math.exp(-((Math.min(from, pitch - from) / (0.3 * pitch)) ** 2));
    const wide = Math.max(p.left.wall, p.right.wall) + reach;
    const cs = Math.cos(p.h),
      sn = Math.sin(p.h);
    const first = (v, low) => Math.max(0, Math.floor((v - wide - low) / texel));
    const to = (v, low, size) => Math.min(size - 1, Math.ceil((v + wide - low) / texel));
    for (let z = first(p.z, north); z <= to(p.z, north, height); z++) {
      for (let x = first(p.x, west); x <= to(p.x, west, width); x++) {
        const dx = west + (x + 0.5) * texel - p.x,
          dz = north + (z + 0.5) * texel - p.z;
        // only the ground right beside this station, or the ends of a bend would grow round.
        if (Math.abs(dx * sn - dz * cs) > 2 * texel) continue;
        const side = dx * cs + dz * sn;
        const past = Math.max(0, side < 0 ? -side - p.left.wall : side - p.right.wall);
        const at = z * width + x;
        lit[at] = Math.max(lit[at], mast * Math.exp(-past / fall));
      }
    }
  });
  const data = new Uint8Array(lit.length);
  lit.forEach((v, i) => {
    const edge = i % width === 0 || i % width === width - 1 || i < width || i >= lit.length - width;
    data[i] = Math.round(255 * (1 - (edge ? stray : Math.max(stray, v))));
  });
  const map = new T.DataTexture(data, width, height, T.RedFormat);
  map.minFilter = map.magFilter = T.LinearFilter;
  map.unpackAlignment = 1;
  map.needsUpdate = true;
  const scale = [1 / width / texel, 1 / height / texel];
  return { map, scale, corner: [-west * scale[0], -north * scale[1]] };
}
