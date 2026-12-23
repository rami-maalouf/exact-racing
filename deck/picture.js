import * as T from "./three.js";
import { light } from "./light.js";
import { haze } from "./haze.js";
import { shutter } from "./shutter.js";

// the world and the driver's seat are drawn as linear light into one target.
// each frame looks between the samples of the frame before it, and the frames
// add up to one calm, sharp picture. the last pass spreads the glow of bright
// things and turns the light into display colours.

// the seat keeps the nearest part of the depth range. nothing in the world can
// cover it, and the two can move apart from one frame to the next.
const seatDepth = 0.1;
export function depthFor(renderer, part) {
  const [from, to] = { world: [0, 1 - seatDepth], seat: [1 - seatDepth, 1] }[part] ?? [0, 1];
  if (renderer.capabilities.reversedDepthBuffer) renderer.getContext().depthRange(from, to);
  else renderer.getContext().depthRange(1 - to, 1 - from);
}

// how the frames add up: the number of frames that count when the camera
// stands and when it moves, how much one sample covers, and how far the past
// may lie outside of what the samples around a pixel show.
const film = { memory: 6, moving: 3, narrow: 4, slack: 1.6, rest: 0.12, sharp: 0.6 };

// the most cars that can move in front of the world: a grid and a ghost.
const most = 5;

// light of any strength between zero and one, so that one very bright sample
// cannot outweigh its neighbours. its root fits ten bits without steps.
const squeeze = `
  float peak(vec3 c) { return max(c.r, max(c.g, c.b)); }
  vec3 tame(vec3 c) { c = clamp(c, 0., 400.); return c / (1. + peak(c)); }
  vec3 free(vec3 c) { return c / max(1. - peak(c), .002); }
  float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))) - .5; }`;

// where a point on the screen was in the last frame.
const follow = `
  uniform sampler2D depth;
  uniform vec4 frame, area[${most}], road[${most}];
  uniform mat4 back, seatBack, toBody[${most}], fromBody[${most}];
  uniform vec3 low[${most}], high[${most}];
  uniform int bodies;
  uniform float seat;

  // how near a point is: 0 is the far end of the range and 1 the eye.
  #ifdef USE_REVERSED_DEPTH_BUFFER
    float nearness(float z) { return z; }
    float clipDepth(float n) { return n; }
  #else
    float nearness(float z) { return 1. - z; }
    float clipDepth(float n) { return 1. - 2. * n; }
  #endif

  // the seat and the cars move by themselves, and everything else stands still.
  // mine: it travels with the eye, as the seat and the car that you follow.
  bool onCar = false, mine = false;
  // inside the box of a car, and above the road that it stands on.
  bool within(int i, vec3 p) {
    return all(greaterThan(p, low[i])) && all(lessThan(p, high[i])) && dot(road[i], vec4(p, 1.)) > .04;
  }
  vec4 before(vec2 uv, float n) {
    vec2 xy = uv * 2. - 1.;
    mine = n > 1. - seat;
    if (mine) return seatBack * vec4(xy, clipDepth((n - 1. + seat) / seat), 1.);
    vec4 clip = vec4(xy, clipDepth(n / (1. - seat)), 1.);
    for (int i = 0; i < bodies; i++) {
      if (any(lessThan(xy, area[i].xy)) || any(greaterThan(xy, area[i].zw))) continue;
      vec4 p = toBody[i] * clip;
      p /= p.w;
      if (!within(i, p.xyz)) continue;
      onCar = true;
      mine = i == 0;
      return fromBody[i] * p;
    }
    return back * clip;
  }`;

