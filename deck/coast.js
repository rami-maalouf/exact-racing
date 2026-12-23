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

// a view loads the shape of the land once, before it draws for the first time.
let strips, built, ground, shade, plants, garden, visitors;
const load = (name) => fetch(new URL(name, import.meta.url)).then((answer) => answer.json());
export const loadCoast = () =>
  Promise.all([
    load("./aurelia/far.json").then((shape) => (strips = shape)),
    load("./aurelia/town.json").then((lists) => (built = lists)),
    load("./aurelia/ground.json").then((shape) => (ground = shape)),
    load("./aurelia/garden.json").then((rows) => (garden = rows)),
    loadCrowd().then((set) => (visitors = set)),
    loadFlora(new URL("./aurelia/", import.meta.url)).then((set) => (plants = set)),
    new T.ImageBitmapLoader()
      .setOptions({ colorSpaceConversion: "none" })
      .loadAsync(new URL("./aurelia/shade.webp", import.meta.url).href)
      .then((picture) => (shade = picture)),
  ]);

// the light on the ground, drawn first into the picture that the road reads too.
export const groundShade = () => shade;

export function coast(scene) {
  farCoast(scene, strips);
  const updateLand = land(scene, ground);
  const { afloat, reflect } = town(scene, { ...built, ...ground });
  const clock = sea(scene, afloat);
  stillWater(scene, ground.pans, clock);
  reflect(clock);
  const updatePlants = flora(scene, plants, garden),
    updatePeople = crowd(scene, visitors, people(visitors, built.quay));
  // who asks for less motion gets a slow sea.
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  return (time, eye) => {
    clock.value = calm.matches ? time * 0.15 : time;
    updateLand(eye);
    updatePlants(eye);
    updatePeople(time, eye);
  };
}
