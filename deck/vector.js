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
export async function dress(source, lens, turn) {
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

// what the eye sees of a car far away, besides its paint and its lamps: dark parts, glass and four tyres. one shape holds
// them all, because each draw of a small part costs as much time as the draw of a whole car.
const solid = ["Trim", "Metal", "Blade", "Glass", "gt-wing"];
function silhouette(source, body, wheels, radius, winged) {
  const known = distant.get(source) ?? new Map();
  distant.set(source, known);
  if (!known.has(winged)) {
    const trim = body.getObjectByName("Trim");
    if (!trim?.geometry.attributes.color) {
      const geometry = T.mergeGeometries(
        wheels.map((pivot, i) => {
          // the first rubber mesh on a multipart wheel may only cover its hub.
          const width = body.userData.widths[i < 2 ? 0 : 1];
          const { x, y, z } = pivot.position;
          const r = pivot.userData.radius ?? radius;
          return new T.CylinderGeometry(r, r, width, 20).rotateZ(Math.PI / 2).translate(x, y, z);
        }),
      );
      known.set(winged, new T.Mesh(geometry, new T.MeshStandardMaterial({ color: 0x202229, roughness: 0.72 })));
      return known.get(winged).clone();
    }
    const size = trim.geometry.attributes.color.itemSize;
    const shape = ({ attributes, index }, tint) => {
      const { position, normal, color } = attributes, plain = new T.BufferGeometry(), tone = new Float32Array(size * position.count).fill(1);
      for (let i = 0; i < position.count; i++) tint(tone, size * i, color, i);
      const copy = (from) => Float32Array.from({ length: 3 * from.count }, (_, i) => from.getComponent(Math.floor(i / 3), i % 3));
      plain.setAttribute("position", new T.BufferAttribute(copy(position), 3));
      plain.setAttribute("normal", new T.BufferAttribute(copy(normal), 3));
      plain.setAttribute("color", new T.BufferAttribute(tone, size));
      return plain.setIndex(Array.from(index.array));
    };
    const own = (tone, k, color, i) => tone.set([color.getX(i), color.getY(i), color.getZ(i)], k);
    // black parts mirror nothing, and a window does. so it is not quite black here.
    const glass = (tone, k) => tone.set([0.02, 0.024, 0.03], k);
    const rubber = (tone, k) => tone.set([0.0144, 0.0159, 0.0222], k);
    const parts = solid.filter((name) => winged || name !== "gt-wing").map((name) => body.getObjectByName(name)).filter(Boolean);
    const tyres = wheels.map((pivot) => {
      const { geometry: tread } = pivot.userData.hub.children.find((mesh) => mesh.material.name === "Rubber");
      if (!tread.boundingBox) tread.computeBoundingBox();
      const { min, max } = tread.boundingBox, { x, y, z } = pivot.position;
      return shape(new T.CylinderGeometry(radius, radius, max.x - min.x, 20).rotateZ(Math.PI / 2).translate(x, y, z), rubber);
    });
    const pieces = parts.map((part) => shape(part.geometry, part.name === "Glass" ? glass : own).applyMatrix4(part.matrix));
    known.set(winged, new T.Mesh(T.mergeGeometries([...pieces, ...tyres]), trim.material));
  }
  return known.get(winged).clone();
}

// three moves hidden parts along, too. on a full grid most of them are hidden, so they wait until they are seen again.
export function restful(part) {
  const move = part.updateMatrixWorld;
  part.updateMatrixWorld = function (force) {
    if (this.visible) move.call(this, force);
  };
  return part;
}

export function motor(source, tag, lettering, winged = true) {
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
  if (wing) {
    wing.name = "gt-wing";
    wing.visible = winged;
  }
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
      const band = mesh.material.name === "Tread";
      if (mesh.material.name === "Rubber" || band) {
        const tinted = Boolean(mesh.geometry.attributes.color);
        const procedural = tinted || band;
        if (!mesh.material.map) {
          const rubber = mesh.material;
          if (procedural) {
            const slick = body.userData.slicks || band;
            rubber.map = tyreTexture(slick);
            if (slick) {
              rubber.roughnessMap = rubber.map;
              rubber.roughness = 1;
            }
          }
          // a separate tread has no vertex tint.
          const black = tinted ? 1 : 0.032;
          rubber.color.setScalar(1.46 * black);
        }
        const tread = tyre(mesh.material, procedural);
        mesh.material = tread.material;
        stands.push(tread.set);
      }
      // every brake has its own heat.
      if (mesh.material.name === "Rim") mesh.material = mesh.material.clone();
      if (mesh.material.name === "Lettering") {
        const side = lettering.side[pivot.position.x > 0 ? 1 : 0];
        mesh.material = side.map ? side.clone() : side;
      }
      hub.add(mesh);
    }
    pivot.userData.stand = (...args) => {
      for (const set of stands) set(...args);
    };
    pivot.userData.hub = hub;
    // keep the caliper on the upright.
    pivot.add(hub);
    pivot.userData.whirl = whirl(pivot, radius, lettering?.side);
    return restful(pivot);
  });
  const far = silhouette(source, body, wheels, radius, winged);
  far.visible = false;
  const procedural = Boolean(body.getObjectByName("Trim")?.geometry.attributes.color);
  const near = procedural
    ? [...wheels, tag, lettering && ink, winged && wing, ...["Cockpit", "Driver", ...solid.slice(0, 4)].map((name) => body.getObjectByName(name))]
    : [...wheels, tag, body.getObjectByName("Cockpit"), driver];
  const parts = near.filter(Boolean);
  function distance(metres) {
    const away = metres > (far.visible ? 44 : 52);
    if (far.visible === away) return;
    far.visible = away;
    for (const part of parts) part.visible = !away;
  }
  return { body, wheels, radius, paint, lights, wing, driver, far, distance };
}
