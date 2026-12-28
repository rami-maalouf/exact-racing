import * as T from "./three.js";
import { brush } from "./brush.js";
import { prepareFilm } from "./film.js";
import { standing } from "./car-light.js";
import { vehicleShadow } from "./shadows.js";
import { carLoader, dress, motor, restful } from "./vector.js";
import { brakeLights } from "./lamps.js";
import { vehicle } from "./models.js";
import { exhaust } from "./exhaust.js";
import { ride } from "./ride.js";
import { colours, formulaKit, prepareMarks } from "./team.js";
import { teams, constructorAt, teamOf } from "./lineup.js";

function badge() {
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 144;
  const ctx = brush(canvas);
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
  function prepare(id, turn) {
    const { asset } = vehicle(id);
    if (!pending.has(asset)) {
      const task = (async () => {
        const [{ scene }] = await Promise.all([
          loader.loadAsync(new URL(asset + ".glb", import.meta.url).href),
          id === "formula" && prepareMarks(),
        ]);
        if (film.has(id)) prepareFilm(scene, id);
        else await dress(scene, lamps[id]?.lens, turn);
        sources.set(asset, scene);
      })();
      pending.set(asset, task);
      task.catch(() => pending.delete(asset));
    }
    return pending.get(asset);
  }
  const build = (id, index) => createCar(id, index, sources.get(vehicle(id).asset), plate, lighting);
  return { prepare, build };
}

