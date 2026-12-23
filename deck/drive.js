import * as T from "./three.js";
import { circuitLight } from "./car-light.js";
import { buildCircuit } from "./circuit.js";
import { bindShade, daylight, moveSky } from "./light.js";
import { follower } from "./follow.js";
import { roadContact, slope } from "./ground.js";
import { garage } from "./cars.js";
import { vehicleId } from "./models.js";
import { ghostVehicle } from "./ghost.js";
import { picture } from "./picture.js";
import { layGround } from "./surface.js";
import { life } from "./alive.js";
import { tyreTraces } from "./traces.js";
import { position } from "./track.js";
import { buildGrandPrix, prepareVenue, venueReady } from "./circuits/venue.js";

const clamp = T.MathUtils.clamp;
const delta = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function pose(root, p, h) {
  const [pitch, bank] = slope(p, h);
  root.position.set(p.x, p.y, p.z);
  root.rotation.set(-Math.atan(pitch), Math.PI - h, -Math.atan(bank), "YXZ");
}

// race progress can differ by a lap when two cars are side by side.
// the local driver is always first in the state, even from a later grid slot.
export function placeCars(fleet, state, dt, track) {
  const player = fleet[state.cars[0].slot ?? 0];
  for (const [i, car] of state.cars.entries()) {
    const model = fleet[car.slot ?? i];
    model.root.visible = (car.finish ?? 0) >= 0;
    if (!model.root.visible) continue;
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
      if (s < player.s + 4 || s > track.length * 2) continue;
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
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };
}

