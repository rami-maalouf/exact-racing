import * as T from "./three.js";
import { sun } from "./light.js";
import { farCoast } from "./aurelia/far.js";
import { sea } from "./aurelia/sea.js";
import { town } from "./aurelia/town.js";
import { land } from "./aurelia/land.js";
import { flora, loadFlora } from "./flora.js";

// the shaders of the road still take the sun from here.
export { sun };

// the shape of the land is loaded once, by the first view that builds it.
let strips, built, ground, shade, plants, garden, ready;
const load = (name) => fetch(new URL(name, import.meta.url)).then((answer) => answer.json());
export const loadCoast = () =>
  (ready ??= Promise.all([
    load("./aurelia/far.json").then((shape) => (strips = shape)),
    load("./aurelia/town.json").then((lists) => (built = lists)),
    load("./aurelia/ground.json").then((shape) => (ground = shape)),
    load("./aurelia/garden.json").then((rows) => (garden = rows)),
    loadFlora(new URL("./aurelia/", import.meta.url)).then((set) => (plants = set)),
    new T.ImageBitmapLoader()
      .setOptions({ colorSpaceConversion: "none" })
      .loadAsync(new URL("./aurelia/shade.webp", import.meta.url).href)
      .then((picture) => (shade = picture)),
  ]).catch((error) => {
    ready = undefined;
    throw error;
  }));

// the light on the ground, drawn first into the picture that the road reads too.
export const groundShade = () => shade;

export async function coast(scene, turn) {
  const updateSea = await sea(scene, turn);
  await turn();
  farCoast(scene, strips);
  await turn();
  land(scene, ground);
  await turn();
  await town(scene, { ...built, ...ground }, turn);
  await turn();
  const updatePlants = await flora(scene, plants, garden, turn);
  return (time, eye) => {
    updateSea(time);
    updatePlants(time, eye);
  };
}