// open: the part of the way since the last frame that the shutter sees.
const streak = `
  uniform float open;
  // a sample of the seat or of the car that you follow.
  bool rides(ivec2 p) {
    vec2 xy = (vec2(p) + .5 - frame.zw) / frame.xy * 2. - 1.;
    bool beside = bodies < 1 || any(lessThan(xy, area[0].xy)) || any(greaterThan(xy, area[0].zw));
    if (beside && seat <= 0.) return false;
    float n = nearness(texelFetch(depth, p, 0).r);
    if (beside || n > 1. - seat) return n > 1. - seat;
    vec4 b = toBody[0] * vec4(xy, clipDepth(n / (1. - seat)), 1.);
    return within(0, b.xyz / b.w);
  }

  // while the shutter is open the eye moves on, and a point draws a line through the samples.
  // the four pixels of a square begin at four places, and the last pass adds them up. what
  // travels with the eye stays sharp and must not run into the line.
  vec3 streak(vec2 here, vec2 way, vec2 uv) {
    vec2 odd = mod(floor(gl_FragCoord.xy), 2.);
    float start = (odd.x + 2. * abs(odd.x - odd.y) + .5) / 4.;
    vec4 found = texelFetch(light, clamp(ivec2(here), ivec2(0), edge), 0);
    // the road runs through the shadow of a car, and the shadow stays with the car.
    float lit = 2. - clamp(found.a, 1., 1.9), still = min(found.a, 1.);
    vec3 c = tame(found.rgb), least = c, top = c;
    vec4 line = vec4(c, 1.) * .5;
    for (float i = 0.; i < 3.; i++) {
      ivec2 p = clamp(ivec2(here + way * ((i + start) / 3. - .5)), ivec2(0), edge);
      if (rides(p)) continue;
      found = texelFetch(light, p, 0);
      c = tame(found.rgb * lit / (2. - clamp(found.a, 1., 1.9)));
      line += vec4(c, 1.);
      least = min(least, c);
      top = max(top, c);
      still = min(still, found.a);
    }
    c = line.rgb / line.a;
    if (any(lessThan(uv, vec2(0.))) || any(greaterThan(uv, vec2(1.)))) return c;
    vec3 old = textureLod(past, uv, 0.).rgb;
    return mix(c, clamp(old * old, least, top), .5 * still);
  }`;

