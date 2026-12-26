import * as T from "./three.js";

// a first look costs twice. the browser builds the shader of a new material, and at its first draw the driver of the
// graphics chip turns it into code of its own, 15 to 45 ms each. both would stop a race. so everything is drawn here
// before the player can see it, in small steps between two pictures. none of these draws touches a pixel.
const spare = 31;

export function warmup(renderer, target) {
  const gl = renderer.getContext();
  const eye = new T.PerspectiveCamera();
  eye.layers.set(spare);
  // no pixel passes this test. three.js turns every test around when the depth is reversed.
  const never = renderer.capabilities.reversedDepthBuffer ? T.AlwaysDepth : T.NeverDepth;
  const materialsOf = ({ material }) => (Array.isArray(material) ? material : [material]);
  const shadersOf = (material) => [...(renderer.properties.get(material).programs?.values() ?? [])];
  const built = (material) => shadersOf(material).every((shader) => shader.isReady());

  // three.js makes an empty place on the chip and then puts the picture in. with srgb colours that stops the page for
  // 40 ms in chromium, and the chip as long in safari. a place that is made from its picture needs a tenth of it.
  const { texStorage2D, texSubImage2D } = gl;
  let empty;
  gl.texStorage2D = (...ask) => {
    if (ask[0] === gl.TEXTURE_2D && ask[2] === gl.SRGB8_ALPHA8) empty = ask;
    else texStorage2D.apply(gl, ask);
  };
  gl.texSubImage2D = (...ask) => {
    const [side, level, , , format, type, picture] = ask;
    if (empty && ask.length === 7) gl.texImage2D(side, level, gl.SRGB8_ALPHA8, format, type, picture);
    else {
      if (empty) texStorage2D.apply(gl, empty);
      texSubImage2D.apply(gl, ask);
    }
    empty = undefined;
  };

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

  // the driver has done its part when the chip has reached this point.
  let sent = false, epoch = 0;
  async function drained() {
    sent = false;
    if (gl.isContextLost()) return;
    const gen = epoch;
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!fence) return;
    gl.flush();
    do await later();
    while (gen === epoch && !gl.isContextLost() && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED);
    if (gen === epoch && !gl.isContextLost()) gl.deleteSync(fence);
  }
  // the first draw with a shader asks the driver what is in it, and the page stands still until the driver has done all
  // that was sent before. so it gets one thing at a time: some new shaders, or one first draw.
  let last = Promise.resolve();
  function alone(step) {
    const gen = epoch;
    return (last = last.then(async () => {
      if (gen !== epoch || gl.isContextLost()) return;
      await turn();
      if (gen !== epoch || gl.isContextLost()) return;
      if (sent) await drained();
      if (gen !== epoch || gl.isContextLost()) return;
      step();
      if (sent) await drained();
    }));
  }
  function on(place, work) {
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(place);
    try {
      work();
    } catch (error) {
      // the race goes on without this step. the player only meets the object a little later.
      console.error(error);
    }
    renderer.setRenderTarget(before);
  }
  function compile(object, scene, place) {
    const { length } = renderer.info.programs;
    on(place, () => renderer.compile({ traverse: (visit) => visit(object), traverseVisible() {} }, eye, scene));
    sent ||= renderer.info.programs.length > length;
  }

  // what the driver has code for: the shader, the layout of its corners, and the way its colour is mixed. each circuit
  // builds its shaders again, so the list of a shader goes with it.
  let known = new WeakMap();
  function recipe({ geometry, instanceMatrix, instanceColor }, materials) {
    const corners = Object.entries(geometry.attributes).map(([name, { itemSize, normalized, array, offset, data }]) =>
      [name, itemSize, normalized, array.constructor.name, offset, data?.stride]);
    const colour = materials.map((m) => [shadersOf(m).map(({ id }) => id), m.transparent, m.blending, m.blendSrc,
      m.blendDst, m.blendEquation, m.premultipliedAlpha, m.colorWrite, m.alphaToCoverage]);
    return [!!instanceMatrix, !!instanceColor, corners, colour].flat(3).join();
  }

  let loaded = new WeakSet();
  const picturesOf = (material) =>
    [...Object.values(material), ...Object.values(renderer.properties.get(material).uniforms ?? {}).map((u) => u?.value)]
      .filter((value) => value?.isTexture);
  // the layers of one picture have their size before they are there. a material asks for its pictures until it has them all.
  const complete = new WeakSet();
  function arrived(material) {
    if (complete.has(material)) return true;
    if (!picturesOf(material).every(({ image }) => image && image.data !== null)) return false;
    return !!complete.add(material);
  }
  // how many bytes the first draw of an object has to send. its large pictures go before it.
  function load({ geometry, instanceMatrix }, materials, pictures) {
    const parts = [geometry.index, ...Object.values(geometry.attributes), instanceMatrix].map((part) => part?.data ?? part);
    let bytes = 0;
    for (const part of new Set(parts)) if (part && !loaded.has(part)) bytes += part.array.byteLength;
    for (const material of materials) {
      if (loaded.has(material)) continue;
      loaded.add(material);
      for (const picture of picturesOf(material)) {
        const { source } = picture,
          { width = 0, height = 0, depth = 1 } = source.data ?? {},
          size = 4 * width * height * depth;
        if (loaded.has(source) || picture.isRenderTargetTexture) continue;
        loaded.add(source);
        if (size > 5e5) pictures.push(picture);
        else bytes += size;
      }
    }
    for (const part of parts) if (part) loaded.add(part);
    return bytes;
  }

  // the next objects that can be drawn: one that is new to the driver, or some that only have to send their shapes.
  const queue = [];
  function pick() {
    const seen = new Map();
    const ready = (material) => {
      if (!seen.has(material)) seen.set(material, built(material) && arrived(material));
      return seen.get(material);
    };
    for (const group of queue) {
      const { objects } = group;
      const some = [],
        pictures = [];
      let bytes = 0;
      for (const object of objects) {
        const materials = materialsOf(object);
        if (!materials.every(ready)) continue;
        const [shader = materials[0]] = shadersOf(materials[0]),
          codes = known.get(shader) ?? new Set(),
          key = recipe(object, materials),
          fresh = !codes.has(key);
        if (fresh && some.length) continue;
        some.push(object);
        objects.delete(object);
        known.set(shader, codes.add(key));
        bytes += load(object, materials, pictures);
        if (fresh || pictures.length || bytes > 1e6 || some.length > 30) return { group, some, fresh, pictures };
      }
      if (some.length) return { group, some, fresh: false, pictures };
    }
  }

  // every change of the shader sends its pictures and its numbers again. so the materials of one shader share a place in
  // the order of the draws: that of the first of them.
  const places = new WeakMap();
  function gather(material) {
    const { currentProgram: shader } = renderer.properties.get(material);
    if (!shader) return;
    if (!places.has(shader)) places.set(shader, { id: material.id });
    material.place = places.get(shader);
    material.place.id = Math.min(material.place.id, material.id);
  }

  function sketch({ group, some, fresh }) {
    if (!queue.includes(group)) return;
    sent ||= fresh;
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
      if (object.geometry.instanceCount === 0) set(object.geometry, "instanceCount", 1);
      if (!object.geometry.drawRange.count) set(object.geometry.drawRange, "count", 3);
      for (const material of materialsOf(object)) {
        set(material, "depthTest", true);
        set(material, "depthFunc", never);
      }
    }
    set(renderer, "autoClear", false);
    on(target, () => renderer.render(group.scene, eye));
    for (const object of some) {
      object.layers.disable(spare);
      materialsOf(object).forEach(gather);
    }
    for (const back of undo.reverse()) back();
  }

  let busy = false;
  async function work() {
    if (busy) return;
    busy = true;
    while (queue.length) {
      await turn();
      const next = pick();
      if (!next) await later();
      else {
        // a large picture holds the page for some milliseconds, so each one has a step of its own.
        for (const picture of next.pictures) {
          await turn();
          if (queue.includes(next.group)) renderer.initTexture(picture);
        }
        if (next.fresh) await alone(() => sketch(next));
        else sketch(next);
      }
      while (queue[0]?.all && !queue[0].objects.size) queue.shift().end();
    }
    busy = false;
  }

  // makes everything under these roots ready to be drawn in this scene. hidden parts too. what somebody waits to see goes
  // before all other work: with a test it is only what can be seen now and passes that test.
  async function add(roots, scene, seen) {
    const objects = [],
      group = { objects: new Set(), scene, first: !!seen };
    const done = new Promise((end) => (group.end = end));
    scene.traverse((light) => light.isLight && light.layers.enable(spare));
    const take = (object) => {
      const { material, geometry, count } = object;
      if (!material || !geometry) return;
      if (!seen || (count !== 0 && geometry.instanceCount !== 0 && geometry.drawRange.count && seen(object))) objects.push(object);
    };
    for (const root of roots) seen ? root.traverseVisible(take) : root.traverse(take);
    const others = queue.findIndex(({ first }) => !first);
    queue.splice(seen && others >= 0 ? others : queue.length, 0, group);
    // the shaders are built side by side. but the graphics process reads them one after the other and shows no picture
    // meanwhile, so it gets a few at a time, and only one behind a picture.
    const { programs } = renderer.info;
    while (objects.length && queue.includes(group)) {
      while (!seen && queue.some(({ first }) => first)) await later();
      await alone(() => {
        const enough = programs.length + (slice > 4 ? 4 : 1);
        do {
          const object = objects.shift();
          compile(object, scene, target);
          group.objects.add(object);
        } while (objects.length && programs.length < enough && performance.now() < until);
      });
      work();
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

  // a picture keeps its colours. what stands before what is only of use while it is drawn.
  function flatten(place) {
    const made = place && renderer.properties.get(place);
    if (!made?.__webglDepthbuffer) return;
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, null);
    gl.deleteRenderbuffer(made.__webglDepthbuffer);
    delete made.__webglDepthbuffer;
  }

  // fills a picture that the game makes by itself. the shader starts at once, the drawing can wait for another picture.
  const sheet = new T.PlaneGeometry(2, 2);
  async function paint(material, place, after, shape = sheet) {
    const mesh = new T.Mesh(shape, material);
    mesh.frustumCulled = false;
    mesh.layers.set(spare);
    compile(mesh, mesh, place);
    while (!built(material)) await later();
    await after;
    await alone(() => {
      sent = true;
      on(place, () => {
        renderer.render(mesh, eye);
        flatten(place);
      });
    });
  }

  // after a lost context the chip starts from nothing.
  function forget() {
    epoch++;
    sent = false;
    known = new WeakMap();
    loaded = new WeakSet();
  }

  return { add, beat, drop, forget, paint, turn };
}
