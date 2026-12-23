import * as T from "../three.js";

// a tall strip of square cells becomes the layers of one texture. each cell
// repeats on its own, so neither a wall nor a far mip level sees its neighbour.
export function layers(name, side, count, colorSpace = T.NoColorSpace) {
  const map = new T.DataArrayTexture(null, side, side, count);
  map.colorSpace = colorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  const url = new URL(name, import.meta.url).href;
  new T.ImageBitmapLoader().setOptions({ colorSpaceConversion: "none" }).load(url, (picture) => {
    map.image.data = picture;
    map.needsUpdate = true;
  });
  return map;
}
