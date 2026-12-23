import * as T from "./three.js";
import { sun } from "./light.js";
import { farCoast } from "./aurelia/far.js";
import { sea } from "./aurelia/sea.js";
import { town } from "./aurelia/town.js";
import { land } from "./aurelia/land.js";

// the shaders of the road still take the sun from here.
export { sun };

// the shape of the land comes with the page, so it stands in the first picture.
let strips, built, ground, shade;
const load = (name) => fetch(new URL(name, import.meta.url)).then((answer) => answer.json());
export const ready = Promise.all([
  load("./aurelia/far.json").then((shape) => (strips = shape)),
  load("./aurelia/town.json").then((lists) => (built = lists)),
  load("./aurelia/ground.json").then((shape) => (ground = shape)),
  new T.ImageBitmapLoader()
    .setOptions({ colorSpaceConversion: "none" })
    .loadAsync(new URL("./aurelia/shade.webp", import.meta.url).href)
    .then((picture) => (shade = picture)),
]);

// the light on the ground, drawn first into the picture that the road reads too.
export const groundShade = () => shade;

export function coast(scene) {
  const updateSea = sea(scene);
  farCoast(scene, strips);
  land(scene, ground);
  town(scene, { ...built, ...ground });
  return updateSea;
}
