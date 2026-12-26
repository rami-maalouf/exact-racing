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

// the samples for each pixel, along one side of the picture. the frames add up to the rest.
const part = 0.72;

// how the frames add up: the number of frames that count when the camera
// stands and when it moves, how much one sample covers, how little samples differ
// that count as alike, and how far the past may lie outside of what they show.
const film = { memory: 6, moving: 3, narrow: 4, alike: 0.1, slack: 1.6, rest: 0.12, sharp: 0.42 };

// how many things that move the picture follows. a phone has room for little more, and a car behind the first seven is so
// small that it can go with the world.
const most = 8;
const tiles = [16, 9];

// light of any strength between zero and one, so that one very bright sample
// cannot outweigh its neighbours. its root fits ten bits without steps.
const squeeze = `
  float peak(vec3 c) { return max(c.r, max(c.g, c.b)); }
  vec3 tame(vec3 c) { c = clamp(c, 0., 400.); return c / (1. + peak(c)); }
  vec3 free(vec3 c) { return c / max(1. - peak(c), .002); }
  float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))) - .5; }`;

// the screen in tiles: the first and the last car that can cover a tile, and how
// near something must be to lie on one of them. most of the picture never looks
// for a car. all corners of a tile carry the same numbers.
const near = `
  uniform vec4 area[${most}];
  uniform float close[${most}];
  uniform int bodies;
  varying vec3 some;
  void carry() {
    int cell = gl_VertexID / 6;
    vec2 size = 2. / vec2(${tiles}), low = vec2(cell % ${tiles[0]}, ${tiles[1] - 1} - cell / ${tiles[0]}) * size - 1., high = low + size;
    some = vec3(bodies, 0, 2);
    for (int i = 0; i < bodies; i++)
      if (all(greaterThan(high, area[i].xy)) && all(lessThan(low, area[i].zw)))
        some = vec3(min(some.x, float(i)), i + 1, min(some.z, close[i]));
  }`;

// where a point on the screen was in the last frame.
const follow = `
  uniform sampler2D depth;
  uniform vec4 frame, road[${most}];
  uniform mat4 back, seatBack, toWheel, wheelBack, toBody[${most}], fromBody[${most}];
  uniform vec3 low[${most}], high[${most}];
  uniform vec4 rim;
  uniform float seat;
  varying vec3 some;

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
  // inside the box of a car, and above the road that it stands on. close to the road only the mark
  // of the shadow under the car tells the road from the foot of a tyre.
  bool within(int i, vec3 p, ivec2 pixel) {
    if (any(lessThan(p, low[i])) || any(greaterThan(p, high[i]))) return false;
    float above = dot(road[i], vec4(p, 1.));
    return above > .04 || (above > -.02 && abs(texelFetch(light, pixel, 0).a - 1.) < .002);
  }
  vec4 before(vec2 xy, float n, ivec2 pixel) {
    mine = n > 1. - seat;
    vec4 clip = vec4(xy, clipDepth(mine ? (n - 1. + seat) / seat : n / (1. - seat)), 1.);
    if (mine) {
      // the steering wheel turns in the seat and takes the hands along. a sleeve ends at an elbow that rests.
      vec4 p = toWheel * clip;
      p /= p.w;
      bool held = p.z > rim.z && all(lessThan(abs(p.xy), p.z < rim.w ? rim.xy : vec2(300.)));
      return mix(seatBack * clip, wheelBack * clip, held ? 1. - clamp((p.z - rim.w) / 200., 0., 1.) : 0.);
    }
    if (n > some.z) {
      for (int i = int(some.x + .5); i < int(some.y + .5); i++) {
        vec4 p = toBody[i] * clip;
        p /= p.w;
        if (!within(i, p.xyz, pixel)) continue;
        onCar = true;
        mine = i == 0;
        return fromBody[i] * p;
      }
    }
    return back * clip;
  }`;

