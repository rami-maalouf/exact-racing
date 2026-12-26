import * as T from "./three.js";
import { glaze, leds, lens } from "./lamps.js";
import { polish } from "./polish.js";
import { tyre } from "./tyre.js";
import { front, whirl } from "./whirl.js";

// the decoder is bundled with three, including its wasm. the garage makes
// no decoder request and the same models also work offline.
export function carLoader() {
  return new T.GLTFLoader().setMeshoptDecoder(T.MeshoptDecoder);
}

// the bumpers of the road cars hang 14 to 16 cm above the road behind the rear tyres, so nobody behind them sees a
// tyre and the car floats. a real bumper climbs there. all of the body that lies below this line moves up to it, and
// only the diffuser between the wheels stays low.
function tuck(source, body) {
  const axle = source.getObjectByName("RearR").position;
  const { radius, widths, slicks } = body.userData;
  if (slicks) return;
  const end = axle.z - radius, inner = Math.abs(axle.x) - widths[0] / 2, point = new T.Vector3();
  source.updateMatrixWorld(true);
  body.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const { position } = mesh.geometry.attributes, back = mesh.matrixWorld.clone().invert();
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      const rise = 0.25 + 0.12 * (end - point.z) - point.y, share = T.MathUtils.smoothstep(Math.abs(point.x), inner - 0.2, inner);
      if (point.z > end + 0.1 || rise < 0 || !share) continue;
      point.y += share * rise;
      point.applyMatrix4(back);
      position.setXYZ(i, point.x, point.y, point.z);
    }
  });
}

// all that a car needs once, before its first picture. lens is the middle and the size of its left headlamp.
export async function dress(source, lens, turn, film = false) {
  if (film) return;
  const body = source.getObjectByName("Chassis"), rear = source.getObjectByName("RearR");
  tuck(source, body);
  for (const name of ["Paint", "Glass"]) {
    const part = body.getObjectByName(name);
    if (part?.geometry.index) await polish(part.geometry, turn);
  }
  for (const name of lens ? ["Trim", "Metal", "Headlight"] : []) {
    await turn();
    glaze(body.getObjectByName(name).geometry, lens);
  }
  await turn();
  const rim = rear.children.find((mesh) => mesh.material.name === "Rim");
  if (rim?.geometry.attributes.color) front(rim);
}

// the glb contains one shaded shell and two linked pairs of wheels.
// all instances can share their glass, metal, tyres and vertex buffers.
const distant = new WeakMap();

// one small linear texture per compound for the whole grid. a slightly
// uneven rolling band on the slicks makes the speed visible from the nose.
// angled cuts on street tyres continue around the shoulders. use mip levels
// so these features fade smoothly across the grid. alpha holds the mean of
// each ring, which is all that the eye can see of a tread at speed.
const compounds = new Map();

function tyreTexture(slick) {
  if (compounds.has(slick)) return compounds.get(slick);
  const width = 128,
    height = 512;
  const data = new Uint8Array(width * height * 4);
  let seed = 0x7ab4a1;
  const noise = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296 - 0.5;
  };
  for (let i = 0; i < width; i++) {
    const x = (i + 0.5) / width - 0.5;
    const edge = Math.abs(x);
    const belt = Math.min(1, Math.max(0, (0.4 - edge) * 16));
    const grain = noise() * 0.21;
    let ring = 0;
    for (let j = 0; j < height; j++) {
      const angle = (j / height) * Math.PI * 2;
      const wear = grain + 0.094 * Math.sin(3 * angle + 7 * x) + 0.072 * Math.sin(8 * angle - 13 * x);
      let intensity = 0.66 + belt * wear + 0.18 * noise();
      if (!slick && edge < 0.383) {
        const rib = edge < 0.17 ? 0.28 : 0;
        const slot = Math.abs(Math.sin(angle * 24 + (edge * 1.14 + rib) * Math.PI));
        if (slot < 0.37) intensity *= 0.27 + slot;
      }
      const k = (i + j * width) * 4;
      const grey = Math.round(255 * Math.min(1, intensity));
      data[k] = data[k + 1] = data[k + 2] = grey;
      ring += grey / height;
    }
    for (let j = 0; j < height; j++) data[(i + j * width) * 4 + 3] = Math.round(ring);
  }
  const texture = new T.DataTexture(data, width, height);
  texture.generateMipmaps = true;
  texture.wrapT = T.RepeatWrapping;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.anisotropy = 2;
  texture.needsUpdate = true;
  compounds.set(slick, texture);
  return texture;
}

