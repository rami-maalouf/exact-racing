import * as T from "./three.js";
import { buildCircuit } from "./circuit.js";
import { driverSeat } from "./cockpit.js";
import { loadCars } from "./cars.js";
import { ghostVehicle } from "./ghost.js";
import { tyreTraces } from "./traces.js";
import { position } from "./track.js";
import { loadGrandstands } from "./circuits/grandstands.js";
import { buildGrandPrix } from "./circuits/venue.js";

const clamp = T.MathUtils.clamp;
const delta = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// resolve the plane under the tyres in the direction the driver is facing.
function slope(p, h) {
  const a = h - p.h;
  const grade = p.grade / Math.sqrt(1 - p.grade * p.grade);
  return [grade * Math.cos(a) + p.bank * Math.sin(a), p.bank * Math.cos(a) - grade * Math.sin(a)];
}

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
    pose(model.root, position(track, car.s, car.offset), car.h);
    model.root.translateZ(model.offset);
    model.update(car, state.paused ? 0 : dt, model.root.position.distanceTo(player.root.position));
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
  if (scene.environment) resources.add(scene.environment);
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
      const tree = name.includes("tree") || name === "firs";
      const dir = name === "firs" || name.endsWith("-view") ? "./circuits/" : "./coast/";
      const src = dir + name + (tree ? ".webp" : ".jpg");
      const tex = loader.load(new URL(src, import.meta.url).href);
      if (!tree) tex.wrapS = tex.wrapT = T.RepeatWrapping;
      tex.colorSpace = name.endsWith("normal") ? T.NoColorSpace : T.SRGBColorSpace;
      tex.anisotropy = 4;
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
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  const fleetGroup = new T.Group(),
    camera = new T.PerspectiveCamera(60, 1, 0.095, 3200);
  let scene, environment, selected, vehicle, reflections;
  const { texture, textures } = trackTextures();
  const line = racingLine(fleetGroup, camera),
    traces = tyreTraces(fleetGroup);
  let cockpit;
  const teams = new Map(),
    ghosts = new Map();
  let scale = 1,
    width = 0,
    height = 0,
    average = 16.7,
    lastAdjust = 0;
  let chase = null,
    lastPhase,
    previewTime = 0;
  function fleet(formula) {
    if (!teams.has(formula)) {
      const cars = Array.from({ length: 4 }, (_, i) => vehicle(formula, i));
      for (const car of cars) fleetGroup.add(car.root);
      teams.set(formula, cars);
    }
    return teams.get(formula);
  }
  const models = Promise.all([
    loadCars().then((factory) => {
      vehicle = factory;
    }),
    loadGrandstands(),
  ]);
  let panelEdge = 0;
  function resize() {
    panelEdge = 0;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const ratio = Math.min(devicePixelRatio, Math.sqrt(2550000 / Math.max(1, width * height))) * scale;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
  }
  function follow(player, state, options, dt, now, track) {
    const c = state.cars[0];
    const formula = state.formula;
    const speed = Math.hypot(c.speed, c.lateral);
    const shake = Math.min(1, c.impact / 14);
    const bump = Math.sin(c.s * 2.65) * c.kerb * Math.min(1, speed / 17);
    const bounce = shake * 0.108 * Math.sin(state.time * 85) + bump * 0.026;
    if (options.camera === "cockpit" && !options.behind) {
      chase = null;
      cockpit ??= driverSeat();
      cockpit.sit(camera, player, state, options, now, bounce, shake);
      return player;
    }
    const { x, y, z } = player.root.position;
    const onBoard = options.camera !== "chase",
      lookBack = options.behind;
    // the camera responds to inertia and slip, never to a planned route.
    const slip = Math.atan2(c.lateral, Math.max(8, c.speed));
    const facing = c.h + (onBoard ? 0 : clamp(slip, -0.9, 0.9) * 0.38);
    const lag = state.paused ? 0 : 1 - Math.exp(-13 * dt);
    chase = chase === null || onBoard ? facing : chase + delta(facing - chase) * lag;
    const h = chase + (lookBack ? Math.PI : (options.pan || 0) * 1.65);
    const head = onBoard ? (formula ? 0.88 : 1.1) : 3.22;
    camera.userData.head = head;
    const road = track.at(c.s);
    const [pitch, bank] = slope(road, h);
    // keep the car clear of the instruments and touch controls in portrait.
    const portrait = clamp((0.98 - camera.aspect) / 0.31, 0, 1);
    const clearControls = state.replay ? Math.min(height * 0.18, height < 560 ? 69 : 105) : 0;
    if (!onBoard && (portrait > 0 || clearControls)) {
      const lift = Math.max(clearControls, portrait * Math.max(0.07 * height, 68));
      camera.setViewOffset(width, height, 0, lift, width, height);
    }
    const dist = onBoard ? -(formula ? 0.6 : 1.05) : 7.7 + portrait * 1.1 + Math.min(1.2, speed * 0.018);
    let px = x - Math.sin(h) * dist,
      pz = z + Math.cos(h) * dist;
    // keep the chase boom on the driver's side of the catch fence in spins.
    if (!onBoard) {
      const side = Math.cos(road.h),
        sine = Math.sin(road.h);
      const extent = c.offset + (px - x) * side + (pz - z) * sine;
      const behind = track.at(c.s - dist * Math.cos(h - road.h));
      const correction = clamp(extent, -behind.left.wall + 0.65, behind.right.wall - 0.65) - extent;
      px += side * correction;
      pz += sine * correction;
    }
    camera.position.set(px, y - pitch * dist + head + bounce + clamp(c.ax * 0.003, -0.085, 0.05), pz);
    const ahead = onBoard ? 24 : 12;
    camera.fov = (onBoard ? 69 : 53) + Math.min(14, speed * 0.18) + Math.max(0, 1.1 - camera.aspect) * 24;
    camera.lookAt(
      x + Math.sin(h) * ahead,
      y +
        pitch * ahead +
        (onBoard ? 0.55 : 1.05) +
        clamp(c.ax * 0.012, -0.38, 0.2) -
        (lookBack ? 0 : options.tilt || 0) * 0.29 * ahead,
      z - Math.cos(h) * ahead,
    );
    camera.rotateZ(
      bank * (onBoard ? 0.82 : 0.33) +
        clamp(c.ay * (onBoard ? 0.0012 : 0.00042), -0.04, 0.04) +
        shake * 0.016 * Math.sin(state.time * 49),
    );
  }
  function draw(state, options, dt, now, track, ghost) {
    let previousMaterials, seated;
    if (track !== selected) {
      fleetGroup.removeFromParent();
      if (scene) previousMaterials = disposeCircuit(scene, textures);
      scene = new T.Scene();
      selected = track;
      // keep the actual valley in view as far as the corners of each survey.
      camera.far = track.key === "spielberg" ? 32000 : track.key === "spa" ? 11500 : 3200;
      const build = track.key === "aurelia" ? buildCircuit : buildGrandPrix;
      environment = build(scene, track, texture);
      reflections = track.key === "aurelia" ? null : texture(track.key + "-view");
      scene.add(fleetGroup);
      chase = null;
      previewTime = 0;
    }
    if (canvas.clientWidth !== width || canvas.clientHeight !== height) resize();
    if (state.phase === "racing" && !state.paused && dt > 0 && dt < 0.2) {
      average = average * 0.96 + dt * 40;
      if (now - lastAdjust > 2800) {
        const next = clamp(scale + (average > 22 ? -0.12 : average < 16.95 ? 0.05 : 0), 0.62, 1);
        lastAdjust = now;
        if (next !== scale) {
          scale = next;
          resize();
        }
      }
    }
    const menu = state.phase === "menu";
    const formula = menu ? options.formula : state.formula;
    const cars = fleet(formula);
    if (cars[0].rig.paint.envMap !== reflections) {
      for (const car of cars) car.rig.reflect(reflections);
    }
    for (const model of ghosts.values()) model.root.visible = false;
    for (const [open, team] of teams) {
      team.forEach(
        ({ root }, i) => (root.visible = open === formula && (menu ? i === 0 : i < state.cars.length)),
      );
    }
    if (menu) {
      if (!options.previewAngle) previewTime += dt;
      const m = cars[0],
        mobile = camera.aspect < 0.96;
      const pos = position(track, track.start - 41, -1.1);
      pose(m.root, pos, pos.h);
      m.root.rotateY(options.previewAngle ?? 0);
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
      chase = null;
    } else {
      if (lastPhase === "menu" || state.phase === "grid" || state.cut) chase = null;
      camera.clearViewOffset();
      const player = placeCars(cars, state, dt, track);
      seated = follow(player, state, options, dt, now, track);
      if (ghost) {
        if (!ghosts.has(formula)) {
          const model = ghostVehicle(player.rig, formula);
          fleetGroup.add(model.root);
          ghosts.set(formula, model);
        }
        const model = ghosts.get(formula);
        pose(model.root, position(track, ghost.s, ghost.offset), ghost.h);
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
    lastPhase = state.phase;
    line(state, options.behind ? "off" : options.line, track);
    traces(state, dt, camera, track, cars[0].contact);
    environment?.(menu ? previewTime : state.time, camera, state);
    if (seated) cockpit.draw(renderer, scene, camera, seated, now, scale);
    else renderer.render(scene, camera);
    // wait for the new scene to acquire shared shaders before releasing the old materials.
    previousMaterials?.forEach((material) => material.dispose());
  }
  return { draw, models };
}