// with an open shutter, what moves draws lines. that is a pass of its own, so that a picture that stands does not pay.
const gather = (lines) => `
  uniform sampler2D light, past, pastDepth;
  uniform vec4 pastFrame;
  uniform float memory, moving, narrow, slack, rest, turn;
  varying vec2 at;
  ${squeeze}
  ${follow}

  vec3 split(vec3 c) { return vec3(dot(c, vec3(.25, .5, .25)), c.r - c.b, c.g - .5 * (c.r + c.b)); }
  vec3 join(vec3 c) { float t = c.x - .5 * c.z; return vec3(t + .5 * c.y, t + c.z, t - .5 * c.y); }
  float widest(vec3 v) { return max(v.x, max(v.y, v.z)); }

  // the last picture through a sharp filter, so that moving it does not blur it.
  vec4 remember(vec2 uv) {
    vec2 size = vec2(textureSize(past, 0));
    vec2 p = uv * size, c = floor(p - .5) + .5, f = p - c, g = 1. - f;
    vec2 a = -.5 * f * g * g, e = -.5 * g * f * f;
    vec2 b = 1. + f * f * (1.5 * f - 2.5), d = 1. + g * g * (1.5 * g - 2.5);
    vec2 m = b + d, s = (c - 1.) / size, t = (c + 2.) / size, o = (c + d / m) / size;
    vec4 middle = textureLod(past, o, 0.);
    vec3 sum = middle.rgb * m.x * m.y
      + textureLod(past, vec2(o.x, s.y), 0.).rgb * m.x * a.y
      + textureLod(past, vec2(s.x, o.y), 0.).rgb * a.x * m.y
      + textureLod(past, vec2(t.x, o.y), 0.).rgb * e.x * m.y
      + textureLod(past, vec2(o.x, t.y), 0.).rgb * m.x * e.y;
    vec2 w = m + a + e;
    sum = max(sum / (w.x * w.y - (a.x + e.x) * (a.y + e.y)), 0.);
    return vec4(sum * sum, middle.a);
  }

  vec3 colour = vec3(0.), mean = vec3(0.), square = vec3(0.);
  float total = 0., trust = 0., still = 1., dark = 1., near = -1., behind = 1.;
  ivec2 nearest, edge;
  void look(ivec2 p, vec2 here) {
    p = clamp(p, ivec2(0), edge);
    vec4 found = texelFetch(light, p, 0);
    vec3 c = split(tame(found.rgb));
    vec2 d = vec2(p) + .5 - here;
    float w = exp(-dot(d, d) * narrow);
    colour += c * w;
    total += w;
    trust = max(trust, w);
    mean += c;
    square += c * c;
    still = min(still, found.a);
    dark = max(dark, found.a);
  }
  void reach(ivec2 p) {
    p = clamp(p, ivec2(0), edge);
    float n = nearness(texelFetch(depth, p, 0).r);
    behind = min(behind, n);
    if (n > near) { near = n; nearest = p; }
  }

  ${lines ? streak : ""}

  void main() {
    vec2 here = at * frame.xy + frame.zw;
    ivec2 mid = ivec2(here);
    edge = ivec2(frame.xy) - 1;
    // follow the nearest thing around the pixel, so that its edge moves with it.
    reach(mid);
    reach(mid + ivec2(1, 1));
    reach(mid - ivec2(1, 1));
    reach(mid + ivec2(1, -1));
    reach(mid + ivec2(-1, 1));
    vec2 spot = (vec2(nearest) + .5 - frame.zw) / frame.xy;
    vec4 was = before(spot, near);
    vec2 last = was.xy / was.w * .5 + .5;
    vec2 uv = at + last - spot;
    float noise = grain(gl_FragCoord.xy + 5.588238 * turn) / 1023.;
    ${
      lines
        ? `
    vec2 line = was.w > 0. && near > 0. && !mine ? (spot - last) * open * frame.xy : vec2(0.);
    float span = length(line);
    if (span > 1.2) {
      // no count of frames: a line leaves no past where it was.
      vec3 c = streak(here, line * min(1., .05 * frame.y / span), uv);
      gl_FragColor = vec4(sqrt(c) + noise, 0.);
      return;
    }`
        : ""
    }

    look(mid, here);
    look(mid + ivec2(1, 0), here);
    look(mid - ivec2(1, 0), here);
    look(mid + ivec2(0, 1), here);
    look(mid - ivec2(0, 1), here);
    colour /= total;
    mean /= 5.;
    vec3 spread = sqrt(max(square / 5. - mean * mean, 0.));
    vec3 old = colour;
    float kept = 0.;
    if (was.w > 0. && all(greaterThan(uv, vec2(0.))) && all(lessThan(uv, vec2(1.)))) {
      vec4 found = remember(uv);
      float way = length((uv - at) * vec2(textureSize(past, 0)));
      kept = min(found.a * memory, mix(memory, moving, clamp(way * 2., 0., 1.))) * still;
      // what something nearer covered in the last frame has no past. a slope is
      // nearer at one side of the pixel than at the other.
      float z = was.z / was.w, share = clipDepth(0.) > .5 ? (1. - z) * .5 : z;
      float expected = near > 1. - seat ? 1. - seat + share * seat : share * (1. - seat);
      ivec2 q = clamp(ivec2(last * pastFrame.xy + pastFrame.zw), ivec2(0), ivec2(pastFrame.xy) - 1);
      if (nearness(texelFetch(pastDepth, q, 0).r) > expected * (1.02 + 2. * (near - behind) / near) + 2e-6) kept = 0.;
      // keep only what the samples around the pixel allow. a car that you follow
      // hardly moves on the screen. its past may differ more, so that a fine line
      // stays between the samples that hit it.
      old = split(found.rgb);
      // the edge of the shadow of a car goes along with the car, and not with the
      // road. its past is the same place on the screen.
      float shade = clamp(12. * (dark - max(still, 1.)), 0., 1.);
      if (shade > 0.) {
        vec4 same = texelFetch(past, ivec2(gl_FragCoord.xy), 0);
        old = mix(old, split(same.rgb * same.rgb), shade);
        kept = mix(kept, same.a * memory * min(still, 1.), shade);
      }
      vec3 off = abs(old - mean), room = spread * slack + .002;
      float far = widest(off / room);
      // a pixel between two samples waits for a better one. where the past is wrong,
      // or something thin like smoke moves in front, all pixels take the new light
      // alike, or the grid of the samples shows.
      trust = mix(trust, 1., clamp(max(far - 1., 4. - 4. * still), 0., 1.));
      if (onCar) far = widest(off / (room + rest));
      if (far > 1.) old = mean + (old - mean) / far;
    }
    float weight = kept + trust;
    vec3 sum = sqrt(max(join(mix(old, colour, trust / weight)), 0.));
    // the number of frames has four steps. count up, or it would never pass the first one.
    // a stone or a spark leaves no past where it was.
    gl_FragColor = vec4(sum + noise, still < .35 ? 0. : min(ceil(3. * weight / memory - .2) / 3., 1.));
  }`;

