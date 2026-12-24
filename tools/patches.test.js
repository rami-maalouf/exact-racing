import { expect, test } from "bun:test";
import { Patches } from "../deck/patches.js";
import * as T from "../deck/three.js";

// squares of one metre that face the eye, each at its own place.
function squares(places, options) {
  const corners = [],
    index = [];
  for (const [i, [x, z]] of places.entries()) {
    corners.push(x - 0.5, -0.5, z, x + 0.5, -0.5, z, x + 0.5, 0.5, z, x - 0.5, 0.5, z);
    index.push(...[0, 1, 2, 0, 2, 3].map((k) => 4 * i + k));
  }
  const geometry = new T.BufferGeometry().setIndex(index);
  geometry.setAttribute("position", new T.Float32BufferAttribute(corners, 3));
  const patches = places.map((_, n) => ({ n, start: 6 * n, count: 6 }));
  return new Patches(geometry, new T.MeshBasicMaterial(options), patches);
}

// the squares that one picture draws, in their order, and the calls that it takes.
function draw(mesh, many = true) {
  const camera = new T.PerspectiveCamera(60, 1, 0.1, 500),
    drawn = [];
  let calls = 1;
  camera.updateMatrixWorld();
  mesh.onBeforeRender(null, null, camera);
  const { start, count } = mesh.geometry.drawRange;
  if (count) drawn.push(start / 6);
  const one = (starts, i) => drawn.push(starts[i] / 12);
  const batch = { multiDrawElementsWEBGL: (mode, counts, from, type, starts, first, n) => { calls++; for (let i = 0; i < n; i++) one(starts, first + i); } };
  mesh.onAfterRender({
    extensions: { has: () => many, get: () => batch },
    getContext: () => ({ drawElements: (mode, n, type, at) => { calls++; one([at], 0); } }),
  });
  return { drawn, calls };
}

const places = [[0, -40], [0, -10], [0, 30], [2, -90], [300, -20], [1, -25]];

test("one call draws what the camera sees, the near things first", () => {
  expect(draw(squares(places))).toEqual({ drawn: [1, 5, 0, 3], calls: 2 });
  // glass lets the things behind it through, so they come first.
  expect(draw(squares(places, { transparent: true })).drawn).toEqual([3, 0, 5, 1]);
});

test("a browser that cannot draw many parts at once draws the same ones in turn", () => {
  expect(draw(squares(places), false)).toEqual({ drawn: [1, 5, 0, 3], calls: 4 });
});

test("the owner hides patches, and a mesh without any of them is not drawn at all", () => {
  const mesh = squares(places);
  mesh.show(({ n }) => n !== 5 && n !== 1);
  expect(draw(mesh)).toEqual({ drawn: [0, 3], calls: 2 });
  mesh.show(({ n }) => n === 2);
  expect(mesh.visible).toBeTrue();
  expect(draw(mesh)).toEqual({ drawn: [], calls: 1 });
  mesh.show(() => false);
  expect(mesh.visible).toBeFalse();
});

test("the ball around a patch holds its corners, and the one around the mesh holds every patch", () => {
  const mesh = squares(places);
  for (const { n, sphere } of mesh.patches) {
    expect(sphere.center.toArray()).toEqual([places[n][0], 0, places[n][1]]);
    expect(sphere.radius).toBeCloseTo(Math.SQRT1_2);
    expect(mesh.geometry.boundingSphere.center.distanceTo(sphere.center) + sphere.radius).toBeLessThan(mesh.geometry.boundingSphere.radius + 1e-6);
  }
});

test("before the first picture of a circuit all patches go to the chip, also those behind the eye", () => {
  const mesh = squares(places);
  mesh.frustumCulled = false;
  expect(draw(mesh).drawn.length).toBe(places.length);
});