// open: the part of the way since the last frame that the shutter sees.
const streak = `
  uniform vec4 area[${most}];
  uniform int bodies;
  uniform float open;
  // a sample of the seat or of the car that you follow.
  bool rides(ivec2 p) {
    vec2 xy = (vec2(p) + .5 - frame.zw) / frame.xy * 2. - 1.;
    bool beside = bodies < 1 || any(lessThan(xy, area[0].xy)) || any(greaterThan(xy, area[0].zw));
    if (beside && seat <= 0.) return false;
    float n = nearness(texelFetch(depth, p, 0).r);
    if (beside || n > 1. - seat) return n > 1. - seat;
    vec4 b = toBody[0] * vec4(xy, clipDepth(n / (1. - seat)), 1.);
    return within(0, b.xyz / b.w, p);
  }

  // while the shutter is open the eye moves on, and a point draws a line through the samples.
  // the four pixels of a square begin at four places, and the last pass adds them up. what
  // travels with the eye stays sharp and must not run into the line.
  vec3 streak(vec2 here, vec2 way, vec2 uv) {
    ivec2 edge = ivec2(frame.xy) - 1;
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
  uniform vec4 pastFrame, whole;
  uniform float memory, moving, narrow, alike, slack, rest, turn;
  varying vec2 at;
  ${squeeze}
  ${follow}

  // brightness first, and then two colours.
  vec3 split(vec3 c) { return vec3(dot(c, vec3(.25, .5, .25)), c.r - c.b, c.g - .5 * (c.r + c.b)); }
  vec3 join(vec3 c) { float t = c.x - .5 * c.z; return vec3(t + .5 * c.y, t + c.z, t - .5 * c.y); }
  float widest(vec3 v) { return max(v.x, max(v.y, v.z)); }
  // a car that you follow hardly moves on the screen. from the seat its bonnet goes with every nod of
  // the head, and what the pillar covered a moment ago must not stay on it. way: pixels since the last frame.
  float stays(vec2 way) { return max(1. - dot(way, way), 0.); }

  // the last picture through a sharp filter, so that moving it does not blur it.
  // its corners count little, and the middle takes their part.
  vec4 remember(vec2 uv) {
    vec2 p = uv * whole.xy - .5, f = fract(p), g = 1. - f, c = (p - f + .5) * whole.zw;
    vec2 a = -.5 * f * g * g, e = -.5 * g * f * f, m = 1. - a - e;
    vec2 s = c - whole.zw, t = c + 2. * whole.zw, o = c + f * (.5 + f * (2. - 1.5 * f)) / m * whole.zw;
    vec4 middle = textureLod(past, o, 0.);
    vec3 sum = middle.rgb * (m.x * m.y + (a.x + e.x) * (a.y + e.y))
      + textureLod(past, vec2(o.x, s.y), 0.).rgb * (m.x * a.y)
      + textureLod(past, vec2(s.x, o.y), 0.).rgb * (a.x * m.y)
      + textureLod(past, vec2(t.x, o.y), 0.).rgb * (e.x * m.y)
      + textureLod(past, vec2(o.x, t.y), 0.).rgb * (m.x * e.y);
    sum = max(sum, 0.);
    return vec4(sum * sum, middle.a);
  }

  ${lines ? streak : ""}

  void main() {
    vec2 here = at * frame.xy + frame.zw;
    ivec2 mid = clamp(ivec2(here), ivec2(1), ivec2(frame.xy) - 2);
    // follow the nearest thing around the pixel, so that its edge moves with it.
    float near = nearness(texelFetch(depth, mid, 0).r);
    vec4 round = vec4(
      nearness(texelFetchOffset(depth, mid, 0, ivec2(1, 1)).r), nearness(texelFetchOffset(depth, mid, 0, ivec2(-1, -1)).r),
      nearness(texelFetchOffset(depth, mid, 0, ivec2(1, -1)).r), nearness(texelFetchOffset(depth, mid, 0, ivec2(-1, 1)).r));
    float behind = min(near, min(min(round.x, round.y), min(round.z, round.w)));
    near = max(near, max(max(round.x, round.y), max(round.z, round.w)));
    vec4 was = before(at * 2. - 1., near, mid);
    vec2 uv = was.w > 0. ? was.xy / was.w * .5 + .5 : vec2(-1.);
    bool valid = was.w > 0. && all(greaterThan(uv, vec2(0.))) && all(lessThan(uv, vec2(1.)));
    float noise = grain(gl_FragCoord.xy + 5.588238 * turn) / 1023.;
    ${
      lines
        ? `
    vec2 line = was.w > 0. && near > 0. && !mine ? (at - uv) * open * frame.xy : vec2(0.);
    float span = length(line);
    if (span > 1.2) {
      // no count of frames: a line leaves no past where it was.
      vec3 c = streak(here, line * min(1., .05 * frame.y / span), uv);
      gl_FragColor = vec4(sqrt(c) + noise, 0.);
      return;
    }`
        : ""
    }

    // what something nearer covered in the last frame has no past. a slope is
    // nearer at one side of the pixel than at the other.
    bool disoccluded = false;
    if (valid) {
      float z = was.z / was.w, expected = clipDepth(0.) > .5 ? (1. - z) * .5 : z;
      ivec2 q = clamp(ivec2(uv * pastFrame.xy + pastFrame.zw), ivec2(0), ivec2(pastFrame.xy) - 1);
      // the seat and the world have a part of the range each. an arm is near only by the measure of the seat.
      vec3 there = vec3(nearness(texelFetch(pastDepth, q, 0).r), near, behind);
      there = near > 1. - seat ? max(there - 1. + seat, 0.) / seat : there / (1. - seat);
      if (there.x * there.y > expected * (3.02 * there.y - 2. * there.z) + 2e-6 * there.y) disoccluded = true;
    }

    vec4 a = texelFetch(light, mid, 0);
    vec4 b = texelFetchOffset(light, mid, 0, ivec2(1, 0)), c = texelFetchOffset(light, mid, 0, ivec2(-1, 0));
    vec4 d = texelFetchOffset(light, mid, 0, ivec2(0, 1)), e = texelFetchOffset(light, mid, 0, ivec2(0, -1));
    vec4 least = min(a, min(min(b, c), min(d, e))), top = max(a, max(max(b, c), max(d, e)));
    vec2 off = here - vec2(mid) - .5;

    // where the samples are alike, as in the sky and on the road, the past can
    // hardly be wrong. one read of it is enough. only a fine line on the car that
    // you follow may lie between them.
    float lit = peak(top.rgb);
    if (peak(top.rgb - least.rgb) < alike * lit && least.a > .99 && top.a < 1.01) {
      vec3 now = tame(a.rgb + .5 * (off.x * (b.rgb - c.rgb) + off.y * (d.rgb - e.rgb)));
      float kept = 0.;
      if (valid && !disoccluded) {
        vec4 old = textureLod(past, uv, 0.);
        vec2 way = (uv - at) * whole.xy;
        kept = min(old.a * memory, mix(memory, moving, min(4. * dot(way, way), 1.)));
        float share = 1. / (1. + lit), more = mine && onCar ? rest * stays(way) : 0.;
        vec3 lo = max(least.rgb * share - more, vec3(0.));
        vec3 hi = min(top.rgb * share + more, vec3(.998));
        now = mix(now, clamp(old.rgb * old.rgb, lo, hi), kept / (kept + 1.));
      }
      gl_FragColor = vec4(sqrt(max(now, 0.)) + noise, min(ceil(3. * (kept + 1.) / memory - .2) / 3., 1.));
      return;
    }

    // a pixel lies between its own sample and one at each side.
    vec3 a1 = split(tame(a.rgb)), b1 = split(tame(b.rgb)), c1 = split(tame(c.rgb)), d1 = split(tame(d.rgb)), e1 = split(tame(e.rgb));
    vec2 side = abs(2. * off);
    side *= side * side;
    vec3 colour = (a1 + side.x * (off.x > 0. ? b1 : c1) + side.y * (off.y > 0. ? d1 : e1)) / (1. + side.x + side.y);
    vec3 mean = .2 * (a1 + b1 + c1 + d1 + e1);
    vec3 spread = max(.2 * (a1 * a1 + b1 * b1 + c1 * c1 + d1 * d1 + e1 * e1) - mean * mean, 0.);
    float trust = exp(-narrow * dot(off, off)), still = least.a, kept = 0.;
    vec3 old = colour;
    if (valid) {
      vec4 found = remember(uv);
      vec2 way = (uv - at) * whole.xy;
      kept = disoccluded ? 0. : min(found.a * memory, mix(memory, moving, min(4. * dot(way, way), 1.))) * still;
      old = split(found.rgb);
      // the edge of the shadow of a car goes along with the car, and not with the
      // road. its past is the same place on the screen.
      float shade = clamp(12. * (top.a - max(still, 1.)), 0., 1.);
      if (shade > 0.) {
        vec4 same = texelFetch(past, ivec2(gl_FragCoord.xy), 0);
        old = mix(old, split(same.rgb * same.rgb), shade);
        kept = mix(kept, same.a * memory * min(still, 1.), shade);
      }
      // keep only what the samples around the pixel allow. far is the square of how
      // often the past goes over that. a pixel between two samples waits for a better
      // one. where the past is wrong, or something thin like smoke moves in front, all
      // pixels take the new light alike, or the grid of the samples shows.
      old -= mean;
      float far = widest(old * old / (spread * slack * slack + 1e-5));
      trust = mix(trust, 1., clamp(max(.4 * far - .4, 4. - 4. * still), 0., 1.));
      // the past of a car may differ more, so that a fine line stays between the samples that hit it.
      if (onCar) {
        vec3 room = sqrt(spread) * slack + rest * stays(way);
        far = widest(old * old / (room * room));
      }
      old = mean + old * min(1., inversesqrt(far + 1e-9));
    }
    float weight = kept + trust;
    vec3 sum = sqrt(max(join(mix(old, colour, trust / weight)), 0.));
    // the number of frames has four steps. count up, or it would never pass the first one.
    // a stone or a spark leaves no past where it was.
    gl_FragColor = vec4(sum + noise, still < .35 ? 0. : min(ceil(3. * weight / memory - .2) / 3., 1.));
  }`;

