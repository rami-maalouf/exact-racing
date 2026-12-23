import * as T from "./three.js";
import { light } from "./light.js";
import { standing } from "./car-light.js";
import { vehicleShadow } from "./shadows.js";
import { carLoader, motor } from "./vector.js";
import { brakeLights } from "./lamps.js";
import { vehicle } from "./models.js";
import { exhaust } from "./exhaust.js";
import { ride } from "./ride.js";
import { colours } from "./team.js";

const palette = [0xff3913, 0x009cd2, 0xfac21e, 0x7938ee];

function badge() {
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 144;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#101217";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = "italic 900 102px Arial";
  ctx.textAlign = "center";
  ctx.fillStyle = "#f3f2eb";
  ctx.fillText("EXACT", 192, 109, 346);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const panel = new T.Mesh(new T.PlaneGeometry(0.36, 0.144), new T.MeshStandardMaterial({ map, roughness: 0.5 }));
  panel.rotation.y = Math.PI;
  return panel;
}

// decode only the selected chassis. variants, rivals and replays reuse its buffers.
export function garage(lighting) {
  const loader = carLoader();
  const plate = badge();
  const sources = new Map();
  const pending = new Map();
  function prepare(id) {
    const { asset } = vehicle(id);
    if (!pending.has(asset)) {
      const url = new URL(asset + ".glb", import.meta.url);
      const task = loader.loadAsync(url.href).then(
        ({ scene }) => {
          sources.set(asset, scene);
        },
        (error) => {
          pending.delete(asset);
          throw error;
        },
      );
      pending.set(asset, task);
    }
    return pending.get(asset);
  }
  const build = (id, index) => createCar(id, index, sources.get(vehicle(id).asset), plate, lighting);
  return { prepare, build };
}

const finishes = { gt3: 0x343b48, touring: 0xabb6bb, m3: 0x116255, g63: 0xe4e8eb, vector: 0xd8240e, formula: 0xd8240e };
// the middle and the size of the glass over the left headlamp, in metres.
const lenses = {
  gt3: [[0.66, 0.67, 2], [0.175, 0.175, 0.2]],
  m3: [[0.6, 0.675, 2.3], [0.21, 0.08, 0.16]],
  g63: [[0.645, 0.905, 2.23], [0.14, 0.14, 0.12]],
  vector: [[0.66, 0.6, 2.05], [0.2, 0.11, 0.22]],
};
lenses.touring = lenses.gt3;
// the eye collects light for about this many seconds, so a fast wheel blurs.
const glance = 1 / 100;
// radians that the top of a front and a rear tyre leans towards the car.
const cambers = {
  gt3: [0.031, 0.028],
  touring: [0.022, 0.026],
  m3: [0.019, 0.03],
  g63: [0, 0],
  vector: [0.044, 0.035],
  formula: [0.056, 0.031],
};
function createCar(id, index, source, plate, lighting) {
  const formula = id === "formula";
  const root = new T.Group();
  const rig = motor(
    source,
    formula ? null : plate.clone(),
    formula || id === "vector" ? colours(index) : null,
  );
  if (rig.wing) rig.wing.visible = id !== "touring";
  rig.paint.color.setHex(index === 0 && finishes[id] ? finishes[id] : palette[index]);
  const brakes = brakeLights(source, rig);
  const offset = formula ? -0.196 : 0;
  const rear = rig.wheels[0].position;
  const spec = vehicle(id);
  const contact = {
    rear: -rear.z - offset,
    front: rig.wheels[2].position.z + offset,
    halfTrack: Math.abs(rear.x),
    width: rig.body.userData.widths[0] / 2,
  };
  const hull = new T.Vector3(contact.width - 0.1, 2 * rig.radius + 0.06, 2.15);
  if (formula) hull.set(0.3, 0.6, 2);
  const { uniforms, stand } = standing(rig.body.userData.axles, hull);
  // the cover of the spare wheel is black, too.
  rig.body.traverse((mesh) => lighting.coat(mesh, uniforms, { lens: lenses[id], plain: id === "g63" }));
  const discs = rig.wheels.map((wheel) => {
    const heat = { value: 0 };
    wheel.traverse((mesh) => lighting.coat(mesh, uniforms, { heat, plain: formula }));
    return heat;
  });
  const shadow = vehicleShadow(spec, rig, {
    trackSun: light.sun,
    trackShade: light.sunShade,
    trackAtlas: light.sunAtlas,
  });
  root.add(shadow, rig.body, rig.tyres, ...rig.wheels);
  const spin = rig.wheels.map(() => 0);
  const springs = ride(spec, contact);
  const pipes = exhaust(id);
  const camber = cambers[id];
  function update(car, dt, distance, road, track) {
    const relative = road ? car.h - road.h : 0;
    shadow.material.uniforms.roadCurve.value.set(Math.sin(relative), Math.cos(relative), road?.curve ?? 0);
    rig.distance(distance);
    if (road) {
      springs.step(car, track, dt, road);
      stand(road, car.s, car.offset);
    } else springs.rest();
    // the cameras, the sound and the dust follow the same springs and the same fire.
    car.ride = springs;
    car.fire = pipes.step(car, dt);
    const { body, tyres } = springs;
    rig.wheels.forEach((wheel, i) => {
      const { x, z } = wheel.position, side = Math.sign(x);
      const tyre = tyres[3 - i];
      wheel.rotation.y = z > 0 ? -frontAngle(x, car.wheel ?? 0, spec.axle) : 0;
      // a wheel leans into the corner with the steering, and a little with the body.
      wheel.rotation.z = side * camber[z > 0 ? 0 : 1] - 0.13 * wheel.rotation.y - 0.25 * body.right;
      wheel.position.y = rig.radius + tyre.hub;
      // each tread turns at its own speed, so a locked wheel stands still.
      const tread = car["spin" + tyre.name] ?? car.speed;
      spin[i] = (spin[i] + (tread * dt) / rig.radius) % (2 * Math.PI);
      wheel.userData.hub.rotation.x = spin[i];
      wheel.userData.stand(spin[i], rig.radius - tyre.squash, side * wheel.rotation.z, tread * glance);
      wheel.userData.whirl((tread * glance) / rig.radius);
      discs[i].value = car["disc" + tyre.name] ?? 0;
    });
    rig.body.position.y = body.up;
    rig.body.rotation.set(-body.nose, 0, -body.right);
    brakes(car.brake);
  }
  // the driver's view replaces the low-detail seat, windows and driver.
  const interior = ["Cockpit", "Glass", "Driver"].map((key) => rig.body.getObjectByName(key)).filter(Boolean);
  return { root, update, stand, rig, offset, contact, interior };
}

// +x is the left upright. a positive steering input turns right.
function frontAngle(x, angle, axle) {
  return axle ? Math.atan2(Math.sin(angle), Math.cos(angle) + (x / axle) * Math.sin(angle)) : angle;
}
