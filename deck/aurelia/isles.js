import * as T from "../three.js";
import { light } from "../light.js";

// islands in the haze: a long one under the evening sun, two rocks with a watch tower before it, and one in the south-east.
// they stand still behind everything that moves, so the open sea gets a depth. the light is worked out at the corners.
const SEA = -2.8;
const isles = [
  { x: -2010, z: 690, long: 690, wide: 230, high: 118, turn: 0.5, seed: 3, cells: [40, 10], peaks: [[-0.34, 0.1, 0.72, 0.3], [0.08, -0.1, 1, 0.26], [0.5, 0.05, 0.5, 0.28]] },
  { x: -690, z: 1480, long: 190, wide: 110, high: 44, turn: -0.3, seed: 7, cells: [22, 10], peaks: [[-0.1, 0, 1, 0.4], [0.42, 0.1, 0.55, 0.3]] },
  { x: -560, z: 1500, long: 56, wide: 40, high: 17, turn: 0.4, seed: 9, cells: [10, 6], peaks: [[0, 0, 1, 0.5]] },
  { x: 1740, z: 2010, long: 840, wide: 300, high: 150, turn: -0.62, seed: 5, cells: [40, 10], peaks: [[-0.42, 0, 0.55, 0.3], [-0.02, 0.05, 1, 0.27], [0.4, -0.1, 0.7, 0.25]] },
];

const hash = (x, y, seed) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
// smooth noise between -1 and 1.
function noise(x, y, seed) {
  const [i, j] = [Math.floor(x), Math.floor(y)],
    [u, v] = [x - i, y - j].map((t) => t * t * (3 - 2 * t));
  const a = hash(i, j, seed) * (1 - u) + hash(i + 1, j, seed) * u,
    b = hash(i, j + 1, seed) * (1 - u) + hash(i + 1, j + 1, seed) * u;
  return (a * (1 - v) + b * v) * 2 - 1;
}

export function islands(scene) {
  const place = [],
    facing = [],
    tint = [],
    cells = [];
  for (const { x, z, long, wide, high, turn, seed, cells: [across, deep], peaks } of isles) {
    const [c, s] = [Math.cos(turn), Math.sin(turn)],
      start = place.length / 3;
    // how high the land is over the sea. u and v run from -1 to 1 over the length and the width.
    const land = (u, v) => {
      let y = 0;
      for (const [pu, pv, size, soft] of peaks) y = Math.max(y, size * Math.exp(-(((u - pu) / soft) ** 2) - ((v - pv) / 0.62) ** 2));
      const shore = 1 - Math.hypot(u, v) ** 2.4 + noise(u * 5, v * 3, seed) * 0.16;
      const rough = noise(u * 9, v * 5, seed + 1) * 0.12 + noise(u * 21, v * 11, seed + 2) * 0.06;
      // cliffs stand at the water, and the hill begins on them.
      return shore <= 0 ? -0.08 : (y + rough) * Math.min(1, shore * 1.6 + 0.1) + Math.min(0.13, shore * 1.2);
    };
    const step = [2 / across, 2 / deep];
    for (let j = 0; j <= deep; j++)
      for (let i = 0; i <= across; i++) {
        const u = -1 + i * step[0],
          v = -1 + j * step[1],
          y = land(u, v) * high;
        const [px, pz] = [(u * long) / 2, (v * wide) / 2];
        place.push(x + px * c - pz * s, SEA + y, z + px * s + pz * c);
        const [gx, gz] = [((land(u + 0.03, v) - land(u - 0.03, v)) * high) / (0.03 * long), ((land(u, v + 0.05) - land(u, v - 0.05)) * high) / (0.05 * wide)];
        const n = new T.Vector3(-(gx * c - gz * s), 1, -(gx * s + gz * c)).normalize();
        facing.push(n.x, n.y, n.z);
        // bare rock on the steep faces, scrub between them.
        const green = T.MathUtils.smoothstep(n.y + noise(u * 14, v * 8, seed + 3) * 0.16, 0.5, 0.78);
        tint.push(0.46 + (0.085 - 0.46) * green, 0.36 + (0.1 - 0.36) * green, 0.25 + (0.045 - 0.25) * green);
        if (i && j) {
          const k = start + j * (across + 1) + i,
            l = k - across - 1;
          cells.push(k, l, k - 1, l, l - 1, k - 1);
        }
      }
  }
  const shape = new T.BufferGeometry();
  shape.setAttribute("position", new T.Float32BufferAttribute(place, 3));
  shape.setAttribute("normal", new T.Float32BufferAttribute(facing, 3));
  shape.setAttribute("tint", new T.Float32BufferAttribute(tint, 3));
  shape.setIndex(cells);
  const mesh = new T.Mesh(
    shape,
    new T.ShaderMaterial({
      uniforms: { ...light },
      side: T.DoubleSide,
      vertexShader: `
      #include <light>
      attribute vec3 tint;
      varying vec3 colour;
      void main() {
        colour = air(tint * (ambient(normal) + sunlight * max(0., dot(normal, sun))), position);
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
      }`,
      fragmentShader: `
      varying vec3 colour;
      void main() {
        gl_FragColor = vec4(colour, 1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  mesh.name = "islands";
  mesh.frustumCulled = false;
  scene.add(mesh);
}
