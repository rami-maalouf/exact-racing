import * as T from "./three.js";
import { vehicleShadow } from "./shadows.js";
import { carLoader, motor } from "./vector.js";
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
  const panel = new T.Mesh(new T.PlaneGeometry(0.36, 0.144), new T.MeshBasicMaterial({ map }));
  panel.rotation.y = Math.PI;
  return panel;
}

export async function loadCars() {
  const loader = carLoader();
  const load = (name) => loader.loadAsync(new URL(name + ".glb", import.meta.url).href);
  const [formula, gt] = await Promise.all([load("formula"), load("vector-gt")]);
  const plate = badge();
  return (open, index) => vehicle(open, index, open ? formula.scene : gt.scene, open ? null : plate.clone());
}

function vehicle(formula, index, source, tag) {
  const root = new T.Group();
  const rig = motor(source, tag, colours(index));
  rig.paint.color.setHex(palette[index]);
  const offset = formula ? -0.196 : 0;
  const rear = rig.wheels[0].position;
  const contact = {
    rear: -rear.z - offset,
    halfTrack: Math.abs(rear.x),
    width: rig.body.userData.widths[0] / 2,
  };
  root.add(vehicleShadow(formula, rig), rig.body, rig.tyres, ...rig.wheels);
  let spin = 0;
  function update(car, dt, distance) {
    rig.distance(distance);
    spin = (spin + (car.speed * dt) / rig.radius) % (2 * Math.PI);
    for (const wheel of rig.wheels) {
      wheel.rotation.y = wheel.position.z > 0 ? -(car.wheel ?? 0) : 0;
      wheel.userData.hub.rotation.x = spin;
    }
    rig.body.rotation.x = T.MathUtils.damp(
      rig.body.rotation.x,
      T.MathUtils.clamp(-(car.ax ?? 0) * (formula ? 0.00063 : 0.0021), -0.027, 0.04),
      12,
      dt,
    );
    rig.body.rotation.z = T.MathUtils.damp(
      rig.body.rotation.z,
      T.MathUtils.clamp(-(car.ay ?? 0) * (formula ? 0.0006 : 0.0028), -0.042, 0.042),
      10,
      dt,
    );
    if (formula) rig.lights.emissiveIntensity = car.brake > 0.05 ? 2.55 : 0.31;
    else rig.lights.emissiveIntensity = car.brake > 0.05 ? 3 : 0.4;
  }
  // the driver's view replaces the low-detail seat, windows and driver.
  const interior = ["Cockpit", "Glass", "Driver"].map((key) => rig.body.getObjectByName(key)).filter(Boolean);
  return { root, update, rig, offset, contact, interior };
}