// the eye gets used to the light. it goes a third of the way from what it saw in
// the last picture back to the usual light of the place, and a third of a stop at
// most. the alpha of the two small pictures below carries how far it has come.
const adapt = `
  uniform sampler2D glow;
  uniform float usual;
  uniform vec2 pace;
  varying float eye;
  void carry() {
    float level = 0.;
    for (int i = 0; i < 32; i++) {
      vec2 p = vec2(.25, .4) + vec2(.5, .35) * (vec2(i % 8, i / 8) + .5) / vec2(8., 4.);
      level += sqrt(dot(textureLod(glow, p, 0.).rgb, vec3(.2126, .7152, .0722))) / 32.;
    }
    float want = clamp((usual - 2. * log2(level + .02)) * .35, -.35, .35);
    eye = dot(pace, vec2(textureLod(glow, vec2(.5), 0.).a - .5, want)) + .5;
  }`;

// bright light spreads in the lens and in the eye: first the average of four by
// four pixels, then one wide veil from its smaller and smaller copies.
const spill = `
  uniform sampler2D picture;
  varying float eye;
  varying vec2 at;
  ${squeeze}
  void main() {
    vec2 step = 1. / vec2(textureSize(picture, 0));
    vec3 sum = vec3(0.);
    for (int i = 0; i < 4; i++) {
      vec3 c = textureLod(picture, at + (vec2(i & 1, i >> 1) * 2. - 1.) * step, 0.).rgb;
      sum += min(free(c * c), 16.);
    }
    gl_FragColor = vec4(sum * .25, eye);
  }`;