const finishes = { gt3: 0x343b48, touring: 0xabb6bb, m3: 0x116255, g63: 0xe4e8eb, vector: 0xd8240e, formula: 0xd8240e };
// licensed fan models whose liveries are baked into the paint textures:
// no EXACT plate, and white paint so the finish stays true to the film.
export const film = new Set([
  "mcqueen", "jackson-storm", "cruz-ramirez", "snot-rod", "dj",
  "shu-todoroki", "bobby-swift", "tow-mater", "doc-hudson", "sally",
  "sarge", "fillmore", "guido", "larry-rv", "leak-less-52", "rpm-64",
]);
// the lamps on the left of each car, in metres: the middle and the size of the glass in front, the middle and the
// radius of the lenses in it, and the corners of the lines of light at the back, seen from behind.
const lamps = {
  gt3: {
    lens: [[0.66, 0.67, 2], [0.175, 0.175, 0.2]],
    balls: [[0.669, 0.61, 2.03, 0.043], [0.65, 0.708, 1.945, 0.043]],
    lines: [[0, 0.7135, 0.33, 0.7125, 0.52, 0.7018, 0.67, 0.6935, 0.775, 0.6915], [0.54, 0.681, 0.715, 0.662]],
  },
  m3: {
    lens: [[0.646, 0.684, 2.17], [0.34, 0.11, 0.27]],
    balls: [[0.522, 0.657, 2.325, 0.024], [0.693, 0.672, 2.255, 0.024]],
    lines: [[0.25, 0.8, 0.6, 0.796, 0.74, 0.815, 0.84, 0.85, 0.912, 0.862], [0.8, 0.885, 0.91, 0.9]],
  },
  g63: {
    lens: [[0.645, 0.905, 2.23], [0.14, 0.14, 0.12]],
    balls: [[0.641, 0.906, 2.215, 0.05]],
    lines: [[0.6, 0.702, 0.808, 0.702, 0.823, 0.718, 0.823, 0.76, 0.808, 0.776, 0.6, 0.776]],
  },
  vector: {
    lens: [[0.625, 0.62, 2.03], [0.26, 0.16, 0.27]],
    lines: [[0, 0.711, 0.287, 0.699, 0.43, 0.685, 0.57, 0.6755, 0.866, 0.677], [0.4, 0.655, 0.56, 0.632, 0.72, 0.644]],
  },
};
lamps.touring = lamps.gt3;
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
  "tow-mater": [0, 0],
  sarge: [0, 0],
  fillmore: [0, 0],
  guido: [0, 0],
  "larry-rv": [0, 0],
};
function createCar(id, index, source, plate, lighting) {
  const formula = id === "formula", licensed = film.has(id);
  const root = restful(new T.Group());
  const lettering = formula || id === "vector" ? colours(index, formula ? constructorAt(teamOf(index)) : undefined) : null;
  const rig = motor(
    source,
    formula || licensed ? null : plate.clone(),
    formula ? { ...lettering, body: lettering.body.clone() } : lettering,
    id !== "touring",
  );
  // the driver's own team has the colour of the car in the garage.
  // white preserves the baked liveries. solid paint has its own finish.
  const finish = rig.body.userData.finish ?? 0xffffff;
  const kit = formula && formulaKit(rig, index);
  function wear(team, online) {
    if (formula) kit(constructorAt(teamOf(index), online));
    else rig.paint.color.setHex(licensed ? finish : teams[team - 1]?.paint ?? finishes[id]);
  }
  wear(0);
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
  const hull = new T.Vector3(licensed ? spec.halfWidth - 0.1 : contact.width - 0.1, 2 * rig.radius + 0.06, spec.halfLength ?? 2.15);
  if (formula) hull.set(0.3, 0.6, 2);
  contact.hull = hull;
  const { uniforms, stand } = standing(rig.body.userData.axles, hull);
  // the cover of the spare wheel is black, too.
  rig.body.traverse((mesh) => lighting.coat(mesh, uniforms, { ...lamps[id], plain: id === "g63" || licensed }));
  const rims = rig.wheels.map((wheel) => wheel.userData.hub.children.find((mesh) => mesh.material.name === "Rim"));
  const discs = rig.wheels.map((wheel, i) => {
    const heat = { value: 0 };
    if (licensed) {
      wheel.traverse((mesh) => lighting.coat(mesh, uniforms, { plain: true }));
      return heat;
    }
    const pads = wheel.children.find((mesh) => mesh.material?.name === "Calliper");
    wheel.traverse((mesh) => lighting.coat(mesh, uniforms, { heat, rim: rims[i], first: rims[0], pads, plain: formula }));
    return heat;
  });
  const shadow = vehicleShadow(spec, rig);
  root.add(shadow, rig.body, rig.far, ...rig.wheels);
  const spin = rig.wheels.map(() => 0);
  const springs = ride(spec, contact);
  const pipes = exhaust(id);
  const camber = cambers[id] ?? [0.022, 0.02];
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
    // nobody sees how the wheels of a distant car turn.
    if (!rig.far.visible) rig.wheels.forEach((wheel, i) => {
      const { x, z } = wheel.position, side = Math.sign(x);
      const tyre = tyres[3 - i];
      wheel.rotation.y = z > 0 ? -frontAngle(x, car.wheel ?? 0, spec.axle) : 0;
      // a wheel leans into the corner with the steering, and a little with the body.
      wheel.rotation.z = side * camber[z > 0 ? 0 : 1] - 0.13 * wheel.rotation.y - 0.25 * body.right;
      const radius = wheel.userData.radius ?? rig.radius;
      wheel.position.y = radius + tyre.hub;
      // each tread turns at its own speed, so a locked wheel stands still.
      const tread = car["spin" + tyre.name] ?? car.speed;
      spin[i] = (spin[i] + (tread * dt) / radius) % (2 * Math.PI);
      wheel.userData.hub.rotation.x = spin[i];
      wheel.userData.stand(spin[i], radius - tyre.squash, side * wheel.rotation.z, tread * glance);
      wheel.userData.whirl((tread * glance) / radius);
      discs[i].value = car["disc" + tyre.name] ?? 0;
    });
    rig.body.position.y = body.up;
    rig.body.rotation.set(-body.nose, 0, -body.right);
    rig.far.position.copy(rig.body.position);
    rig.far.rotation.copy(rig.body.rotation);
    brakes(car.brake);
  }
  // the driver's view replaces the low-detail seat, windows and driver.
  const interior = licensed ? [rig.body] : ["Cockpit", "Glass", "Driver"].map((key) => rig.body.getObjectByName(key)).filter(Boolean);
  return { root, update, stand, wear, rig, offset, contact, interior };
}

// +x is the left upright. a positive steering input turns right.
function frontAngle(x, angle, axle) {
  return axle ? Math.atan2(Math.sin(angle), Math.cos(angle) + (x / axle) * Math.sin(angle)) : angle;
}
