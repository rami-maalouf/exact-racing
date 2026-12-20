import * as T from "./three.js";
import { buildCircuit } from "./circuit.js";
import { vehicle, loadGT } from "./cars.js";
import { track } from "./track.js";

const clamp = T.MathUtils.clamp;
const delta = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function position(s, offset) {
  const p = track.at(s);
  p.x += Math.cos(p.h) * offset;
  p.z += Math.sin(p.h) * offset;
  return p;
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
  const mesh = new T.InstancedMesh(tile, mat, 36);
  mesh.frustumCulled = false;
  const axis = new T.Object3D(),
    color = new T.Color();
  scene.add(mesh);
  return function update(state, mode) {
    mesh.visible = state.phase !== "menu" && mode !== "off" && state.phase !== "finished";
    if (!mesh.visible) return;
    const { guide, cars } = state,
      player = cars[0];
    const v = player.speed;
    mesh.count = 0;
    const decel = state.formula ? 20.2 + 0.00418 * v * v : 14.4 + 0.00086 * v * v;
    for (let i = 0; i < guide.length - 1; i++) {
      const [s, side, limit] = guide[i];
      if (s < player.s + 4 || s > track.length * 2) continue;
      const [nextS, nextOffset, nextLimit] = guide[i + 1];
      const p = position(s, side),
        next = position(nextS, nextOffset);
      const braking = Math.max(0, (limit ** 2 - nextLimit ** 2) / (2 * decel * (nextS - s)));
      const projected = v + Math.min(0.45, (s - player.s) / Math.max(v, 1)) * player.throttle * 4;
      const effort = clamp((projected - limit + 2) / 6, 0, 1) * clamp(braking + (projected - limit) / 9, 0, 1);
      if (mode === "corners" && Math.abs(p.bend) < 0.003 && effort < 0.02) continue;
      if (cars.some((other, j) => j && Math.abs(other.s - s) < 3 && Math.abs(other.offset - side) < 2))
        continue;
      axis.position.set(p.x, 0.052, p.z);
      axis.rotation.set(effort * 0.94, -Math.atan2(next.x - p.x, p.z - next.z), 0, "YXZ");
      // shorten the marker when perspective would close the gap to its neighbour.
      const pitch = axis.rotation.x,
        projectedSpan =
          0.88 *
          (Math.cos(pitch) +
            ((axis.position.distanceTo(camera.position) + 4) * Math.sin(pitch)) / camera.position.y);
      axis.scale.z = Math.min(1, 2.8 / projectedSpan);
      axis.updateMatrix();
      const demand = Math.max(effort, limit < v + 1 && braking > 0.02 ? 0.31 : 0);
      color.setHSL(demand < 0.32 ? 0.36 - (0.23 * demand) / 0.32 : (0.13 * (1 - demand)) / 0.68, 0.98, 0.53);
      mesh.setMatrixAt(mesh.count, axis.matrix);
      mesh.setColorAt(mesh.count++, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };
}

export function createView(canvas) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(60, 1, 0.095, 3200);
  const environment = buildCircuit(scene, track),
    line = racingLine(scene, camera);
  const teams = new Map();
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
      for (const car of cars) scene.add(car.root);
      teams.set(formula, cars);
    }
    return teams.get(formula);
  }
  const models = loadGT().then(() => fleet(false));
  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const ratio = Math.min(devicePixelRatio, Math.sqrt(2550000 / Math.max(1, width * height))) * scale;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
  }
  function draw(state, options, dt, now) {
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
    for (const [open, team] of teams) {
      team.forEach(
        ({ root }, i) => (root.visible = open === formula && (menu ? i === 0 : i < state.cars.length)),
      );
    }
    if (menu) {
      previewTime += dt;
      const m = cars[0],
        mobile = camera.aspect < 0.96;
      const pos = position(-41, -1.1);
      m.root.position.set(pos.x, 0, pos.z);
      m.root.rotation.y = Math.PI - pos.h;
      m.update({ speed: 0, steer: 0, throttle: 0, brake: 0 }, dt, 0);
      const angle = 0.84 + 0.085 * Math.sin(previewTime * 0.19);
      const distance = mobile ? 8.75 : 9.25;
      camera.position.set(
        pos.x + Math.sin(angle) * distance,
        1.02 + 0.17 * Math.sin(previewTime * 0.25),
        pos.z - Math.cos(angle) * distance,
      );
      camera.fov = mobile
        ? T.MathUtils.radToDeg(2 * Math.atan(0.36 / camera.aspect))
        : T.MathUtils.radToDeg(2 * Math.atan(0.568 / camera.aspect));
      camera.lookAt(pos.x, 0.62, pos.z);
      camera.setViewOffset(
        width,
        height,
        mobile ? width * 0.035 : -width * 0.146,
        mobile ? height * 0.084 : -height * 0.025,
        width,
        height,
      );
      chase = null;
    } else {
      const c = state.cars[0];
      if (lastPhase === "menu" || state.phase === "grid") chase = null;
      camera.clearViewOffset();
      for (const [i, car] of state.cars.entries()) {
        const p = position(car.s, car.offset);
        const obj = cars[i];
        obj.root.position.set(p.x, 0, p.z);
        obj.root.rotation.y = Math.PI - car.h;
        obj.update(car, state.paused ? 0 : dt, Math.abs(car.s - c.s));
      }
      const { x, z } = cars[0].root.position;
      const onBoard = options.camera === "nose",
        lookBack = options.behind;
      const lag = state.paused ? 0 : 1 - Math.exp(-12 * dt);
      chase = chase === null || onBoard ? c.h : chase + delta(c.h - chase) * lag;
      const h = chase + (lookBack ? Math.PI : 0);
      const aim = h + (lookBack ? 0 : delta(track.at(c.s + 14).h - h) * 0.29);
      const dist = onBoard ? -1.38 : 7.9 + Math.min(1.25, c.speed * 0.02);
      camera.position.set(
        x - Math.sin(h) * dist,
        onBoard ? (formula ? 0.86 : 1.18) : 3.15,
        z + Math.cos(h) * dist,
      );
      const ahead = onBoard ? 21 : 12;
      camera.fov = (onBoard ? 65 : 53) + Math.min(14, c.speed * 0.18) + Math.max(0, 1.1 - camera.aspect) * 24;
      camera.lookAt(x + Math.sin(aim) * ahead, onBoard ? 0.68 : 1.04, z - Math.cos(aim) * ahead);
    }
    camera.updateProjectionMatrix();
    lastPhase = state.phase;
    line(state, options.line);
    environment?.(menu ? previewTime : state.time, camera, state);
    renderer.render(scene, camera);
  }
  return { draw, models };
}