const spread = `
  uniform sampler2D bright;
  varying vec2 at;
  // four reads between the texels give a smooth curve in place of squares.
  vec4 soft(float lod) {
    ivec2 base = textureSize(bright, 0);
    float level = min(lod, floor(log2(float(max(1, max(base.x, base.y))))));
    vec2 size = max(vec2(1.), vec2(textureSize(bright, int(level))));
    vec2 p = at * size - .5, c = floor(p), f = p - c, g = 1. - f;
    vec2 a = g * g * g / 6., d = f * f * f / 6., b = 2. / 3. - .5 * f * f * (2. - f), e = 1. - a - b - d;
    vec2 low = a + b, high = e + d;
    vec4 o = vec4(c - .5 + b / low, c + 1.5 + d / high) / size.xyxy;
    return (textureLod(bright, o.xy, level) * low.x + textureLod(bright, o.zy, level) * high.x) * low.y
      + (textureLod(bright, o.xw, level) * low.x + textureLod(bright, o.zw, level) * high.x) * high.y;
  }
  void main() {
    gl_FragColor = .32 * soft(1.) + .26 * soft(2.) + .2 * soft(3.) + .13 * soft(4.) + .09 * soft(5.);
  }`;

// the whole picture has one exposure, so the corners of the triangle read it.
const expose = `
  uniform sampler2D glow;
  uniform float exposure;
  varying float gain;
  void carry() { gain = exposure * exp2(textureLod(glow, vec2(.5), 0.).a - .5); }`;

// give the edges back what the moving samples soften, but never more than the pixels around them have.
// each of the two reads is the middle of four pixels.
const sharpen = `
      vec3 e = textureLod(picture, at + .5 * whole.zw, 0.).rgb, w = textureLod(picture, at - .5 * whole.zw, 0.).rgb;
      c = clamp(c + (2. * c - e - w) * sharp, min(c, min(e, w)), max(c, max(e, w)));`;
