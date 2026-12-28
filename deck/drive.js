import * as T from "./three.js";
import { forgetPicture } from "./brush.js";
import { circuitLight } from "./car-light.js";
import { buildCircuit } from "./circuit.js";
import { bindShade, daylight, fillLight, moveSky } from "./light.js";
import { follower } from "./follow.js";
import { roadContact, slope } from "./ground.js";
import { garage } from "./cars.js";
import { vehicleId } from "./models.js";
import { ghostVehicle } from "./ghost.js";
import { picture } from "./picture.js";
import { layGround } from "./surface.js";
import { portraits } from "./crowd.js";
import { life } from "./alive.js";
import { tyreTraces } from "./traces.js";
import { circuit, position, surveyed } from "./track.js";
import { bring } from "./files.js";
import { constructorAt, most, teamOf } from "./lineup.js";
import { framing, reach, room } from "./framing.js";
import { warmup } from "./warmup.js";

const clamp = T.MathUtils.clamp;
const delta = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function pose(root, p, h) {
  const [pitch, bank] = slope(p, h);
  root.position.set(p.x, p.y, p.z);
  root.rotation.set(-Math.atan(pitch), Math.PI - h, -Math.atan(bank), "YXZ");
}

// race progress can differ by a lap when two cars are side by side.
// the local driver is always first in the state, even from a later grid slot.
export function placeCars(fleet, state, dt, track, options) {
  const player = fleet[state.cars[0].slot ?? 0];
  for (const [i, car] of state.cars.entries()) {
    const model = fleet[car.slot ?? i];
    model.root.visible = (car.finish ?? 0) >= 0;
    if (!model.root.visible) continue;
    // on a shared grid everybody drives alone.
    model.wear(state.online ? car.slot : teamOf(i), state.online);
    const road = roadContact(track, car.s, car.offset);
    pose(model.root, road, car.h);
    model.root.translateZ(model.offset);
    model.update(
      car,
      state.paused ? 0 : dt,
      model.root.position.distanceTo(player.root.position),
      road,
      track,
    );
  }
  // the rear camera needs the same clear view as the mirrors. keep
  // updating the driver's pose and suspension even while the car is hidden.
  if (options?.behind && options.camera !== "chase") player.root.visible = false;
  return player;
}

