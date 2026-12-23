import * as T from "./three.js";

// a first look costs twice. the browser builds the shader of a new material, and at its first draw the driver of the
// graphics chip turns it into code of its own, 15 to 45 ms each. both would stop a race. so everything is drawn here
// before the player can see it, in small steps between two pictures. none of these draws touches a pixel.
const spare = 31;

export function warmup(renderer) {
  const gl = renderer.getContext();
  const eye = new T.PerspectiveCamera();
  eye.layers.set(spare);
  const materialsOf = ({ material }) => (Array.isArray(material) ? material : [material]);
  const shadersOf = (material) => [...(renderer.properties.get(material).programs?.values() ?? [])];

  // the work goes in slices. a picture on the screen comes first: it opens the next slice when it is drawn. without one
  // the slices are longer and follow each other. a slice of zero holds all work back.
  let slice = 12,
    until = 0,
    timer;
  const waiting = [];
  function open() {
    clearTimeout(timer);
    timer = undefined;
    until = performance.now() + slice;
    for (const next of waiting.splice(0)) next();
  }
  function beat(time) {
    slice = time;
    if (slice) open();
  }
  function later() {
    if (slice) timer ??= setTimeout(open, slice > 4 ? 0 : 20);
    return new Promise((next) => waiting.push(next));
  }
  async function turn() {
    while (!slice || performance.now() >= until) await later();
  }
  // the driver has done its part when the chip has reached this point. the first draw with a shader asks the driver what is
  // in it, and the page stands still until the driver has done all that was sent before. so it must have nothing left to do.
  let sent = false;
  async function drained() {
    sent = false;
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    do await later();
    while (!gl.isContextLost() && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED);
    gl.deleteSync(fence);
  }
  function compile(object, scene, target) {
    sent = true;
    on(target, () => renderer.compile({ traverse: (visit) => visit(object), traverseVisible() {} }, eye, scene));
  }
  function on(target, work) {
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    try {
      work();
    } finally {
      renderer.setRenderTarget(before);
    }
  }

  // what the driver has code for: the shader, the layout of its corners, the way its colour is mixed, and the target.
  const known = new Set();
  function recipe({ geometry, instanceMatrix, instanceColor }, materials, target) {
    const corners = Object.entries(geometry.attributes).map(([name, { itemSize, normalized, array, offset, data }]) =>
      [name, itemSize, normalized, array.constructor.name, offset, data?.stride]);
    const colour = materials.map((m) => [shadersOf(m).map(({ id }) => id), m.transparent, m.blending, m.blendSrc,
      m.blendDst, m.blendEquation, m.premultipliedAlpha, m.colorWrite, m.alphaToCoverage]);
    const place = target && [target.texture.type, target.texture.format, target.samples, target.depthBuffer];
    return [!!instanceMatrix, !!instanceColor, place, corners, colour].flat(3).join();
  }

  let loaded = new WeakSet();
  const picturesOf = (material) =>
    [...Object.values(material), ...Object.values(renderer.properties.get(material).uniforms ?? {}).map((u) => u?.value)]
      .filter((value) => value?.isTexture);
  // the layers of one picture have their size before they are there.
  const arrived = ({ image }) => image && image.data !== null;
  // how many bytes the first draw of an object has to send.
  function load({ geometry, instanceMatrix }, materials) {
    const parts = [geometry.index, ...Object.values(geometry.attributes), instanceMatrix].map((part) => part?.data ?? part);
    let bytes = 0;
    for (const part of new Set(parts)) if (part && !loaded.has(part)) bytes += part.array.byteLength;
    for (const { source } of new Set(materials.flatMap(picturesOf))) {
      const { width = 0, height = 0, depth = 1 } = source.data ?? {};
      if (!loaded.has(source)) bytes += 4 * width * height * depth;
      loaded.add(source);
    }
    for (const part of parts) if (part) loaded.add(part);
    return bytes;
  }

  // the next objects that can be drawn: one that is new to the driver, or some that only have to send their shapes.
  const queue = [];
  function pick() {
    const slow = new Set();
    const built = (shader) => {
      if (!slow.has(shader) && !shader.isReady()) slow.add(shader);
      return !slow.has(shader);
    };
    for (const { objects, scene, target } of queue) {
      const some = [];
      let bytes = 0;
      for (const object of objects) {
        const materials = materialsOf(object);
        if (!materials.every((m) => shadersOf(m).every(built) && picturesOf(m).every(arrived))) continue;
        const key = recipe(object, materials, target),
          fresh = !known.has(key);
        if (fresh && some.length) continue;
        some.push(object);
        objects.delete(object);
        known.add(key);
        bytes += load(object, materials);
        if (fresh || bytes > 1e6 || some.length > 30) return { some, scene, target, fresh };
      }
      if (some.length) return { some, scene, target };
    }
  }

  function sketch({ some, scene, target }) {
    const undo = [];
    const set = (thing, key, value) => {
      const old = thing[key];
      thing[key] = value;
      undo.push(() => (thing[key] = old));
    };
    for (const object of some) {
      object.layers.enable(spare);
      for (let parent = object; parent; parent = parent.parent) set(parent, "visible", true);
      set(object, "frustumCulled", false);
      if (object.count === 0) set(object, "count", 1);
      if (!object.geometry.drawRange.count) set(object.geometry.drawRange, "count", 3);
      for (const material of materialsOf(object)) {
        set(material, "depthTest", true);
        set(material, "depthFunc", T.NeverDepth);
      }
    }
    set(renderer, "autoClear", false);
    try {
      on(target, () => renderer.render(scene, eye));
    } catch (error) {
      // the race goes on without this step. the player only meets the object a little later.
      console.error(error);
    }
    for (const object of some) object.layers.disable(spare);
    for (const back of undo.reverse()) back();
  }

  let busy = false;
  async function work() {
    if (busy) return;
    busy = true;
    while (queue.length) {
      await turn();
      const next = pick();
      if (next?.fresh && sent) await drained();
      if (next) sketch(next);
      if (next?.fresh) await drained();
      while (queue[0]?.all && !queue[0].objects.size) queue.shift().end();
      if (!next) await later();
    }
    busy = false;
  }

  // makes everything under these roots ready to be drawn in this scene and on this target. hidden parts too.
  async function add(roots, scene, target) {
    const objects = [],
      group = { objects: new Set(), scene, target };
    const done = new Promise((end) => (group.end = end));
    scene.traverse((light) => light.isLight && light.layers.enable(spare));
    for (const root of roots) root.traverse((object) => object.material && object.geometry && objects.push(object));
    queue.push(group);
    // the shaders are built side by side. but the graphics process reads them one after the other and shows no picture
    // meanwhile, so it gets a few at a time, and only one behind a picture.
    const { programs } = renderer.info;
    let shaders = programs.length;
    for (const object of objects) {
      await turn();
      if (!queue.includes(group)) return;
      compile(object, scene, target);
      group.objects.add(object);
      work();
      if (programs.length - shaders < (slice > 4 ? 4 : 1)) continue;
      await drained();
      shaders = programs.length;
    }
    group.all = true;
    work();
    return done;
  }
  // forget the work on a scene that nobody will see.
  function drop(scene) {
    for (const group of queue.filter((group) => group.scene === scene)) {
      queue.splice(queue.indexOf(group), 1);
      group.end();
    }
  }

  // fills a picture that the game makes by itself. the shader starts at once, the drawing can wait for another picture.
  const sheet = new T.PlaneGeometry(2, 2);
  async function paint(material, target, after) {
    const mesh = new T.Mesh(sheet, material);
    mesh.frustumCulled = false;
    mesh.layers.set(spare);
    compile(mesh, mesh, target);
    while (!shadersOf(material).every((shader) => shader.isReady())) await later();
    await after;
    await drained();
    on(target, () => renderer.render(mesh, eye));
    await drained();
  }

  // shiny things mirror a copy of a picture that is blurred for each roughness. three.js makes it inside of a draw, and
  // stands still until its two shaders are built. so they start here, beside all the others.
  const filter = new T.PMREMGenerator(renderer);
  async function mirror(picture) {
    while (!picture.image) await later();
    filter._setSize(picture.image.width / 4);
    const target = filter._allocateTargets();
    filter.compileEquirectangularShader();
    filter._compileMaterial(filter._ggxMaterial);
    target.drawn = (async () => {
      const shaders = [filter._equirectMaterial, filter._ggxMaterial].flatMap(shadersOf);
      while (!shaders.every((shader) => shader.isReady())) await later();
      await drained();
      filter.fromEquirectangular(picture, target);
      filter._pingPongRenderTarget.dispose();
      await drained();
    })();
    return target;
  }

  // after a lost context the chip starts from nothing.
  function forget() {
    known.clear();
    loaded = new WeakSet();
  }

  return { add, beat, drop, forget, mirror, paint, turn, get busy() { return busy; } };
}