// the lines of an open shutter stay soft: the four pixels of a square began them at four places.
const soften = `
    if (found.a > .1) {${sharpen}
    } else {
      // one read between the four adds them up. beside other things only the lines count.
      vec4 square = textureLod(picture, (vec2(p) + 1.) * whole.zw, 0.);
      if (square.a < .01) c = square.rgb;
      else {
        float parts = 1.;
        for (int i = 1; i < 4; i++) {
          vec4 part = texelFetch(picture, min(p + ivec2(i & 1, i >> 1), end), 0);
          if (part.a < .1) c += part.rgb, parts++;
        }
        c /= parts;
      }
    }`;
// hot air looks a little beside the pixel.
const shimmer = `
    vec2 aside = swim(at);
    if (aside == vec2(0.)) discard;
    c = textureLod(picture, at + aside, 0.).rgb;`;
const develop = (touch, more = "") => `
  uniform sampler2D picture, glow;
  uniform vec4 whole;
  uniform float sharp;
  varying float gain;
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
  const grid = new T.PlaneGeometry(2, 2, ...tiles).toNonIndexed();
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
      renderer.autoClear = shape !== haze.shape;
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
  let depths = [];

  const turn = { value: 0 },
    shown = { value: null },
    pace = { value: new T.Vector2() },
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
    toWheel: { value: new T.Matrix4() },
    wheelBack: { value: new T.Matrix4() },
    // half the width and height of the steering wheel, then its back and its front.
    rim: { value: new T.Vector4() },
    toBody: list(() => new T.Matrix4()),
    fromBody: list(() => new T.Matrix4()),
    low: list(() => new T.Vector3()),
    high: list(() => new T.Vector3()),
    area: list(() => new T.Vector4()),
    road: list(() => new T.Vector4()),
    close: list(() => 0),
    bodies: { value: 0 },
    whole: { value: new T.Vector4() },
    seat: { value: 0 },
    turn,
  };
  for (const [name, value] of Object.entries(film)) given[name] = { value };
  const add = pass(given, gather(false), near, grid),
    addLines = pass({ ...given, open }, gather(true), near, grid),
    catchLight = pass(
      { picture: shown, glow: { value: glow.texture }, pace, usual: light.usual },
      spill,
      adapt,
    ),
    veil = pass({ bright: { value: bright.texture } }, spread),
    print = {
      picture: shown,
      glow: { value: glow.texture },
      exposure: light.exposure,
      sharp: given.sharp,
      whole: given.whole,
    },
    finish = pass(print, develop(sharpen), expose),
    finishLines = pass(print, develop(soften), expose),
    finishHeat = pass({ ...print, ...haze.uniforms }, develop(shimmer, haze.shader), expose, haze.shape);

  // the lens and the place of the camera turn a point into a place on the
  // screen, in this frame and in the last one.
  const lens = () => ({ now: new T.Matrix4(), last: new T.Matrix4(), inverse: new T.Matrix4() });
  const world = lens(),
    seat = lens();
  // the last picture says nothing about the next one after a cut. the eye takes
  // the usual light for the first picture and is used to the new place in the second one.
  let fresh = true,
    used = false;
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
  function boxOf(body, car = true) {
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
      if (car) {
        box.expandByScalar(0.03);
        // the wheels are not in the body, but they travel with it. they end on the road.
        box.min.y = -0.3;
      }
      boxes.set(body, { box, now: body.matrixWorld.clone(), last: new T.Matrix4() });
    }
    return boxes.get(body);
  }
  function move(it, body) {
    it.last.copy(fresh ? body.matrixWorld : it.now);
    it.now.copy(body.matrixWorld);
  }
  // the rectangle around a box, or the whole screen when it reaches the eye. it
  // answers how near the far side of the box is.
  function cover(min, max, area) {
    let far = 1,
      ahead = false,
      behind = false;
    area.set(1, 1, -1, -1);
    for (let i = 0; i < 8; i++) {
      corner
        .set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z, 1)
        .applyMatrix4(onScreen);
      if (corner.w < 0.1) {
        behind = true;
        continue;
      }
      ahead = true;
      const x = corner.x / corner.w,
        y = corner.y / corner.w,
        z = corner.z / corner.w;
      far = Math.min(far, reversed ? z : (1 - z) / 2);
      area.set(Math.min(area.x, x), Math.min(area.y, y), Math.max(area.z, x), Math.max(area.w, y));
    }
    if (!ahead) {
      area.set(2, 2, -2, -2);
      return 2;
    }
    if (behind) area.set(-1, -1, 1, 1);
    return far;
  }

  function resize(width, height) {
    drawn.setSize(Math.round(width * part), Math.round(height * part));
    for (const target of history) target.setSize(width, height);
    given.whole.value.set(width, height, 1 / width, 1 / height);
    bright.setSize(Math.ceil(width / 4), Math.ceil(height / 4));
    glow.setSize(Math.ceil(width / 8), Math.ceil(height / 8));
    for (const depth of depths) depth.dispose();
    depths = [
      new T.DepthTexture(drawn.width, drawn.height, reversed ? T.FloatType : T.UnsignedIntType),
      new T.DepthTexture(drawn.width, drawn.height, reversed ? T.FloatType : T.UnsignedIntType),
    ];
    drawn.depthTexture = depths[0];
    forget();
  }

  // the glow, and what the eye is used to. it belongs to the last picture, so the
  // chip can make it while it sorts the triangles of the next one. only after a cut
  // it waits for the new picture.
  function shine(dt) {
    const stay = used && !fresh ? Math.exp(-dt / 0.9) : 0;
    pace.value.set(stay, fresh ? 0 : 1 - stay);
    catchLight(bright);
    veil(glow);
  }

  // paint draws the world through the camera, and the seat in front of it. a
  // share below one draws fewer samples for the same picture.
  function draw(paint, camera, view, moving, share, dt) {
    open.value = fresh || dt <= 0 ? 0 : shutter.value / dt;
    const width = Math.round(drawn.width * share),
      height = Math.round(drawn.height * share);
    const k = ++turn.value & 1,
      x = shift((turn.value % 16) + 1, 2),
      y = shift((turn.value % 16) + 1, 3);
    const { elements } = camera.projectionMatrix;
    camera.updateMatrixWorld();
    aim(world, camera);
    const hot = haze.look(camera);
    given.pastFrame.value.copy(given.frame.value);
    given.frame.value.set(width, height, x, y);
    // textures stay as sharp as they are with one sample for each pixel.
    light.lodShift.value = Math.log2(part * share) - 0.2;

    elements[8] -= (2 * x) / width;
    elements[9] -= (2 * y) / height;
    drawn.depthTexture = depths[k];
    drawn.viewport.set(0, 0, width, height);
    drawn.scissor.set(0, 0, width, height);
    if (!fresh) shine(dt);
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
      const { wheel } = view.userData,
        it = boxOf(wheel, false),
        { min, max } = it.box;
      move(it, wheel);
      given.toWheel.value.copy(it.now).invert().multiply(seat.inverse);
      given.wheelBack.value.multiplyMatrices(seat.last, it.last).multiply(given.toWheel.value);
      given.rim.value.set(Math.max(max.x, -min.x) + 4, Math.max(max.y, -min.y) + 4, min.z - 4, max.z + 4);
    }
    given.seat.value = view ? seatDepth : 0;
    given.bodies.value = Math.min(most, moving.length);
    for (let i = 0; i < given.bodies.value; i++) {
      const it = boxOf(moving[i]);
      move(it, moving[i]);
      given.toBody.value[i].copy(it.now).invert().multiply(world.inverse);
      given.fromBody.value[i].multiplyMatrices(world.last, it.last);
      // each body hangs under a root that stands on the road.
      const { elements: hung } = moving[i].matrix;
      given.road.value[i].set(hung[1], hung[5], hung[9], hung[13]);
      onScreen.multiplyMatrices(world.now, it.now);
      // a pixel beside a car may follow a sample on it, up to two samples away.
      const beside = (4 * Math.max(0, onScreen.elements[15])) / (elements[5] * height);
      const low = given.low.value[i].copy(it.box.min).subScalar(beside),
        high = given.high.value[i].copy(it.box.max).addScalar(beside);
      given.close.value[i] = cover(low, high, given.area.value[i]) * (1 - given.seat.value) * 0.999;
    }
    // the others keep their last place, for the picture in which they come near.
    for (const body of moving.slice(most)) move(boxOf(body), body);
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
    if (fresh) shine(dt);
    (open.value ? finishLines : finish)(null);
    if (hot) finishHeat(null);
    used = !fresh;
    fresh = false;
  }
  // the passes meet their targets once before the first picture.
  const prepare = (paint) => {
    const targets = [history[0], history[0], bright, glow, null, null, null];
    return Promise.all(materials.map((material, i) => paint(material, targets[i])));
  };
  return { target: drawn, prepare, resize, draw, forget };
}
