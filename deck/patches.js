import * as T from "./three.js";

const lens = new T.Matrix4(),
  view = new T.Frustum(),
  eye = new T.Vector3();

// the ball around the corners that a part of the index names. a circuit has a million of them, so it reads the lists
// themselves.
function around({ index: { array: corners }, attributes: { position } }, { start, count }) {
  const { array, itemSize } = position,
    end = start + count;
  let west = Infinity,
    low = Infinity,
    north = Infinity,
    east = -Infinity,
    high = -Infinity,
    south = -Infinity;
  for (let i = start; i < end; i++) {
    const k = corners[i] * itemSize,
      x = array[k],
      y = array[k + 1],
      z = array[k + 2];
    if (x < west) west = x;
    if (x > east) east = x;
    if (y < low) low = y;
    if (y > high) high = y;
    if (z < north) north = z;
    if (z > south) south = z;
  }
  const middle = new T.Vector3((west + east) * 0.5, (low + high) * 0.5, (north + south) * 0.5);
  let far = 0;
  for (let i = start; i < end; i++) {
    const k = corners[i] * itemSize;
    far = Math.max(far, (middle.x - array[k]) ** 2 + (middle.y - array[k + 1]) ** 2 + (middle.z - array[k + 2]) ** 2);
  }
  return new T.Sphere(middle, Math.sqrt(far));
}

// what three.js does in computeVertexNormals, straight on the lists: the way that a corner looks is the mean of its faces.
export function facing(array, corners) {
  const ways = new Float32Array(array.length);
  for (let i = 0; i < corners.length; i += 3) {
    const a = 3 * corners[i],
      b = 3 * corners[i + 1],
      c = 3 * corners[i + 2];
    const ux = array[c] - array[b],
      uy = array[c + 1] - array[b + 1],
      uz = array[c + 2] - array[b + 2],
      vx = array[a] - array[b],
      vy = array[a + 1] - array[b + 1],
      vz = array[a + 2] - array[b + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    ways[a] += x;
    ways[a + 1] += y;
    ways[a + 2] += z;
    ways[b] += x;
    ways[b + 1] += y;
    ways[b + 2] += z;
    ways[c] += x;
    ways[c + 1] += y;
    ways[c + 2] += z;
  }
  for (let i = 0; i < ways.length; i += 3) {
    const [x, y, z] = [ways[i], ways[i + 1], ways[i + 2]],
      share = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    ways[i] = x * share;
    ways[i + 1] = y * share;
    ways[i + 2] = z * share;
  }
  return ways;
}

// one mesh for all the places of a circuit that share a material. their corners lie in one geometry, and one call draws
// the places that the camera sees. a mesh for each place would cost the processor a hundred draws more in every picture.
// a patch is { start, count }, its part of the index, with whatever else its owner wants to know about it.
export class Patches extends T.Mesh {
  constructor(geometry, material, patches) {
    super(geometry, material);
    this.matrixAutoUpdate = false;
    // three.js would draw the back of every patch and then the front, but a flat thing has only one of them in view.
    material.forceSinglePass = true;
    // they stay in the order of the last picture, from near to far. in the next one only a few change places.
    this.patches = patches.map((patch) => ({ sphere: patch.sphere ?? around(geometry, patch), ...patch, shown: true, away: 0 }));
    geometry.boundingSphere = this.patches.reduce((all, { sphere }) => all.union(sphere), new T.Sphere().makeEmpty());
    this.starts = new Int32Array(patches.length);
    this.counts = new Int32Array(patches.length);
    this.drawn = 0;
  }

  // the owner says which patches count: those that are near enough, or that no hill hides.
  show(counts) {
    this.visible = false;
    for (const patch of this.patches) if ((patch.shown = !!counts(patch))) this.visible = true;
  }

  onBeforeRender(renderer, scene, camera) {
    const { patches, starts, counts, geometry, frustumCulled } = this,
      size = geometry.index.array.BYTES_PER_ELEMENT;
    eye.setFromMatrixPosition(camera.matrixWorld);
    lens.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    view.setFromProjectionMatrix(lens, camera.coordinateSystem, camera.reversedDepth);
    for (let i = 0; i < patches.length; i++) {
      const patch = patches[i];
      patch.away = eye.distanceToSquared(patch.sphere.center);
      let k = i;
      while (k && patches[k - 1].away > patch.away) patches[k] = patches[--k];
      patches[k] = patch;
    }
    // what is near hides the rest, so it goes first. what the light goes through goes last to first.
    const { length } = patches,
      { transparent } = this.material;
    let n = 0;
    for (let i = 0; i < length; i++) {
      const { shown, sphere, start, count } = patches[transparent ? length - 1 - i : i];
      if (!shown || (frustumCulled && !view.intersectsSphere(sphere))) continue;
      starts[n] = start * size;
      counts[n++] = count;
    }
    // three.js draws the first one, and leaves everything in place for the others.
    geometry.setDrawRange(n ? starts[0] / size : 0, n ? counts[0] : 0);
    this.drawn = n;
  }

  onAfterRender(renderer) {
    const { starts, counts, drawn } = this,
      { extensions } = renderer;
    if (drawn < 2) return;
    const gl = renderer.getContext(),
      type = this.geometry.index.array.BYTES_PER_ELEMENT === 4 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
    if (extensions.has("WEBGL_multi_draw"))
      extensions.get("WEBGL_multi_draw").multiDrawElementsWEBGL(gl.TRIANGLES, counts, 1, type, starts, 1, drawn - 1);
    else for (let i = 1; i < drawn; i++) gl.drawElements(gl.TRIANGLES, counts[i], type, starts[i]);
  }
}