// each panel pivots independently about the edge facing the driver.
function racingLine(scene, camera) {
  const tile = new T.BufferGeometry();
  tile.setAttribute(
    "position",
    new T.Float32BufferAttribute([-0.79, 0, 0, 0.79, 0, 0, 0.79, 0, -0.74, 0, 0, -0.88, -0.79, 0, -0.74], 3),
  );
  tile.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4]);
  const mat = new T.MeshBasicMaterial({
    transparent: true,
    opacity: 0.77,
    depthWrite: false,
    side: T.DoubleSide,
  });
  mat.forceSinglePass = true;
  const mesh = new T.InstancedMesh(tile, mat, 48);
  mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(3 * 48), 3);
  // draw after the glass so the guide cannot appear on the windscreen.
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  const axis = new T.Object3D(),
    color = new T.Color();
  scene.add(mesh);
  return function update(state, mode, track) {
    mesh.visible = state.phase !== "menu" && mode !== "off" && state.phase !== "finished";
    if (!mesh.visible) return;
    const { guide, cars } = state,
      player = cars[0];
    if (player.gear === 0 || Math.abs(delta(player.h - track.at(player.s).h)) > 1.35) {
      mesh.visible = false;
      return;
    }
    mesh.count = 0;
    for (let i = 0; i < guide.length - 1; i++) {
      const [s, side, , effort] = guide[i];
      if (s < player.s + 4 || s > track.length * (state.laps ?? 2)) continue;
      const [nextS, nextOffset] = guide[i + 1];
      const p = position(track, s, side),
        next = position(track, nextS, nextOffset);
      if (mode === "corners" && Math.abs(p.bend) < 0.003 && effort < 0.02) continue;
      if (
        cars.some(
          (other, j) =>
            j &&
            !(other.finish < 0) &&
            Math.abs(other.s - s - track.length * Math.round((other.s - s) / track.length)) < 3 &&
            Math.abs(other.offset - side) < 2,
        )
      )
        continue;
      const heading = Math.atan2(next.x - p.x, p.z - next.z);
      const [along, across] = slope(p, heading);
      axis.position.set(p.x, p.y + 0.057, p.z);
      axis.rotation.set(Math.atan(along) + effort * 0.94, -heading, Math.atan(across), "YXZ");
      // shorten the marker when perspective would close the gap to its neighbour.
      const pitch = effort * 0.94,
        projectedSpan =
          0.88 *
          (Math.cos(pitch) +
            ((axis.position.distanceTo(camera.position) + 4) * Math.sin(pitch)) / camera.userData.head);
      axis.scale.z = Math.min(1, 2.8 / projectedSpan);
      axis.updateMatrix();
      const demand = Math.min(1, effort * 1.24);
      color.setHSL(demand < 0.32 ? 0.36 - (0.23 * demand) / 0.32 : (0.13 * (1 - demand)) / 0.68, 0.98, 0.53);
      mesh.setMatrixAt(mesh.count, axis.matrix);
      mesh.setColorAt(mesh.count++, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
  };
}

function disposeCircuit(scene, textures) {
  const resources = new Set();
  const materials = new Set();
  // a circuit that was given up may not have its shade yet.
  if (scene.userData.projection) resources.add(scene.userData.projection.shade);
  scene.traverse((object) => {
    if (object.geometry) resources.add(object.geometry);
    if (object.isInstancedMesh) resources.add(object);
    if (!object.material) return;
    for (const mat of [object.material].flat()) {
      materials.add(mat);
      for (const value of Object.values(mat)) if (value?.isTexture) resources.add(value);
      for (const { value } of Object.values(mat.uniforms ?? {})) if (value?.isTexture) resources.add(value);
    }
  });
  for (const map of textures.values()) resources.delete(map);
  resources.forEach((resource) => resource.dispose());
  return materials;
}

function address(name) {
  if (name.startsWith("sky-")) return "./sky/" + name.slice(4) + ".webp";
  if (/^lawn$|-(road|side|shade|ground)$/.test(name)) return "./circuits/" + name + ".webp";
  return "./coast/" + name + ".jpg";
}

// a picture is unpacked beside the game, so that its first draw only has to copy it. a game without one of its
// pictures is better than none, so after some tries it goes on.
async function unpack(name) {
  for (const pause of [0, 1, 3, 9]) {
    await new Promise((next) => setTimeout(next, pause * 1000));
    try {
      const file = await bring(new URL(address(name), import.meta.url));
      if (file.ok)
        return await createImageBitmap(await file.blob(), {
          imageOrientation: "flipY",
          premultiplyAlpha: "none",
          colorSpaceConversion: "none",
        });
    } catch {}
  }
  return new ImageData(1, 1);
}

export function trackTextures() {
  // file textures stay as long as a circuit needs them. two uses with different repeat settings
  // need a texture object each, and share one picture.
  const textures = new Map(),
    pictures = new Map();
  function load(name) {
    const picture = pictures.get(name);
    // after a lost context the size of the old picture must not pass for the picture.
    picture.source.data = null;
    picture.loaded = unpack(name).then((image) => {
      picture.source.data = image;
      picture.source.needsUpdate = true;
      for (const tex of picture.uses.values()) tex.version++;
    });
  }
  function release(name) {
    for (const [key, tex] of pictures.get(name)?.uses ?? []) {
      tex.dispose();
      textures.delete(key);
    }
    pictures.delete(name);
  }
  function texture(name, repeat = 1) {
    const key = name + ":" + repeat;
    if (!textures.has(key)) {
      if (!pictures.has(name)) {
        pictures.set(name, { source: new T.Source(null), uses: new Map() });
        load(name);
      }
      const { source, uses } = pictures.get(name);
      const road = name.endsWith("-road"),
        shade = name.endsWith("-shade");
      const tex = new T.Texture();
      tex.source = source;
      tex.flipY = false;
      if (!/^sky-|-(side|shade)$/.test(name)) tex.wrapS = tex.wrapT = T.RepeatWrapping;
      tex.colorSpace = road || shade || name.endsWith("normal") ? T.NoColorSpace : T.SRGBColorSpace;
      if (road || shade) tex.format = T.RedFormat;
      tex.anisotropy = road ? 8 : 4;
      tex.repeat.setScalar(repeat);
      tex.onUpdate = forgetPicture;
      if (source.data) tex.version++;
      uses.set(key, tex);
      textures.set(key, tex);
    }
    return textures.get(key);
  }
  return {
    texture,
    textures,
    release,
    loaded: () => Promise.all([...pictures.values()].map((picture) => picture.loaded)),
    reload: () => [...pictures.keys()].forEach(load),
  };
}

// the car waits on the grid. at spa the stand takes the sun from it, so there it waits beyond.
// in monaco it waits beside the pool, with the harbour behind it, at interlagos in the sun below the pits, in austin on the
// climb, with the tower behind it, in montreal in the hairpin, before the stands, and in miami before the painted harbour, with
// the stadium behind it.
const waits = ({ key, start }) => start + ({ spa: 78, monaco: 2600, interlagos: 620, austin: 329, montreal: 2722, monza: 5746, miami: 1387 }[key] ?? -41);
// the camera looks at the car from this angle and swings a little to each side of it.
const look = { angle: 0.84, swing: 0.085, distance: 9.25 };
// where the car stands, and the angle that keeps the camera on this side of the barrier.
// in a narrow street the car goes to the left, with space to turn, and the camera more to the front.
function parking(track) {
  const s = waits(track),
    { left, right } = track.at(s);
  const wide = look.distance * Math.sin(look.angle + look.swing),
    clear = right.wall - 0.7;
  const offset = Math.min(-1.1, Math.max(clear - wide, 3.3 - left.wall));
  const angle = Math.asin(Math.min(wide, clear - offset) / look.distance) - look.swing;
  return { s, offset, angle };
}

export function createView(canvas, garagePage) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    depth: false,
    // the same precision far away as close by, so that a sign never flickers through its board.
    reversedDepthBuffer: true,
    powerPreference: "high-performance",
  });
  // three reads the depth of a reversed buffer the wrong way round. what is near goes first here, so that it hides the
  // rest, and what the light goes through goes last to first. a device without such a buffer gets the usual one.
  if (renderer.capabilities.reversedDepthBuffer) {
    const order = (a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder;
    // the warm-up gives the materials of one shader the same place.
    const place = ({ place, id }) => (place ? place.id : id);
    const shader = (a, b) =>
      place(a.material) - place(b.material) || a.material.id - b.material.id || a.materialVariant - b.materialVariant;
    renderer.setOpaqueSort((a, b) => order(a, b) || shader(a, b) || b.z - a.z || a.id - b.id);
    renderer.setTransparentSort((a, b) => order(a, b) || a.z - b.z || a.id - b.id);
  }
  const fleetGroup = new T.Group(),
    camera = new T.PerspectiveCamera(60, 1, 0.095, 3200);
  const film = picture(renderer);
  const lighting = circuitLight();
  const { build: buildCar, prepare: loadCar } = garage(lighting);
  const { texture, textures, release, reload } = trackTextures();
  const line = racingLine(fleetGroup, camera),
    traces = tyreTraces(fleetGroup),
    alive = life(fleetGroup);
  const teams = new Map(),
    ghosts = new Map();
  let scale = 1,
    width = 0,
    height = 0,
    average = 16.7,
    lastAdjust = 0;
  const chase = follower(camera, renderer),
    calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  let lastShot,
    lastPhase,
    lastTime = 0,
    previewTime = 0;

  // to ask for the size in each picture would cost a layout each time.
  let free,
    stale = true;
  const measure = () => (stale = true);
  window.addEventListener("resize", measure);
  new ResizeObserver(measure).observe(canvas);
  // keep the preview centred when the controls or the personal best change the available space.
  let stand;
  const choices = new ResizeObserver(() => {
    free = undefined;
    lost = true;
  });
  for (const part of garagePage.querySelectorAll("h1, .setup, .circuit-nav, .settings")) choices.observe(part);
  function resize() {
    free = stand = undefined;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    // with less than half of the samples along each side the picture itself gets smaller.
    const ratio = Math.min(devicePixelRatio, Math.sqrt(2550000 / Math.max(1, width * height)));
    renderer.setPixelRatio(ratio * Math.min(1, scale / 0.625));
    renderer.setSize(width, height, false);
    film.resize(canvas.width, canvas.height);
    camera.aspect = width / Math.max(1, height);
  }

  // everything is made in small steps before it is shown: shapes, pictures and shaders. draw only shows what is ready.
  // the film gets its real size with the first picture.
  film.resize(16, 16);
  const warm = warmup(renderer, film.target);
  const develop = () => {
    const task = Promise.all([film.prepare(warm.paint), portraits(warm.paint)]);
    task.catch(() => { if (developed === task) developed = undefined; });
    return task;
  };
  let developed = develop();
  const ensureDeveloped = () => (developed ??= develop());
  let stage;
  // the work on a circuit ends at its next step when a newer one has taken its place.
  const still = (own) => {
    if (stage !== own) throw own;
  };

  function raise(track) {
    const last = stage,
      scene = new T.Scene();
    const own = (stage = { track, scene, pictures: new Set(), fields: new Map(), shown: new Set(), seats: new Set(), tasks: [] });
    const picture = (name, repeat) => {
      own.pictures.add(name);
      return texture(name, repeat);
    };
    // materials keep their shaders until the new circuit has taken over the ones that it shares. its pictures too.
    own.spent = last ? [...last.spent, ...strike(last)] : [];
    own.past = last ? [...last.past, ...last.pictures] : [];
    scene.add(fleetGroup);
    // keep the actual valley in view as far as the corners of each survey.
    camera.far = { spielberg: 32000, spa: 11500 }[track.key] ?? 16000;
    daylight(scene, track.key, picture);
    const ground = layGround(warm.paint, textures);
    lighting.bind(track, picture);
    chase.reset();
    previewTime = 0;
    own.standing = (async () => {
      const turn = async () => {
        await warm.turn();
        still(own);
      };
      const [build] = await Promise.all([
        track.key === "aurelia" ? buildCircuit : import("./circuits/venue.js").then((venue) => venue.buildGrandPrix),
        surveyed(track.key),
        fillLight(track.key, turn),
      ]);
      own.update = await build(scene, track, picture, turn);
      // what moves on a circuit moves in its shaders. so its parts keep their matrices, and no frame makes them again.
      for (const part of scenery(own)) part.traverse(hold);
      hold(scene);
      bindShade(scene.userData.projection);
      scene.userData.projection.shade.onUpdate = forgetPicture;
      // first what stands in the picture of the garage, then the rest of the circuit.
      await warm.add(scenery(own), scene, garageView(own));
      await Promise.all([ground, ensureDeveloped()]);
      still(own);
      own.ready = true;
      await warm.add(scenery(own), scene);
      still(own);
      for (const material of own.spent.splice(0)) material.dispose();
      for (const name of own.past.splice(0)) if (!own.pictures.has(name)) release(name);
    })();
    // whoever waits for this circuit hears of an error. nobody waits for the one that was given up.
    own.standing.catch(() => {
      if (stage !== own) return;
      stage = undefined;
      for (const material of [...own.spent.splice(0), ...strike(own)]) material.dispose();
      for (const name of [...own.past.splice(0), ...own.pictures]) release(name);
    });
    return own;
  }
  const scenery = ({ scene }) => scene.children.filter((part) => part !== fleetGroup);
  function hold(part) {
    if (part.matrixAutoUpdate) part.updateMatrix();
    part.matrixAutoUpdate = false;
    // the graphics chip has its own copy of a large shape after the first draw. the page keeps only its size. a circuit
    // is built again when the chip loses it.
    const { geometry } = part;
    for (const list of Object.values({ ...geometry?.attributes, index: geometry?.index }).map((one) => one?.data ?? one))
      if (list?.usage === T.StaticDrawUsage && list.array.byteLength > 2e4)
        list.onUpload(() => {
          if (!geometry.boundingSphere) geometry.computeBoundingSphere();
          list.array = new list.array.constructor();
        });
  }
  // in the garage the camera goes slowly from side to side in front of the car.
  function lookAtCar(eye, track, distance, preview) {
    const centre = preview?.centre ?? 0.62;
    distance *= preview?.scale ?? 1;
    const place = parking(track);
    const pos = position(track, place.s, place.offset);
    const angle = pos.h + place.angle - (preview ? 0.24 : 0) + look.swing * Math.sin(previewTime * 0.19);
    eye.position.set(
      pos.x + Math.sin(angle) * distance,
      pos.y + distance * slope(pos, angle)[0] + centre + (preview ? 0.115 * distance : 0.4) + 0.17 * Math.sin(previewTime * 0.25),
      pos.z - Math.cos(angle) * distance,
    );
    eye.lookAt(pos.x, pos.y + centre, pos.z);
    return { ...place, pos };
  }
  // tells what the garage can show, in the widest window and from all places of its camera.
  function garageView({ track, scene, update }) {
    const eye = new T.PerspectiveCamera();
    lookAtCar(eye, track, look.distance);
    eye.projectionMatrix.makePerspective(-1.2 * reach.left, 1.2 * reach.right, 1.2 * reach.up, -1.2 * reach.down, 1, camera.far);
    scene.updateMatrixWorld();
    eye.updateMatrixWorld();
    update(0, eye, { phase: "menu", time: 0, cars: [] });
    const view = new T.Frustum().setFromProjectionMatrix(eye.projectionMatrix.multiply(eye.matrixWorldInverse));
    return (object) => !object.frustumCulled || view.intersectsObject(object);
  }
  // takes a circuit down and gives back its materials.
  function strike({ scene }) {
    warm.drop(scene);
    fleetGroup.removeFromParent();
    // a car that is drawn before the next shade is there would send this one to the chip again.
    bindShade({ shade: null, atlas: new T.Vector4() });
    return disposeCircuit(scene, textures);
  }

  // the cars of one model, hidden until they are drawn. the first one is for the garage, and nobody there waits for the
  // others.
  const crews = new Map();
  function crew(id) {
    if (!crews.has(id)) {
      const cars = [];
      const build = async () => {
        await warm.turn();
        const car = buildCar(id, cars.length);
        car.root.visible = false;
        fleetGroup.add(car.root);
        cars.push(car);
      };
      const first = loadCar(id, warm.turn).then(build).then(() => {
        teams.set(id, cars);
        return cars[0];
      });
      const all = first.then(async () => {
        while (cars.length < most) await build();
      });
      crews.set(id, { first, all });
      all.catch(() => crews.delete(id));
    }
    return crews.get(id);
  }
  // everything that drives with this model, without the cars of the others.
  function field(id) {
    const others = new Set([...teams].flatMap(([name, cars]) => (name === id ? [] : cars.map(({ root }) => root))));
    return fleetGroup.children.filter((child) => !others.has(child));
  }
  // first the car in the garage, then all that a race needs. the seat follows by itself.
  async function dress(own, id) {
    const { scene } = own,
      formula = id === "formula",
      { first, all } = crew(id),
      { root } = await first;
    still(own);
    await warm.add(root.children, scene, () => true);
    still(own);
    own.shown.add(id);
    await all;
    still(own);
    await warm.add(field(id), scene);
    await own.standing;
    if (own.seats.has(formula)) return;
    const seat = chase.seat(formula);
    seat.environment = scene.environment;
    own.tasks.push(warm.add([seat], seat).then(() => own.seats.add(formula)));
  }
  // resolves when this car can race on this circuit. a newer choice of a circuit takes over the ones before it.
  async function prepare(id, key = stage.track.key) {
    const own = stage?.track.key === key ? stage : raise(circuit(key));
    try {
      if (!own.fields.has(id)) {
        own.fields.set(id, dress(own, id));
        own.fields.get(id).catch(() => own.fields.delete(id));
      }
      await Promise.all([own.fields.get(id), own.standing]);
    } catch (error) {
      if (stage === own || !stage) throw error;
    }
    if (stage !== own) await prepare(id);
  }
  // resolves when nothing is left to do for the cars that were asked for.
  const settled = () => Promise.all(stage.tasks);

  // a picture that would look like the last one is not drawn. the film and the camera need a second to settle before.
  // a browser may lose the picture of a page that it hides.
  let sight,
    changed = 0,
    lost = false;
  document.addEventListener("visibilitychange", () => (lost = true));

  // draws a picture, or gives back false while this car or this circuit is on its way.
  function draw(state, options, dt, now, track, ghost) {
    let cockpit;
    const menu = state.phase === "menu";
    const id = vehicleId(menu ? options : state);
    if (stage?.track !== track || !stage.ready || !stage.shown.has(id)) {
      warm.beat(12);
      lost = true;
      return false;
    }
    const { scene } = stage;
    if (stale) {
      stale = false;
      if (canvas.clientWidth !== width || canvas.clientHeight !== height) {
        resize();
        lost = true;
      }
    }
    if (state.phase === "racing" && !state.paused && dt > 0 && dt < 0.2) {
      average = average * 0.96 + dt * 40;
      if (now - lastAdjust > 2800) {
        const next = clamp(scale + (average > 22 ? -0.12 : average < 16.95 ? 0.05 : 0), 0.5, 1);
        const resized = next !== scale && Math.min(next, scale) < 0.625;
        lastAdjust = now;
        scale = next;
        if (resized) resize();
      }
    }
    // a race that runs back is a film and not a cut: the eye goes with it.
    const back = (state.time < lastTime && !state.rewinding) || state.cut;
    // stay behind the car until the driver's seat is ready.
    const seated = options.camera !== "cockpit" || options.behind || stage.seats.has(state.formula);
    // a new livery must not accumulate frames of the previous paint on the same chassis.
    const badge = menu && id === "formula" ? constructorAt(0).row : null;
    const shot = [track.key, id, badge, menu || options.camera, options.behind, seated].join();
    const still = !dt || state.paused || state.phase === "finished";
    const seen = [shot, state.time, options.previewAngle, options.line, !!ghost && ghosts.get(id)?.ready].join();
    if (!still || back || lost || seen !== sight) changed = now;
    sight = seen;
    lost = false;
    if (now - changed > 1000) {
      warm.beat(4);
      return true;
    }
    if (shot !== lastShot || back) film.forget();
    const cars = teams.get(id);
    for (const model of ghosts.values()) model.root.visible = false;
    for (const [name, team] of teams) {
      team.forEach(({ root }, i) => (root.visible = name === id && (menu ? i === 0 : i < state.cars.length)));
    }
    let player;
    if (menu) {
      if (!options.previewAngle) previewTime += dt;
      const m = cars[0];
      m.wear(0);
      if (lastPhase !== "menu") free = stand = undefined;
      free ??= room(garagePage);
      const { distance, span, x, y } = framing(width, height, free);
      stand = stand === undefined || !dt ? y : y + (stand - y) * Math.exp(-dt * 9);
      const preview = m.rig.body.userData.preview;
      // widen the lens for tall cars in portrait. moving the camera back can put it behind the pit wall.
      const portrait = width < height * 0.96;
      const space = Math.max(1, free.bottom - free.top - 16);
      const clearance = id === "g63" ? 0.42 : preview ? 0.37 : 0.28;
      const fit = portrait ? clamp(clearance * width / space, 1, 2) : 1;
      const { pos, s, offset } = lookAtCar(camera, track, distance, preview);
      pose(m.root, pos, pos.h);
      m.root.rotateY(options.previewAngle ?? 0);
      m.stand(pos, s, offset);
      m.update({ speed: 0, steer: 0, throttle: 0, brake: 0 }, dt, 0);
      camera.fov = T.MathUtils.radToDeg(2 * Math.atan(span * fit / camera.aspect));
      const roof = portrait && id === "g63" ? 0.035 * width / fit : 0;
      camera.setViewOffset(width, height, -x, -stand - roof, width, height);
      chase.reset();
    } else {
      if (state.phase === "grid" || back || state.rewinding) chase.reset();
      camera.clearViewOffset();
      player = placeCars(cars, state, dt, track, options);
      cockpit = chase.follow(player, state, seated ? options : { ...options, camera: "chase" }, dt, now, track, { width, height });
      if (ghost && !ghosts.has(id)) {
        const model = ghostVehicle(player.rig, state.formula, renderer.capabilities.reversedDepthBuffer);
        model.root.visible = false;
        fleetGroup.add(model.root);
        ghosts.set(id, model);
        warm.add([model.root], scene).then(() => (model.ready = true));
      }
      if (ghost && ghosts.get(id).ready) {
        const model = ghosts.get(id);
        pose(model.root, roadContact(track, ghost.s, ghost.offset), ghost.h);
        model.root.translateZ(player.offset);
        const distance = model.root.position.distanceTo(camera.position);
        const separation = model.root.position.distanceTo(player.root.position);
        // fade through an overtake, including the nose and rear-view cameras.
        const opacity =
          T.MathUtils.smoothstep(separation, 0.45, 4.2) *
          T.MathUtils.smoothstep(distance, 2.6, 6) *
          (1 - T.MathUtils.smoothstep(distance, 145, 190));
        model.root.visible = opacity > 0 || state.phase === "grid";
        model.update(ghost, opacity);
      }
    }
    camera.updateProjectionMatrix();
    lastShot = shot;
    lastPhase = state.phase;
    lastTime = state.time;
    line(state, options.behind ? "off" : options.line, track);
    traces(state, dt, camera, track, cars[0].contact);
    // the garage opens before the simulation has put its cars on the road.
    if (state.cars.length) alive(state, track, dt);
    const seconds = menu ? previewTime : state.time;
    moveSky(calm.matches ? 0 : seconds);
    stage.update(seconds, camera, state);
    // the picture follows a few things that move, and the nearest ones matter most.
    const moving = [];
    if (player?.root.visible) moving.push(player.rig.body);
    for (const model of ghosts.values()) if (model.root.visible) moving.push(model.body);
    const away = ({ root }) => root.position.distanceToSquared(camera.position);
    const rivals = cars.filter((car) => car !== player && car.root.visible).sort((a, b) => away(a) - away(b));
    for (const { rig } of rivals) moving.push(rig.body);
    film.draw(
      () => {
        if (cockpit) cockpit.draw(renderer, scene, camera, now, scale);
        else renderer.render(scene, camera);
      },
      camera,
      cockpit?.view,
      moving,
      Math.max(0.625, scale),
      dt,
    );
    // other work never stands beside the first seconds of a race.
    warm.beat(state.phase === "racing" && state.time < 6 ? 0 : 4);
    return true;
  }
  canvas.addEventListener("webglcontextrestored", () => {
    reload();
    warm.forget();
    film.forget();
    developed = develop();
    if (!stage) return;
    const { track, fields } = stage;
    raise(track);
    for (const id of fields.keys()) prepare(id).catch(console.error);
  });
  return { draw, prepare, settled };
}
