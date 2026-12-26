import { once } from "./layers.js";
import * as T from "./three.js";

// a circuit at night. rows of lamps on masts light the road as evenly as the sun does by day, so the game keeps one
// light with one shadow. what changes is how much of it reaches a place: all of it between the walls, less between two
// masts, and little on the ground behind the walls. a picture of the lap from above holds that, where the clouds are by day.
const texel = 2.5,
  room = 60;

// one over the size of the picture, where its corner lies, and the share of the light that is missing.
export async function lampLight({ points, step }, { pitch, fall, stray }, turn) {
  const xs = points.map((p) => p.x),
    zs = points.map((p) => p.z);
  const west = Math.min(...xs) - room,
    north = Math.min(...zs) - room;
  const width = Math.ceil((Math.max(...xs) + room - west) / texel),
    height = Math.ceil((Math.max(...zs) + room - north) / texel);
  const lit = new Float32Array(width * height);
  const reach = 3 * fall;
  for (const [i, p] of points.entries()) {
    if (i % 200 === 0) await turn();
    // a pool of light under each mast, and less of it half way to the next.
    const from = (i * step) % pitch,
      mast = 0.3 + 0.7 * Math.exp(-((Math.min(from, pitch - from) / (0.3 * pitch)) ** 2));
    const wide = Math.max(p.left.wall, p.right.wall) + reach;
    const cs = Math.cos(p.h),
      sn = Math.sin(p.h);
    const first = (v, low) => Math.max(0, Math.floor((v - wide - low) / texel));
    const to = (v, low, size) => Math.min(size - 1, Math.ceil((v + wide - low) / texel));
    const bottom = to(p.z, north, height),
      left = first(p.x, west),
      right = to(p.x, west, width);
    // only the ground right beside this station, or the ends of a bend would grow round. that strip is two texels deep on
    // both sides of the station, so most rows do not reach it, and the others only with a few texels.
    const deep = 2 * texel,
      lean = sn || 1e-9,
      tall = (deep + (wide + deep) * Math.abs(sn)) / Math.abs(cs),
      half = Math.abs(deep / lean) / texel + 1;
    for (let z = first(p.z, north); z <= bottom; z++) {
      const dz = north + (z + 0.5) * texel - p.z;
      if (Math.abs(dz) > tall) continue;
      const middle = (p.x + (dz * cs) / lean - west) / texel,
        end = Math.min(right, middle + half);
      for (let x = Math.max(left, Math.floor(middle - half)); x <= end; x++) {
        const dx = west + (x + 0.5) * texel - p.x;
        if (Math.abs(dx * sn - dz * cs) > deep) continue;
        const side = dx * cs + dz * sn;
        const past = Math.max(0, side < 0 ? -side - p.left.wall : side - p.right.wall);
        const at = z * width + x;
        lit[at] = Math.max(lit[at], mast * Math.exp(-past / fall));
      }
    }
  }
  await turn();
  // most of the land lies in the dark, and so does the edge.
  const dark = Math.round(255 * (1 - stray)),
    data = new Uint8Array(lit.length).fill(dark);
  for (let z = 1; z < height - 1; z++)
    for (let i = z * width + 1; i < z * width + width - 1; i++) if (lit[i] > stray) data[i] = Math.round(255 * (1 - lit[i]));
  const map = once(new T.DataTexture(data, width, height, T.RedFormat));
  map.minFilter = map.magFilter = T.LinearFilter;
  map.unpackAlignment = 1;
  map.needsUpdate = true;
  const scale = [1 / width / texel, 1 / height / texel];
  return { map, scale, corner: [-west * scale[0], -north * scale[1]] };
}
