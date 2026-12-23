import * as T from "./three.js";
import { sun } from "./light.js";
import { farCoast } from "./aurelia/far.js";
import { sea } from "./aurelia/sea.js";
import { town } from "./aurelia/town.js";

// the shaders of the road still take the sun from here.
export { sun };

// the shape of the land comes with the page, so it stands in the first picture.
let strips, built;
const load = (name) => fetch(new URL(name, import.meta.url)).then((answer) => answer.json());
export const ready = Promise.all([
  load("./aurelia/far.json").then((shape) => (strips = shape)),
  load("./aurelia/town.json").then((lists) => (built = lists)),
]);

export function coast(scene, { mesh, box, stone, random, texture }) {
  const updateSea = sea(scene);
  farCoast(scene, strips);
  town(scene, built);

  // a lighthouse just offshore is visible as the cars rejoin the main straight.
  const white = 0xfff0d4,
    red = 0xa03c2d;
  for (let i = 0; i < 24; i++) {
    const a = i * 2.399;
    stone(-156 + 16 * Math.cos(a), -2.35, 192 + 13 * Math.sin(a), 22, 11, 18, 0x907e68);
  }
  for (let i = 0; i < 5; i++) {
    const band = mesh(
      new T.CylinderGeometry(5.2 - i * 0.43, 5.63 - i * 0.43, 6, 20),
      new T.MeshLambertMaterial({ color: i % 2 ? red : white }),
    );
    band.position.set(-156, 3 + i * 6, 192);
  }
  box(-156, 30, 192, 9, 0.66, 9, 0x333539);
  box(-156, 31.8, 192, 5, 3, 5, 0xffce74);
  box(-156, 33.5, 192, 6, 0.58, 6, 0x333539);
  box(-156, 35.1, 192, 0.19, 4.2, 0.19, white);
  for (const a of [-1, 1]) {
    box(-156 + a * 4.38, 31.25, 192, 0.16, 0.15, 8.9, 0x343239);
    box(-156, 31.25, 192 + a * 4.38, 8.9, 0.15, 0.16, 0x343239);
    for (let i = -2; i <= 2; i++) {
      box(-156 + a * 4.38, 30.7, 192 + i * 2.14, 0.12, 1.2, 0.12, 0x343239);
      box(-156 + i * 2.14, 30.7, 192 + a * 4.38, 0.12, 1.2, 0.12, 0x343239);
      box(-156 + a * 2.5, 31.8, 192 + i * 1.25, 0.14, 3, 0.13, 0x312d2e);
      box(-156 + i * 1.25, 31.8, 192 + a * 2.5, 0.13, 3, 0.14, 0x312d2e);
    }
  }
  for (let i = 0; i < 5; i++) {
    box(
      -156 + (5.54 - i * 0.43) * 0.71,
      3 + i * 6,
      192 - (5.54 - i * 0.43) * 0.7,
      0.86,
      1.74,
      0.37,
      0x293339,
      0.79,
    );
  }

  // the waterline is studded with rocks, breakwaters and moored sloops.
  for (let i = 0; i < 390; i++) {
    const width = 4 + random() * 10;
    const west = i < 225;
    stone(
      west ? -33 - random() * 9 : random() * 710 - 35,
      -2.8,
      west ? random() * 765 - 378 : 393 + random() * 7,
      width,
      2 + random() * 2.3,
      width * 0.88,
      random() < 0.5 ? 0x9f8873 : 0xbaaa8e,
    );
  }
  const sails = [];
  for (let i = 0; i < 40; i++) {
    const west = i % 2;
    const x = west ? -66 - random() * 300 : random() * 620;
    const z = west ? random() * 720 - 326 : 461 + random() * 192;
    const h = 10 + random() * 13;
    box(x, -2.26, z, 10, 1.4, 3, 0xeee9d6);
    box(x, -1.65, z, 6, 1, 3, 0x39505c);
    box(x, h / 2 - 2, z, 0.13, h, 0.13, 0xddd8c6);
    sails.push(
      x,
      -0.3,
      z,
      x + 5.7,
      -0.3,
      z,
      x,
      h - 2,
      z,
      x - 0.3,
      -0.3,
      z,
      x - 4,
      -0.3,
      z,
      x - 0.3,
      h - 5,
      z,
    );
  }
  const sail = new T.BufferGeometry();
  sail.setAttribute("position", new T.Float32BufferAttribute(sails, 3));
  mesh(sail, new T.MeshBasicMaterial({ color: 0xfff9ed, side: T.DoubleSide }));
  return updateSea;
}