// bright light spreads in the lens and in the eye: first the average of four by
// four pixels, then one wide veil from its smaller and smaller copies.
const spill = `
  uniform sampler2D picture;
  varying vec2 at;
  ${squeeze}
  void main() {
    vec2 step = 1. / vec2(textureSize(picture, 0));
    vec3 sum = vec3(0.);
    for (int i = 0; i < 4; i++) {
      vec3 c = textureLod(picture, at + (vec2(i & 1, i >> 1) * 2. - 1.) * step, 0.).rgb;
      sum += min(free(c * c), 16.);
    }
    gl_FragColor = vec4(sum * .25, 1.);
  }`;
const spread = `
  uniform sampler2D bright;
  varying vec2 at;
  // four reads between the texels give a smooth curve in place of squares.
  vec3 soft(float lod) {
    vec2 size = vec2(textureSize(bright, int(lod)));
    vec2 p = at * size - .5, c = floor(p), f = p - c, g = 1. - f;
    vec2 a = g * g * g / 6., d = f * f * f / 6., b = 2. / 3. - .5 * f * f * (2. - f), e = 1. - a - b - d;
    vec2 low = a + b, high = e + d;
    vec4 o = vec4(c - .5 + b / low, c + 1.5 + d / high) / size.xyxy;
    return (textureLod(bright, o.xy, lod).rgb * low.x + textureLod(bright, o.zy, lod).rgb * high.x) * low.y
      + (textureLod(bright, o.xw, lod).rgb * low.x + textureLod(bright, o.zw, lod).rgb * high.x) * high.y;
  }
  void main() {
    gl_FragColor = vec4(.32 * soft(1.) + .26 * soft(2.) + .2 * soft(3.) + .13 * soft(4.) + .09 * soft(5.), 1.);
  }`;

// the eye gets used to the light. it goes a third of the way from what it sees
// back to the usual light of the place, and a third of a stop at most.
const adapt = `
  uniform sampler2D bright, eye;
  uniform float usual, pace;
  void main() {
    float level = 0., lod = log2(float(textureSize(bright, 0).x) / 24.);
    for (int i = 0; i < 32; i++) {
      vec2 p = vec2(.25, .4) + vec2(.5, .35) * (vec2(i % 8, i / 8) + .5) / vec2(8., 4.);
      level += sqrt(dot(textureLod(bright, p, lod).rgb, vec3(.2126, .7152, .0722))) / 32.;
    }
    level = 2. * log2(level + .02);
    float want = clamp((usual - level) * .35, -.35, .35);
    gl_FragColor = vec4(mix(texelFetch(eye, ivec2(0), 0).r, want, pace), level, 0., 1.);
  }`;
// the whole picture has one exposure, so the corners of the triangle read it.
const expose = `
  uniform sampler2D eye;
  uniform float exposure;
  flat varying float gain;
  void carry() { gain = exposure * exp2(texelFetch(eye, ivec2(0), 0).r); }`;

// give the edges back what the moving samples soften, but never more than the pixels around them have.
const sharpen = `
      vec3 n = texelFetch(picture, ivec2(p.x, min(p.y + 1, end.y)), 0).rgb, s = texelFetch(picture, ivec2(p.x, max(p.y - 1, 0)), 0).rgb;
      vec3 e = texelFetch(picture, ivec2(min(p.x + 1, end.x), p.y), 0).rgb, w = texelFetch(picture, ivec2(max(p.x - 1, 0), p.y), 0).rgb;
      vec3 least = min(c, min(min(n, s), min(e, w))), top = max(c, max(max(n, s), max(e, w)));
      c = clamp(c + (c - .25 * (n + s + e + w)) * sharp, least, top);`;