function disposeCircuit(scene, textures) {
  const resources = new Set();
  const materials = new Set();
  resources.add(scene.userData.projection.shade);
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

export function trackTextures(manager) {
  // file textures live with the renderer. the two grass samplers use
  // different repeat settings, so they cannot share a texture object.
  const textures = new Map();
  const loader = new T.TextureLoader(manager);
  function texture(name, repeat = 1) {
    const key = name + ":" + repeat;
    if (!textures.has(key)) {
      const tree = name.includes("tree") || name === "firs" || name.endsWith("-side"),
        road = name.endsWith("-road"),
        lawn = name === "lawn",
        sky = name.startsWith("sky-");
      const dir = road || lawn || name === "firs" || /-(view|side)$/.test(name) ? "./circuits/" : "./coast/";
      const src = sky
        ? name.replace("sky-", "./sky/") + ".webp"
        : dir + name + (tree || road || lawn ? ".webp" : ".jpg");
      const tex = loader.load(new URL(src, import.meta.url).href);
      if (!tree && !sky) tex.wrapS = tex.wrapT = T.RepeatWrapping;
      tex.colorSpace = road || name.endsWith("normal") ? T.NoColorSpace : T.SRGBColorSpace;
      if (road) tex.format = T.RedFormat;
      tex.anisotropy = road ? 8 : 4;
      tex.repeat.setScalar(repeat);
      textures.set(key, tex);
    }
    return textures.get(key);
  }
  return { texture, textures };
}

export function createView(canvas, settings) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    depth: false,
    // the same precision far away as close by, so that a sign never flickers through its board.
    reversedDepthBuffer: true,
    powerPreference: "high-performance",
  });
  const fleetGroup = new T.Group(),
    camera = new T.PerspectiveCamera(60, 1, 0.095, 3200);
  const film = picture(renderer);
  let scene, environment, selected;
  const lighting = circuitLight();
  const { build: buildCar, prepare: prepareCar } = garage(lighting);
  const { texture, textures } = trackTextures();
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
  const chase = follower(camera),
    calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  let lastShot,
    lastPhase,
    lastTime = 0,
    previewTime = 0;
  function fleet(id) {
    if (!teams.has(id)) {
      const cars = Array.from({ length: 4 }, (_, i) => buildCar(id, i));
      for (const car of cars) fleetGroup.add(car.root);
      teams.set(id, cars);
    }
    return teams.get(id);
  }
  // the car, and the land of a circuit that does not stand yet.
  const prepare = (id, key) =>
    Promise.all([prepareCar(id), key && key !== selected?.key && prepareVenue(key)]);
  let panelEdge = 0;
  function resize() {
    panelEdge = 0;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    // with less than half of the samples along each side the picture itself gets smaller.
    const ratio = Math.min(devicePixelRatio, Math.sqrt(2550000 / Math.max(1, width * height)));
    renderer.setPixelRatio(ratio * Math.min(1, scale / 0.625));
    renderer.setSize(width, height, false);
    film.resize(canvas.width, canvas.height);
    camera.aspect = width / Math.max(1, height);
  }
  function draw(state, options, dt, now, track, ghost) {
    let previousMaterials, cockpit;
    if (track !== selected) {
      // the last picture stays until the land of the new circuit is here.
      if (!venueReady(track.key)) return void prepareVenue(track.key).catch(() => {});
      fleetGroup.removeFromParent();
      if (scene) previousMaterials = disposeCircuit(scene, textures);
      scene = new T.Scene();
      selected = track;
      // keep the actual valley in view as far as the corners of each survey.
      camera.far = track.key === "spielberg" ? 32000 : track.key === "spa" ? 11500 : 16000;
      daylight(scene, track.key, texture);
      layGround(renderer, textures);
      const build = track.key === "aurelia" ? buildCircuit : buildGrandPrix;
      environment = build(scene, track, texture);
      bindShade(scene.userData.projection);
      lighting.bind(track, texture);
      scene.add(fleetGroup);
      chase.reset();
      previewTime = 0;
    }
    if (canvas.clientWidth !== width || canvas.clientHeight !== height) resize();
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
    const menu = state.phase === "menu";
    const id = vehicleId(menu ? options : state);
    const back = state.time < lastTime || state.cut;
    const shot = [track.key, id, menu || options.camera, options.behind].join();
    if (shot !== lastShot || back) film.forget();
    const cars = fleet(id);
    for (const model of ghosts.values()) model.root.visible = false;
    for (const [name, team] of teams) {
      team.forEach(({ root }, i) => (root.visible = name === id && (menu ? i === 0 : i < state.cars.length)));
    }
    if (menu) {
      if (!options.previewAngle) previewTime += dt;
      const m = cars[0],
        mobile = camera.aspect < 0.96;
      const pos = position(track, track.start - 41, -1.1);
      pose(m.root, pos, pos.h);
      m.root.rotateY(options.previewAngle ?? 0);
      m.stand(pos, track.start - 41, -1.1);
      m.update({ speed: 0, steer: 0, throttle: 0, brake: 0 }, dt, 0);
      const angle = pos.h + 0.84 + 0.085 * Math.sin(previewTime * 0.19);
      const distance = mobile ? 8.75 : 9.25;
      camera.position.set(
        pos.x + Math.sin(angle) * distance,
        pos.y + distance * slope(pos, angle)[0] + 1.02 + 0.17 * Math.sin(previewTime * 0.25),
        pos.z - Math.cos(angle) * distance,
      );
      // leave clearance for a full revolution, including the longer nose
      // of the formula car. the controls stack below it on portrait phones.
      if (!mobile && (!panelEdge || lastPhase !== "menu")) panelEdge = settings.getBoundingClientRect().right;
      const space = Math.max(1, width - panelEdge - 2 * clamp(0.025 * width, 14, 32));
      const span = mobile ? 0.37 : 0.568 * Math.max(1, (0.55 * width) / space);
      camera.fov = T.MathUtils.radToDeg(2 * Math.atan(span / camera.aspect));
      camera.lookAt(pos.x, pos.y + 0.62, pos.z);
      camera.setViewOffset(
        width,
        height,
        mobile ? 0 : -Math.max(width * 0.146, panelEdge / 2),
        mobile ? height * 0.084 : -height * 0.025,
        width,
        height,
      );
      chase.reset();
    } else {
      if (state.phase === "grid" || back) chase.reset();
      camera.clearViewOffset();
      const player = placeCars(cars, state, dt, track);
      cockpit = chase.follow(player, state, options, dt, now, track, { width, height });
      if (ghost) {
        if (!ghosts.has(id)) {
          const model = ghostVehicle(player.rig, state.formula);
          fleetGroup.add(model.root);
          ghosts.set(id, model);
        }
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
    alive(state, track, dt);
    const seconds = menu ? previewTime : state.time;
    moveSky(calm.matches ? 0 : seconds);
    environment?.(seconds, camera, state);
    const moving = cars.filter((car) => car.root.visible).map((car) => car.rig.body);
    for (const model of ghosts.values()) if (model.root.visible) moving.push(model.root);
    film.draw(
      () => {
        if (cockpit) cockpit.draw(renderer, scene, camera, now, scale);
        else renderer.render(scene, camera);
      },
      camera,
      cockpit?.view,
      moving,
      Math.max(0.5, 0.8 * scale),
      dt,
    );
    // wait for the new scene to acquire shared shaders before releasing the old materials.
    previousMaterials?.forEach((material) => material.dispose());
  }
  return {
    draw,
    prepare,
    get circuit() {
      return selected;
    },
  };
}
