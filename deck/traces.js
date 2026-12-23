import * as T from "./three.js";

const clamp = T.MathUtils.clamp;

// one bounded ring of contact patches for the whole field. adjacent quads
// share the exact tyre edges even when the body rotates through a spin.
function rubber(scene) {
  const capacity = 2048;
  const geometry = new T.BufferGeometry();
  const positions = new T.BufferAttribute(new Float32Array(capacity * 12), 3).setUsage(T.DynamicDrawUsage);
  const tint = new T.BufferAttribute(new Float32Array(capacity * 16), 4).setUsage(T.DynamicDrawUsage);
  const indices = [],
    uv = [];
  for (let i = 0; i < capacity; i++) {
    const k = i * 4;
    indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    uv.push(0, 0, 1, 0, 0, 1, 1, 1);
  }
  geometry.setIndex(indices);
  geometry.setAttribute("position", positions);
  geometry.setAttribute("color", tint);
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  const image = document.createElement("canvas");
  image.width = 128;
  image.height = 32;
  const c = image.getContext("2d");
  for (let x = 0; x < 128; x++) {
    const edge = Math.min(1, x / 14, (127 - x) / 14);
    c.fillStyle = "rgba(9,10,12," + edge * (0.87 + 0.11 * Math.sin(x * 3.7)) + ")";
    c.fillRect(x, 0, 1, 32);
  }
  const map = new T.CanvasTexture(image);
  map.colorSpace = T.SRGBColorSpace;
  const material = new T.MeshBasicMaterial({
    map,
    vertexColors: true,
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  material.forceSinglePass = true;
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -2;
  mesh.visible = false;
  scene.add(mesh);
  let cursor = 0,
    count = 0;
  return {
    clear() {
      cursor = count = 0;
      mesh.visible = false;
    },
    add(w, x, y, z, dx, dy, dz, alpha) {
      const k = cursor * 4;
      positions.setXYZ(k, w.x - w.dx, w.y - w.dy, w.z - w.dz);
      positions.setXYZ(k + 1, w.x + w.dx, w.y + w.dy, w.z + w.dz);
      positions.setXYZ(k + 2, x - dx, y - dy, z - dz);
      positions.setXYZ(k + 3, x + dx, y + dy, z + dz);
      for (let i = 0; i < 4; i++) tint.setXYZW(k + i, 1, 1, 1, i < 2 ? w.alpha : alpha);
      for (const attribute of [positions, tint]) {
        attribute.addUpdateRange(k * attribute.itemSize, 4 * attribute.itemSize);
        attribute.needsUpdate = true;
      }
      cursor = (cursor + 1) % capacity;
      count = Math.min(count + 1, capacity);
      geometry.setDrawRange(0, count * 6);
      mesh.visible = true;
    },
  };
}

// a single translucent batch holds drifting particles and short-lived sparks.
function spray(scene) {
  const pool = Array.from({ length: 96 }, () => ({ life: 0 }));
  const plane = new T.PlaneGeometry(1, 1);
  const opacity = new T.InstancedBufferAttribute(new Float32Array(pool.length), 1);
  plane.setAttribute("opacityScale", opacity);
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float opacityScale;
      varying vec2 xy;
      varying vec4 tint;
      void main() {
        xy=uv*2.-1.;
        tint=vec4(instanceColor,opacityScale);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 xy;
      varying vec4 tint;
      void main() {
        float r=dot(xy,xy);
        // a pale veil over a dark road counts for more in linear light.
        gl_FragColor=vec4(tint.rgb,pow(tint.a*(1.-smoothstep(.0,1.,r)),1.35));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.InstancedMesh(plane, material, pool.length);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 1;
  mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(3 * pool.length), 3);
  scene.add(mesh);
  const axis = new T.Object3D();
  const smoke = new T.Color(0xdce0e5),
    dust = new T.Color(0xd2b28d),
    fire = new T.Color(0xffbd62);
  let index = 0;
  return {
    clear() {
      for (const p of pool) p.life = 0;
      mesh.visible = false;
    },
    emit(x, ground, z, vx, vz, kind, amount) {
      const p = pool[index];
      index = (index + 1) % pool.length;
      p.spark = kind === "spark";
      p.duration = p.spark ? 0.14 + Math.random() * 0.2 : 0.47 + Math.random() * 0.34;
      p.life = p.duration;
      p.x = x;
      p.z = z;
      p.ground = ground;
      p.y = p.spark ? 0.27 : 0.23;
      p.vx = vx + (Math.random() - 0.5) * (p.spark ? 8 : 1.4);
      p.vz = vz + (Math.random() - 0.5) * (p.spark ? 8 : 1.4);
      p.vy = p.spark ? Math.random() * 2.5 : 0.45 + Math.random() * 0.81;
      p.colour = p.spark ? fire : kind === "dust" ? dust : smoke;
      p.alpha = amount;
    },
    draw(dt, camera) {
      let count = 0;
      for (const p of pool) {
        if (p.life <= 0) continue;
        p.life -= dt;
        if (p.life <= 0) continue;
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        p.y += p.vy * dt;
        if (p.spark) p.vy -= 9.81 * dt;
        if (p.y < 0) {
          p.life = 0;
          continue;
        }
        const t = 1 - p.life / p.duration;
        const size = p.spark ? 0.118 : 0.71 + 1.72 * t;
        axis.position.set(p.x, p.ground + p.y, p.z);
        axis.scale.set(size, p.spark ? 0.048 : size * 0.84, 1);
        axis.quaternion.copy(camera.quaternion);
        axis.updateMatrix();
        mesh.setMatrixAt(count, axis.matrix);
        mesh.setColorAt(count, p.colour);
        opacity.setX(count, p.alpha * (1 - t) * (p.spark ? 1 : Math.min(1, t * 11)));
        count++;
      }
      mesh.visible = count > 0;
      mesh.count = count;
      if (!count) return;
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = opacity.needsUpdate = true;
    },
  };
}

export function tyreTraces(scene) {
  const marks = rubber(scene),
    air = spray(scene);
  const cars = [];
  let lastTime = -1;
  return (state, dt, camera, track, contact) => {
    const reset = state.phase === "menu" || state.phase === "grid" || state.time < lastTime || state.cut;
    lastTime = state.time;
    if (reset) {
      if (cars.length) {
        marks.clear();
        air.clear();
        cars.length = 0;
      }
      return;
    }
    if (state.paused || state.phase !== "racing" || dt <= 0) return;
    // use the visible tread centres and widths, including the chassis offset.
    const { rear, front, halfTrack, width } = contact;
    for (let i = 0; i < state.cars.length; i++) {
      const c = state.cars[i];
      const history = (cars[i] ??= {
        hits: 0,
        slide: 0,
        wheels: [
          { side: -1, rate: 0, key: "slideRL" },
          { side: 1, rate: 0, key: "slideRR" },
          { side: -1, rate: 0, key: "slideFL", front: true },
          { side: 1, rate: 0, key: "slideFR", front: true },
        ],
      });
      const p = track.at(c.s);
      const sn = Math.sin(c.h),
        cs = Math.cos(c.h);
      const x = p.x + c.offset * Math.cos(p.h),
        z = p.z + c.offset * Math.sin(p.h);
      const relative = c.h - p.h;
      const speed = Math.abs(c.speed);
      // a drift marks the road with the rear pair. a locked or spinning tyre
      // leaves its own line, at either end of the car.
      const sideways = Math.abs(c.lateral - c.yaw * rear);
      const slip = c.rearSlip;
      const sliding = slip > 1.1 && sideways > 2.3 && speed > 5 && dt < 0.16;
      history.slide = sliding ? history.slide + dt : 0;
      const strength = history.slide > 0.08 ? clamp((slip - 1.05) * 0.97, 0.14, 1) : 0;
      const near = (x - camera.position.x) ** 2 + (z - camera.position.z) ** 2 < 105 ** 2;
      const vx = (sn * c.speed + cs * c.lateral) * 0.13,
        vz = (-cs * c.speed + sn * c.lateral) * 0.13;
      const barrier = (c.offset < 0 ? p.left : p.right).wall;
      if (near && c.hits > history.hits && c.impact > 8 && Math.abs(c.offset) > barrier - 2.9) {
        const wall = Math.sign(c.offset) * (barrier - 0.17);
        for (let j = 0; j < 9; j++)
          air.emit(
            p.x + wall * Math.cos(p.h) - rear * Math.sin(p.h),
            p.y + p.bank * wall - p.grade * rear,
            p.z + wall * Math.sin(p.h) + rear * Math.cos(p.h),
            vx - Math.sign(wall) * Math.cos(p.h) * 2,
            vz - Math.sign(wall) * Math.sin(p.h) * 2,
            "spark",
            1,
          );
      }
      history.hits = c.hits;
      for (const w of history.wheels) {
        const lateral = w.side * halfTrack;
        const behind = w.front ? -front : rear;
        const skid = dt < 0.16 && (speed > 4 || c.throttle > 0.3) ? Math.abs(c[w.key] ?? 0) : 0;
        const trail = Math.max(w.front ? 0 : strength, skid > 1.5 ? clamp((skid - 1.5) * 0.45, 0.14, 1) : 0);
        const a = x - sn * behind + cs * lateral,
          b = z + cs * behind + sn * lateral;
        const side = c.offset - behind * Math.sin(relative) + lateral * Math.cos(relative);
        const edge = Math.abs(side);
        const y =
          p.y + side * p.bank - p.grade * (behind * Math.cos(relative) + lateral * Math.sin(relative)) + 0.012;
        const dy = width * (p.bank * Math.cos(relative) - p.grade * Math.sin(relative));
        const alpha = edge < p.half - 0.02 ? trail * 0.61 : 0;
        const distance = w.x == null ? 0 : Math.hypot(a - w.x, b - w.z);
        if (
          (w.alpha || alpha) &&
          distance < Math.min(8, 1 + dt * (speed + sideways + 5)) &&
          distance > 0.035
        ) {
          marks.add(w, a, y, b, cs * width, dy, sn * width, alpha);
        }
        w.x = a;
        w.y = y;
        w.dy = dy;
        w.z = b;
        w.dx = cs * width;
        w.dz = sn * width;
        w.alpha = alpha;

        const verge = side < 0 ? p.left : p.right;
        const past = edge - p.half - verge.kerb;
        const dirt = !w.front && speed > 5 && (edge > verge.paved || (past > 0 && past < verge.strip));
        const rate = dirt ? Math.min(36, speed * 1.38) : alpha * 55;
        if (!near || !rate) {
          w.rate = 0;
          continue;
        }
        w.rate += Math.min(dt, 0.08) * rate;
        if (w.rate >= 1) {
          w.rate %= 1;
          air.emit(a, y, b, vx, vz, dirt ? "dust" : "smoke", dirt ? 0.36 : alpha * 0.19);
        }
      }
    }
    air.draw(Math.min(0.1, dt), camera);
  };
}