// the lines of an open shutter stay soft: the four pixels of a square began them at four places.
const soften = `
    if (found.a > .1) {${sharpen}
    } else {
      float parts = 1.;
      for (int i = 1; i < 4; i++) {
        vec4 part = texelFetch(picture, min(p + ivec2(i & 1, i >> 1), end), 0);
        if (part.a < .1) c += part.rgb, parts++;
      }
      c /= parts;
    }`;
// hot air looks a little beside the pixel.
const shimmer = `
    vec2 aside = swim(at);
    if (aside == vec2(0.)) discard;
    c = textureLod(picture, at + aside, 0.).rgb;`;
const develop = (touch, more = "") => `
  uniform sampler2D picture, glow;
  uniform float sharp;
  flat varying float gain;
  varying vec2 at;
  ${squeeze}
  ${more}
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy), end = textureSize(picture, 0) - 1;
    vec4 found = texelFetch(picture, p, 0);
    vec3 c = found.rgb;
    ${touch}
    c = mix(free(c * c), textureLod(glow, at, 0.).rgb, .03) * gain;
    // what is brighter than white loses its colour, as on film.
    c += max(peak(c) - 1., 0.) * .06;
    // the contrast and the colour of a photograph taken at the same place and hour.
    c = .16 * pow(max(mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, 1.15), 0.) / .16, vec3(1.1));
    // straight in the middle, so that paint keeps its colour. a little more
    // depth in the shade, and a long way up to white, which lies at eight.
    c *= 1. - .2 * exp(-12. * c);
    vec3 t = max(c - .6, 0.) / .4;
    c = min(c, .6) + .4 * t * (1. + t / 342.) / (1. + t);
    gl_FragColor = vec4(c, 1.);
    #include <colorspace_fragment>
    // a fixed grain of one step hides the steps of a soft sky.
    gl_FragColor.rgb += grain(gl_FragCoord.xy) / 255.;
  }`;

// a point between the samples, evenly spread over sixteen frames.
function shift(i, base) {
  let f = 1,
    r = 0;
  for (; i > 0; i = Math.floor(i / base)) r += (f /= base) * (i % base);
  return r - 0.5;
}

