import * as T from "./three.js";

// for a picture that a circuit paints out of numbers. the chip has its own copy after the first use, and a circuit is built
// again when the chip loses it, so the page keeps only the size.
export const once = (map) => Object.assign(map, { onUpdate: () => (map.image.data = new map.image.data.constructor()) });

// a tall strip of square cells becomes the layers of one texture. each cell
// repeats on its own, so neither a wall nor a far mip level sees its neighbour.
export function layers(url, side, count, colorSpace = T.NoColorSpace) {
  const map = new T.DataArrayTexture(null, side, side, count);
  map.colorSpace = colorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  new T.ImageBitmapLoader().setOptions({ colorSpaceConversion: "none" }).load(
    url,
    (picture) => {
      map.image.data = picture;
      map.needsUpdate = true;
    },
    undefined,
    () => {
      // keep warmup from stalling if an optional strip fails to download.
      map.image = { data: new Uint8Array(count * 4), width: 1, height: 1, depth: count };
      map.generateMipmaps = false;
      map.needsUpdate = true;
    },
  );
  return map;
}