function simpleWheels(source, wheels, radius) {
  if (!distant.has(source)) {
    const geometry = T.mergeGeometries(
      wheels.map((pivot) => {
        const rubber = pivot.userData.hub.children.find((mesh) => mesh.material.name === "Rubber");
        const g = rubber.geometry;
        if (!g.boundingBox) g.computeBoundingBox();
        const width = g.boundingBox.max.x - g.boundingBox.min.x;
        const { x, y, z } = pivot.position;
        return new T.CylinderGeometry(radius, radius, width, 20).rotateZ(Math.PI / 2).translate(x, y, z);
      }),
    );
    const material = new T.MeshStandardMaterial({ color: 0x202229, roughness: 0.72 });
    distant.set(source, new T.Mesh(geometry, material));
  }
  return distant.get(source).clone();
}

export function motor(source, tag, lettering) {
  const body = source.getObjectByName("Chassis").clone();
  const { radius, plate } = body.userData;
  const paintPanel = body.getObjectByName("Paint");
  const paint = (paintPanel.material = paintPanel.material.clone());
  const driver = body.getObjectByName("Driver");
  // painted cars light the lens their own skin carries, if it has one.
  const rear = body.getObjectByName("Brakelight");
  const lights = rear ? (rear.material = body.userData.lens ? lens(rear.material, body.userData.lens) : leds(rear.material)) : null;
  // paint and glass mirror the place of this one car, so no other car can share them.
  const glass = body.getObjectByName("Glass");
  if (glass?.material) {
    glass.material = glass.material.clone();
    glass.material.transparent = Boolean(body.getObjectByName("Headlight"));
    glass.material.opacity = 0.748;
  }
  const wing = body.getObjectByName("Wing");
  if (wing) wing.name = "gt-wing";
  const ink = body.getObjectByName("Ink");
  if (ink) {
    ink.visible = Boolean(lettering);
    if (lettering) ink.material = lettering.body;
  }
  for (const mesh of body.children) mesh.receiveShadow = true;
  if (tag) {
    tag.position.fromArray(plate);
    body.add(tag);
  }
  // ordered across each axle from -x to +x. the driver looks towards +z.
  const wheels = ["RearR", "RearL", "FrontR", "FrontL"].map((key) => {
    const pivot = source.getObjectByName(key).clone();
    // negative scale is a mirror across the centre plane. keep the steer
    // angle independent of the decomposition used by the gltf reader.
    pivot.rotation.set(0, 0, 0);
    pivot.scale.set(Math.sign(pivot.position.x), 1, 1);
    const hub = new T.Group();
    const stands = [];
    for (const mesh of [...pivot.children]) {
      if (mesh.material.name === "Calliper") continue;
      if (mesh.material.name === "Rubber") {
        const procedural = Boolean(mesh.geometry.attributes.color);
        if (!mesh.material.map) {
          const rubber = mesh.material;
          if (procedural) {
            rubber.map = tyreTexture(body.userData.slicks);
            if (body.userData.slicks) {
              rubber.roughnessMap = rubber.map;
              rubber.roughness = 1;
            }
          }
          // the procedural tyres carry their black in vertex colours.
          const black = procedural ? 1 : 0.032;
          rubber.color.setScalar(1.46 * black);
        }
        const tread = tyre(mesh.material, procedural);
        mesh.material = tread.material;
        stands.push(tread.set);
      }
      // every brake has its own heat.
      if (mesh.material.name === "Rim") mesh.material = mesh.material.clone();
      if (mesh.material.name === "Lettering") mesh.material = lettering.side[pivot.position.x > 0 ? 1 : 0];
      hub.add(mesh);
    }
    pivot.userData.stand = (...args) => {
      for (const set of stands) set(...args);
    };
    pivot.userData.hub = hub;
    // keep the caliper on the upright.
    pivot.add(hub);
    pivot.userData.whirl = whirl(pivot, radius);
    return pivot;
  });
  const tyres = simpleWheels(source, wheels, radius);
  tyres.visible = false;
  const near = [...wheels, body.getObjectByName("Cockpit"), driver, lettering && ink].filter(Boolean);
  function distance(metres) {
    const far = metres > (tyres.visible ? 44 : 52);
    if (tyres.visible === far) return;
    tyres.visible = far;
    for (const part of near) part.visible = !far;
  }
  return { body, wheels, radius, paint, lights, wing, driver, tyres, distance };
}
