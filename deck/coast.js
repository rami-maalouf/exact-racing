import * as T from "./three.js";
import { sun } from "./light.js";
import { farCoast } from "./aurelia/far.js";
import { sea } from "./aurelia/sea.js";
import { stillWater } from "./aurelia/stillwater.js";
import { town } from "./aurelia/town.js";
import { land } from "./aurelia/land.js";
import { flora, loadFlora } from "./flora.js";
import { crowd, loadCrowd } from "./crowd.js";
import { people } from "./aurelia/people.js";

// the shaders of the road still take the sun from here.
export { sun };

// the shape of the land is loaded once, by the first view that builds it.
let strips, built, ground, rock, shade, plants, garden, visitors, ready;
const load = (name) => fetch(new URL(name, import.meta.url)).then((answer) => answer.json());
export const loadCoast = () =>
  (ready ??= Promise.all([
    load("./aurelia/far.json").then((shape) => (strips = shape)),
    load("./aurelia/town.json").then((lists) => (built = lists)),
    load("./aurelia/ground.json").then((shape) => (ground = shape)),
    load("./aurelia/cliff.json").then((shape) => (rock = shape)),
    load("./aurelia/garden.json").then((rows) => (garden = rows)),
    loadCrowd().then((set) => (visitors = set)),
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
  farCoast(scene, strips);
  await turn();
  const updateLand = land(scene, ground, rock);
  await turn();
  const { afloat, reflect } = await town(scene, { ...built, ...ground }, turn);
  await turn();
  const ripples = await sea(scene, afloat, turn);
  await turn();
  stillWater(scene, ground.pans, ripples);
  reflect(ripples);
  await turn();
  const updatePlants = await flora(scene, plants, garden, turn);
  await turn();
  const updatePeople = await crowd(scene, visitors, people(visitors, built.quay), turn);
  // who asks for less motion gets a slow sea.
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  return (time, eye) => {
    ripples.time.value = calm.matches ? time * 0.15 : time;
    updateLand(eye);
    updatePlants(eye);
    updatePeople(time, eye);
  };
}