export function picture(renderer) {
  const { extensions, capabilities } = renderer;
  const reversed = capabilities.reversedDepthBuffer;
  const deep = extensions.has("EXT_color_buffer_float") || extensions.has("EXT_color_buffer_half_float");
  const type = deep ? T.HalfFloatType : T.UnsignedByteType;
  const triangle = new T.BufferGeometry();
  triangle.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const flat = new T.OrthographicCamera(),
    materials = [];
  function pass(uniforms, fragmentShader, carry = "void carry() {}", shape = triangle) {
    const vertexShader = `
      varying vec2 at;
      ${carry}
      void main() {
        at = position.xy * .5 + .5;
        carry();
        gl_Position = vec4(position.xy, 0., 1.);
      }`;
    const material = new T.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
    });
    const mesh = new T.Mesh(shape, material);
    mesh.frustumCulled = false;
    materials.push(material);
    // a pass over a part of the picture keeps the rest.
    return (target) => {
      const { autoClear } = renderer;
      renderer.autoClear = shape === triangle;
      renderer.setRenderTarget(target);
      renderer.render(mesh, flat);
      renderer.autoClear = autoClear;
    };
  }
  const drawn = new T.WebGLRenderTarget(1, 1, {
    type,
    magFilter: T.NearestFilter,
    minFilter: T.NearestFilter,
  });
  drawn.scissorTest = true;
  // ten bits for each colour, and two for how many frames a pixel already has.
  const ten = { internalFormat: "RGB10_A2", type: "UNSIGNED_INT_2_10_10_10_REV", depthBuffer: false };
  const history = [new T.WebGLRenderTarget(1, 1, ten), new T.WebGLRenderTarget(1, 1, ten)];
  const bright = new T.WebGLRenderTarget(1, 1, {
    type,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: T.LinearMipmapNearestFilter,
  });
  const glow = new T.WebGLRenderTarget(1, 1, { type, depthBuffer: false });
  const point = { type, depthBuffer: false, minFilter: T.NearestFilter, magFilter: T.NearestFilter };
  const eyes = [new T.WebGLRenderTarget(1, 1, point), new T.WebGLRenderTarget(1, 1, point)];
  light.lastPicture.value = bright.texture;
  let depths = [];

  const turn = { value: 0 },
    shown = { value: null },
    eye = { value: null },
    pace = { value: 1 },
    open = { value: 0 };
  const list = (make) => ({ value: Array.from({ length: most }, make) });
  const given = {
    light: { value: drawn.texture },
    depth: { value: null },
    past: { value: null },
    pastDepth: { value: null },
    frame: { value: new T.Vector4() },
    pastFrame: { value: new T.Vector4() },
    back: { value: new T.Matrix4() },
    seatBack: { value: new T.Matrix4() },
    toBody: list(() => new T.Matrix4()),
    fromBody: list(() => new T.Matrix4()),
    low: list(() => new T.Vector3()),
    high: list(() => new T.Vector3()),
    area: list(() => new T.Vector4()),
    road: list(() => new T.Vector4()),
    bodies: { value: 0 },
    seat: { value: 0 },
    turn,
  };
  for (const [name, value] of Object.entries(film)) given[name] = { value };
  const add = pass(given, gather(false)),
    addLines = pass({ ...given, open }, gather(true)),
    catchLight = pass({ picture: shown }, spill),
    veil = pass({ bright: { value: bright.texture } }, spread),
    look = pass({ bright: { value: bright.texture }, eye, pace, usual: light.usual }, adapt),
    print = { picture: shown, glow: { value: glow.texture }, exposure: light.exposure, sharp: given.sharp, eye },
    finish = pass(print, develop(sharpen), expose),
    finishLines = pass(print, develop(soften), expose),
    finishHeat = pass({ ...print, ...haze.uniforms }, develop(shimmer, haze.shader), expose, haze.shape);

  // the lens and the place of the camera turn a point into a place on the
  // screen, in this frame and in the last one.
  const lens = () => ({ now: new T.Matrix4(), last: new T.Matrix4(), inverse: new T.Matrix4() });
  const world = lens(),
    seat = lens();
  let fresh = true;
  // the last picture says nothing about the next one after a cut.
  const forget = () => (fresh = true);
  function aim(lens, camera) {
    lens.last.copy(lens.now);
    lens.now.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    lens.inverse.copy(lens.now).invert();
    if (fresh) lens.last.copy(lens.now);
  }

  const boxes = new WeakMap(),
    onScreen = new T.Matrix4(),
    corner = new T.Vector4();
  function boxOf(body) {
    if (!boxes.has(body)) {
      const box = new T.Box3(),
        inverse = body.matrixWorld.clone().invert(),
        local = new T.Matrix4(),
        part = new T.Box3();
      body.traverse((mesh) => {
        if (!mesh.isMesh) return;
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        box.union(
          part
            .copy(mesh.geometry.boundingBox)
            .applyMatrix4(local.multiplyMatrices(inverse, mesh.matrixWorld)),
        );
      });
      box.expandByScalar(0.03);
      // the wheels are not in the body, but they travel with it. they end on the road.
      box.min.y = -0.3;
      boxes.set(body, { box, now: body.matrixWorld.clone(), last: new T.Matrix4() });
    }
    return boxes.get(body);
  }
  // the rectangle around a box, or the whole screen when it reaches the eye.
  function cover({ min, max }, area) {
    area.set(1, 1, -1, -1);
    for (let i = 0; i < 8; i++) {
      corner
        .set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z, 1)
        .applyMatrix4(onScreen);
      if (corner.w < 0.1) return area.set(-1, -1, 1, 1);
      const x = corner.x / corner.w,
        y = corner.y / corner.w;
      area.set(Math.min(area.x, x), Math.min(area.y, y), Math.max(area.z, x), Math.max(area.w, y));
    }
  }

  function resize(width, height) {
    drawn.setSize(width, height);
    for (const target of history) target.setSize(width, height);
    bright.setSize(Math.ceil(width / 4), Math.ceil(height / 4));
    glow.setSize(Math.ceil(width / 8), Math.ceil(height / 8));
    for (const depth of depths) depth.dispose();
    depths = [
      new T.DepthTexture(width, height, reversed ? T.FloatType : T.UnsignedIntType),
      new T.DepthTexture(width, height, reversed ? T.FloatType : T.UnsignedIntType),
    ];
    drawn.depthTexture = depths[0];
    forget();
  }

  // paint draws the world through the camera, and the seat in front of it. a
  // share below one draws fewer samples for the same picture.
  function draw(paint, camera, view, moving, share, dt) {
    open.value = fresh || dt <= 0 ? 0 : shutter.value / dt;
    // what moves loses its fine detail anyway. fewer samples pay for the lines.
    if (open.value) share *= 0.95;
    const width = Math.round(drawn.width * share),
      height = Math.round(drawn.height * share);
    const k = ++turn.value & 1,
      x = shift((turn.value % 16) + 1, 2),
      y = shift((turn.value % 16) + 1, 3);
    const { elements } = camera.projectionMatrix;
    camera.updateMatrixWorld();
    aim(world, camera);
    const hot = haze.look(camera);
    light.lastPlace.value.copy(world.last);
    if (fresh) light.lastPlace.value.multiplyScalar(0);
    given.pastFrame.value.copy(given.frame.value);
    given.frame.value.set(width, height, x, y);
    // textures stay as sharp as they are with one sample for each pixel.
    light.lodShift.value = Math.log2(share) - 0.2;

    elements[8] -= (2 * x) / width;
    elements[9] -= (2 * y) / height;
    drawn.depthTexture = depths[k];
    drawn.viewport.set(0, 0, width, height);
    drawn.scissor.set(0, 0, width, height);
    renderer.setRenderTarget(drawn);
    paint();
    elements[8] += (2 * x) / width;
    elements[9] += (2 * y) / height;

    given.back.value.multiplyMatrices(world.last, world.inverse);
    if (view) {
      view.projectionMatrix.elements[8] = elements[8];
      view.projectionMatrix.elements[9] = elements[9];
      aim(seat, view);
      given.seatBack.value.multiplyMatrices(seat.last, seat.inverse);
    }
    given.seat.value = view ? seatDepth : 0;
    given.bodies.value = Math.min(most, moving.length);
    for (let i = 0; i < given.bodies.value; i++) {
      const it = boxOf(moving[i]);
      it.last.copy(fresh ? moving[i].matrixWorld : it.now);
      it.now.copy(moving[i].matrixWorld);
      given.toBody.value[i].copy(it.now).invert().multiply(world.inverse);
      given.fromBody.value[i].multiplyMatrices(world.last, it.last);
      given.low.value[i].copy(it.box.min);
      given.high.value[i].copy(it.box.max);
      // each body hangs under a root that stands on the road.
      const { elements: hung } = moving[i].matrix;
      given.road.value[i].set(hung[1], hung[5], hung[9], hung[13]);
      onScreen.multiplyMatrices(world.now, it.now);
      cover(it.box, given.area.value[i]);
    }
    given.depth.value = depths[k];
    given.pastDepth.value = depths[1 - k];
    given.past.value = history[1 - k].texture;
    if (fresh) {
      renderer.setRenderTarget(history[1 - k]);
      renderer.setClearAlpha(0);
      renderer.clear();
      renderer.setClearAlpha(1);
    }
    (open.value ? addLines : add)(history[k]);
    shown.value = history[k].texture;
    catchLight(bright);
    veil(glow);
    eye.value = eyes[1 - k].texture;
    pace.value = fresh ? 1 : 1 - Math.exp(-dt / 0.9);
    look(eyes[k]);
    eye.value = eyes[k].texture;
    (open.value ? finishLines : finish)(null);
    if (hot) finishHeat(null);
    fresh = false;
  }
  // the passes meet their targets once before the first picture.
  const prepare = (paint) => {
    const targets = [history[0], history[0], bright, glow, eyes[0], null, null, null];
    return Promise.all(materials.map((material, i) => paint(material, targets[i])));
  };
  return { target: drawn, prepare, resize, draw, forget };
}
