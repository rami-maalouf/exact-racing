import * as T from "./three.js";
import { vehicleShadow } from "./shadows.js";
import { carLoader, motor } from "./vector.js";
import { brakeLights } from "./lamps.js";
import { vehicle } from "./models.js";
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
  const loaded = (id) => sources.has(vehicle(id).asset);
  return { prepare, loaded, build };
}

const finishes = { gt3: 0x343b48, touring: 0xabb6bb, m3: 0x116255, g63: 0xe4e8eb };
// licensed fan models whose liveries are baked into the paint textures:
// no EXACT plate, and white paint so the finish stays true to the film.
const film = new Set([
  "mcqueen", "jackson-storm", "cruz-ramirez", "snot-rod", "dj",
  "shu-todoroki", "bobby-swift", "tow-mater", "doc-hudson", "sally",
  "sarge", "fillmore", "guido", "larry-rv", "leak-less-52", "rpm-64",
]);
function createCar(id, index, source, plate, lighting) {
  const formula = id === "formula";
  const root = new T.Group();
  const rig = motor(
    source,
    formula || film.has(id) ? null : plate.clone(),
    formula || id === "vector" ? colours(index) : null,
  );
  if (rig.wing) rig.wing.visible = id !== "touring";
  // the film livery is baked into the paint texture; white keeps it true.
  rig.paint.color.setHex(film.has(id) ? 0xffffff : index === 0 && finishes[id] ? finishes[id] : palette[index]);
  const brakes = brakeLights(source, rig);
  const offset = formula ? -0.196 : 0;
  const rear = rig.wheels[0].position;
  const spec = vehicle(id);
  const roll = id === "g63" ? 0.0064 : id === "m3" ? 0.0038 : formula ? 0.0006 : 0.0028;
  const contact = {
    rear: -rear.z - offset,
    front: rig.wheels[2].position.z + offset,
    halfTrack: Math.abs(rear.x),
    width: rig.body.userData.widths[0] / 2,
  };
  rig.body.traverse(lighting.coat);
  const shadow = vehicleShadow(spec, rig, lighting.uniforms);
  root.add(shadow, rig.body, rig.tyres, ...rig.wheels);
  const spin = rig.wheels.map(() => 0);
  function update(car, dt, distance, road) {
    const relative = road ? car.h - road.h : 0;
    shadow.material.uniforms.roadCurve.value.set(Math.sin(relative), Math.cos(relative), road?.curve ?? 0);
    rig.distance(distance);
    rig.wheels.forEach((wheel, i) => {
      const { x, z } = wheel.position;
      wheel.rotation.y = z > 0 ? -frontAngle(x, car.wheel ?? 0, spec.axle) : 0;
      // each tread turns at its own speed, so a locked wheel stands still.
      const tread = car["spin" + (z > 0 ? "F" : "R") + (x > 0 ? "L" : "R")] ?? car.speed;
      spin[i] = (spin[i] + (tread * dt) / rig.radius) % (2 * Math.PI);
      wheel.userData.hub.rotation.x = spin[i];
    });
    // the simulation springs the body itself. older recordings hold only the
    // acceleration, which needs smoothing here.
    const sprung = car.pitch !== undefined;
    rig.body.rotation.x = T.MathUtils.damp(
      rig.body.rotation.x,
      T.MathUtils.clamp(-(car.pitch ?? car.ax ?? 0) * (roll * 0.76), -0.035, 0.052),
      sprung ? 45 : 12,
      dt,
    );
    rig.body.rotation.z = T.MathUtils.damp(
      rig.body.rotation.z,
      T.MathUtils.clamp(-(car.roll ?? car.ay ?? 0) * roll, -0.066, 0.066),
      sprung ? 45 : 10,
      dt,
    );
    brakes(car.brake);
  }
  // the driver's view replaces the low-detail seat, windows and driver.
  const interior = ["Cockpit", "Glass", "Driver"].map((key) => rig.body.getObjectByName(key)).filter(Boolean);
  return { root, update, rig, offset, contact, interior };
}

// +x is the left upright. a positive steering input turns right.
function frontAngle(x, angle, axle) {
  return axle ? Math.atan2(Math.sin(angle), Math.cos(angle) + (x / axle) * Math.sin(angle)) : angle;
}
