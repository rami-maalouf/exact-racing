import * as T from "./three.js";
import { light } from "./light.js";
import { grit } from "./surface.js";
import { front, span } from "./whirl.js";

// a car mirrors the place where it is. base is the point of the road below it, way the
// road ahead and rise away from the road. spot holds the metres along the lap, the metres
// from the middle, half the width of the road and its bend. the axles throw up the dirt,
// and after two laps a car has most of it. hull is the box that its body fills: half the
// width, the height of the fenders and half the length.
export function standing(axles, hull) {
  const place = { base: new T.Vector3(), way: new T.Vector3(), rise: new T.Vector3(), spot: new T.Vector4() };
  const uniforms = Object.fromEntries(Object.entries(place).map(([name, value]) => [name, { value }]));
  const grime = { value: 0 };
  function stand(p, s, offset) {
    const sn = Math.sin(p.h), cs = Math.cos(p.h);
    place.base.set(p.x, p.y, p.z);
    place.way.set(sn, p.grade, -cs).normalize();
    place.rise.set(-p.grade * sn - p.bank * cs, 1, p.grade * cs - p.bank * sn).normalize();
    place.spot.set(s, offset, p.half, p.bend);
    grime.value = 1 - Math.exp(-Math.max(0, s) / 4000);
  }
  return { uniforms: { ...uniforms, grime, axles: { value: axles }, hull: { value: hull } }, stand };
}

// what every corner of a part knows. spray settles low on the car, behind the wheels and
// most of all on its back. the body keeps the sun from the parts inside and behind it: that
// is the way of the sun ray through the box of the hull.
const knows = `
  varying vec3 vPanel, vAway;
  varying vec2 vInside;
  varying float vDirt, vSunny;
  attribute vec2 inside;
  uniform vec4 traits;
  uniform vec3 lensAt, lensSize, base, way, rise, hull, sun;
  uniform vec2 axles;
  uniform float grime;
`;
const corner = `
  #include <project_vertex>
  vPanel = transformed;
  vInside = inside;
  // away from the axle of a wheel, or out of the middle of the nearest lamp.
  vec3 twin = vec3(sign(position.x), 1., 1.);
  vec3 dome = twin * ((position * twin - lensAt) / lensSize + vec3(.3, .45, 1.2));
  vAway = normalMatrix * (traits.z > 0. ? vec3(0., position.yz) : dome);

  vec2 spray = 1. - smoothstep(vec2(.1), vec2(.6), abs(position.z - axles + .6));
  float low = 1. - smoothstep(.15, .8, position.y), back = max(0., -normal.z) * (1. - smoothstep(.4, 1.3, position.y));
  vDirt = grime * (traits.z > 0. ? .5 : min(1., low * (.25 + max(spray.x, spray.y)) + .8 * back));

  vec3 side = cross(way, rise), at = (modelMatrix * vec4(transformed, 1.)).xyz - base;
  vec3 beam = vec3(dot(sun, side), dot(sun, rise), dot(sun, way));
  vec3 walls = (sign(beam) * hull - vec3(dot(at, side), dot(at, rise), dot(at, way))) / beam;
  vSunny = 1. - smoothstep(.05, .4, min(min(walls.x, walls.y), walls.z));
`;

// the way of the eye and of the sun in the space of the part itself. a wheel turns, so its part has a space of its own.
const inward = `
  mat3 home = transpose(mat3(modelMatrix));
  vEye = home * ((modelMatrix * vec4(transformed, 1.)).xyz - cameraPosition);
  vBeam = home * sun;
`;

const mirrors = `
  varying vec3 vPanel, vAway;
  varying vec2 vInside;
  varying float vDirt, vSunny;
  uniform sampler2D roadside, stones, walls;
  uniform vec4 traits;
  uniform mat4 linesA, linesB;
  uniform vec3 lensAt, lensSize;
  uniform float heat;
  uniform vec3 base, way, rise;
  uniform vec4 spot;
  uniform float lap;
  // the share of the light that gets into gaps, wheel wells and grilles, the share that gets
  // through the clouds, how turned metal bends its mirror, and the glow of a hot brake.
  float open = 1., cloud = 1.;
  // the share of the sun that comes between the spokes of a wheel.
  float between = 1.;
  vec3 bent = vec3(0.), glow = vec3(0.);

  // rough metal and plastic only see the sky above, a dark belt of trees and the road.
  vec3 about(vec3 ray, float rough, float solar) {
    vec3 road = .115 * (skyAbove + sunlight * sun.y * solar);
    return mix(road, skyLight(ray, rough), smoothstep(-rough, rough, ray.y - .12));
  }

  // a polished panel sees more. a ray that falls meets the road with its lines, its shade and
  // the shadow of the car. any other ray meets the strip of tools/roadside.mjs, which stands
  // 16 m to the sides and 9 m above the road and bends with it. the sky fills the gaps.
  // solar is the sun that reaches the panel itself.
  vec3 around(vec3 world, vec3 ray, float solar) {
    vec3 side = cross(way, rise), at = world - base;
    vec3 r = vec3(dot(ray, side), dot(ray, rise), dot(ray, way));
    vec3 p = vec3(dot(at, side), max(.03, dot(at, rise)), dot(at, way));

    vec2 wall = vec2(r.x, max(r.y, 0.));
    float reach = 1. / (length(wall / vec2(16., 9.)) + .004);
    float ahead = p.z + r.z * reach;
    wall = wall * reach + vec2(p.x - .5 * spot.w * ahead * ahead, 0.);
    float climb = .5 * sqrt(wall.y / (abs(wall.x) + wall.y + .01));
    vec2 texel = vec2(ahead * 2., (wall.x < 0. ? climb : 1. - climb) * 128.);
    float s = mod(spot.x + ahead, lap), row = floor(s / 2040.);
    vec2 size = vec2(textureSize(roadside, 0));
    vec2 uv = vec2((s - row * 2040.) * 2. + 8., row * 128. + clamp(texel.y, .5, 127.5)) / size;
    vec4 beside = textureGrad(roadside, uv, clamp(dFdx(texel), -16., 16.) / size, clamp(dFdy(texel), -16., 16.) / size);
    float hard = 4000. / (1. + 1000. * dot(fwidth(ray), fwidth(ray)));
    float edge = max(.004, fwidth(r.y)), falls = 1. - smoothstep(-edge, edge, r.y);
    vec3 far = beside.rgb;
    if (falls < 1. && beside.a < .99) {
      float near = max(dot(ray, sun), 0.);
      vec3 glare = vec3(1., .9, .75) * (.01 * hard * pow(near, hard) + .6 * pow(near, 24.)) * solar;
      far = mix(skyLight(ray) * (1. + exp(-7. * max(ray.y, 0.))) + glare, beside.rgb, beside.a);
    }
    if (falls == 0.) return far;

    float fall = p.y / max(-r.y, .004);
    vec2 hit = p.xz + r.xz * fall;
    float x = abs(spot.y + hit.x);
    vec2 shade = hit + .55 * vec2(dot(sun, side), dot(sun, way)) / max(.2, dot(sun, rise));
    float open = max(smoothstep(.7, 1.15, abs(shade.x)), smoothstep(1.8, 2.5, abs(shade.y)));
    vec3 ground = mix(vec3(.115, .111, .106), vec3(.06, .09, .025), smoothstep(-.2, .2, x - spot.z - .5));
    ground = mix(ground, vec3(.6), 1. - smoothstep(.08, .2, abs(x - spot.z + .12)));
    ground *= ambient(rise) + sunlight * max(0., dot(sun, rise)) * open * cloud * shadeReach(world + ray * min(fall, 90.), 0.);
    ground = mix(ground, beside.rgb, smoothstep(8., 20., x));
    return mix(far, ground, falls);
  }
`;

// the inside of a headlamp behind its clear glass: a dark bowl with fine ribs, and balls of glass in bright rings.
// p is a place on the front and ray the way of the eye, both in the space of the car.
const lamp = `
  varying vec3 vEye, vBeam;
  uniform sampler2D spokes;
  uniform vec4 ballA, ballB, pad;

  // a surface leans by its rise to the next pixel on the right and to the next one above, in metres.
  vec3 leaning(vec3 n, vec2 up) {
    vec3 across = dFdx(-vViewPosition), above = dFdy(-vViewPosition), a = cross(above, n), b = cross(n, across);
    float size = dot(across, a);
    return normalize(abs(size) * n - sign(size) * (up.x * a + up.y * b));
  }

  vec3 within(vec3 p, vec3 ray, float solar) {
    vec3 twin = vec3(p.x < 0. ? -1. : 1., 1., 1.), axis = normalize(vec3(.3, .45, 1.2));
    mat3 world = mat3(-twin.x * cross(way, rise), rise, way);
    p *= twin;
    ray *= twin;
    vec3 q = (p - lensAt) / lensSize, d = ray / lensSize, tint = vec3(.09, .095, .105);
    float a = dot(d, d), b = dot(q, d), far = (sqrt(max(0., b * b - a * (dot(q, q) - 1.))) - b) / a;
    vec3 end = q + d * far, n = -normalize(end / lensSize);
    float rib = end.x * lensSize.x / .007;
    n.x += .5 * (1. - smoothstep(.2, .6, fwidth(rib))) * cos(6.2832 * rib);
    n = normalize(n);
    for (int i = 0; i < 2; ++i) {
      vec4 ball = i < 1 ? ballA : ballB;
      if (ball.w == 0.) continue;
      vec3 to = ball.xyz - p;
      float along = dot(to, ray);
      vec3 beside = (ray * along - to) / ball.w;
      float off = length(beside), pixel = fwidth(off);
      if (off > 1.3) continue;
      // a ball of glass turns the light from above to its foot, and mirrors a little more at its edge.
      vec3 skin = normalize(beside - ray * sqrt(max(0., 1. - off * off))), look = world * reflect(ray, skin);
      float edge = .05 + .8 * pow(1. - saturate(-dot(skin, ray)), 4.);
      vec3 inside = vec3(.01, .014, .03) + .3 * skyAbove * smoothstep(.1, .95, -beside.y) * (1. - smoothstep(.8, 1., off));
      vec3 glass = inside * (1. - edge) + edge * about(look, .05, solar);
      // the ring around it is round metal.
      vec3 round = normalize(beside / off * (off - 1.15) / .16 - ray * .7);
      vec3 ring = .55 * about(world * reflect(ray, round), .2, solar);
      return mix(glass, ring, smoothstep(1. - pixel, 1. + pixel, off));
    }
    vec3 look = reflect(ray, n);
    float out_ = smoothstep(-.1, .6, dot(look, axis)), glint = pow(saturate(dot(look, vBeam * twin)), 40.);
    return tint * out_ * (about(world * look, .3, solar) + 2.5 * glint * solar * sunlight);
  }
`;

// the sun, the sky and the place take over from the picture that three would mirror.
const lights = `
  float seen = open * between * vSunny * shadeReach(vAirWorld, mix(vPanel.y, .3, traits.z));
  reflectedLight.directDiffuse *= seen;
  reflectedLight.directSpecular *= seen;
  // the direct light has crossed the clouds already.
  cloud = directLight.color.r / directionalLight.color.r;
  float solar = seen * cloud;
  irradiance *= open;
  // the sun outshines a glowing brake.
  totalEmissiveRadiance += glow * (1. - .7 * solar);
  vec3 look = inverseTransformDirection(reflect(-geometryViewDir, normalize(geometryNormal + bent)), viewMatrix);
  radiance += open * about(look, material.roughness, solar);
  #ifdef USE_CLEARCOAT
    clearcoatSpecularDirect *= seen;
    look = inverseTransformDirection(reflect(-geometryViewDir, geometryClearcoatNormal), viewMatrix);
    clearcoatRadiance += open * around(vAirWorld, look, solar);
  #else
    // clear glass stands over the lamps.
    float glass = max(traits.w, vInside.x * (1. - traits.z));
    if (glass > 0.) {
      vec3 dome = traits.w > 0. ? geometryNormal : normalize(vAway);
      if (traits.w == 0. || traits.w < 0. && length(vec2(abs(vPanel.x), vPanel.y) - ballA.xy) < ballA.w) {
        reflectedLight.directDiffuse *= 0.;
        reflectedLight.directSpecular *= 0.;
        irradiance *= 0.;
        radiance *= 0.;
        totalEmissiveRadiance = within(vPanel, normalize(vEye), solar);
      }
      float edge = .06 + .8 * pow(1. - saturate(dot(dome, geometryViewDir)), 5.);
      look = inverseTransformDirection(reflect(-geometryViewDir, dome), viewMatrix);
      totalEmissiveRadiance += glass * edge * around(vAirWorld, look, solar);
    }
  #endif
`;

// dark and grey paint carries small metal flakes that lean every way, a strong light colour
// is solid. from more than some metres away nobody sees the single flakes.
// dust dulls the coat. carbon shows its twill, where each tow of 4 mm runs over two others
// and then under two.
const skin = `
  #include <normal_fragment_maps>
  vec3 facet = abs(cross(dFdx(vPanel), dFdy(vPanel)));
  vec2 skin = facet.y > max(facet.x, facet.z) ? vPanel.xz : facet.x > facet.z ? vPanel.zy : vPanel.xy;
  vec2 ax = dFdx(skin), ay = dFdy(skin);
  float pixel = max(length(ax), length(ay)), dust = 0.;
  if (vDirt > .01) {
    float blotch = sin(skin.x * 9. + 2. * sin(skin.y * 7.)) * sin(skin.y * 11. + 1.7 * sin(skin.x * 5.));
    dust = vDirt * (.6 + .3 * blotch + textureGrad(stones, skin * .6, ax * 2.4, ay * 2.4).b);
    dust = min(1., dust * dust * 1.3);
  }
  if (traits.x > 0.) {
    vec2 tow = skin / .004, bow = fract(tow) - .5;
    float seen = 1. - smoothstep(.2, .7, pixel / .004);
    float over = step(2., mod(floor(tow.x) - floor(tow.y), 4.));
    normal = normalize(normal + vec3(bow * vec2(over, 1. - over), 0.) * seen);
    diffuseColor.rgb = (diffuseColor.rgb + .012) * (1. + seen * (1.4 * over - .7));
  } else {
    open = smoothstep(.12, .75, vColor.g);
    float fine = 1. - smoothstep(.002, .004, pixel);
    if (fine > 0.) normal = normalize(normal + vec3(textureGrad(stones, skin * 9., ax * 9., ay * 9.).rg * 2. - 1., 0.) * .3 * fine);
    diffuseColor.rgb = .8 * pow(diffuseColor.rgb, vec3(1.2));
    metalnessFactor *= 1. - smoothstep(.4, .5, max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b));
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.13, .115, .1), .85 * dust);
  metalnessFactor *= 1. - dust;
  roughnessFactor = mix(roughnessFactor, .8, dust);
`;

// the flakes send their colour back like a soft mirror, and the coat lies over them. solid
// paint under a coat has no mirror of its own.
const layers = `
  #include <lights_physical_fragment>
  material.specularColor = min(diffuseColor.rgb * 2.5, vec3(.9)) * metalnessFactor;
  material.specularF90 = metalnessFactor;
  material.clearcoat *= 1. - .8 * dust;
  // clear lacquer mirrors a little straight on and much at a flat angle, over any colour.
  material.clearcoatF0 = vec3(.045);
  material.clearcoatF90 = .8;
`;

// the brake and the barrel lie deep behind the spokes, and turned metal draws its mirror
// into a wedge. a disc that has done its work glows, a dull red near 500 degrees and orange
// at 850. a rear lamp is a line of small lights two centimetres behind dark red glass, and
// only the brake lights all of it, with the lamp above the others.
const parts = `
  #include <emissivemap_fragment>
  float dust = .4 * vDirt;
  // black parts are the holes of the car: pipes, grilles and gaps. under a roof less than half of the light is left.
  #ifdef USE_COLOR
    if (traits.x > 0.) open = traits.x < 1. ? traits.x : smoothstep(.005, .01, vColor.r);
  #endif
  if (traits.z > 0.) {
    float r = length(vPanel.yz), warm = smoothstep(470., 980., heat), depth = abs(traits.y) - vPanel.x;
    float size = r / max(.01, pad.x), disc = step(.001, traits.y) * step(.605, size) * step(size, 1.18) * step(.055, depth) * step(depth, .085);
    // the pads keep the disc clean.
    dust *= 1. - disc;
    open = 1. - .92 * max(vInside.y, step(.001, abs(traits.y)) * smoothstep(.02, .12, depth));
    if (disc + vInside.y > 0.) {
      vec3 groove = normalize(cross(normal, vAway)), eye = normalize(vViewPosition);
      bent = 2. * normalize(eye - groove * dot(eye, groove));
    }
    glow = max(disc, vInside.x) * warm * vec3(.36, .012 + .1 * warm, .002 + .012 * warm);
    if (traits.y != 0.) {
      // the spokes stand before the brake: the sun comes only between them, and so does the light of the sky.
      vec2 at = vPanel.yz / lensAt.x, right = dFdx(at), above = dFdy(at);
      float behind = smoothstep(.03, .05, depth), pixel = max(length(right), length(above)) * lensAt.x;
      if (behind > 0.) {
        vec2 from = at + vBeam.yz * (depth - .02) / (max(.12, vBeam.x) * lensAt.x);
        float shade = traits.y > 0. ? texture(spokes, .5 + .5 * from).r : textureLod(spokes, .5 + .5 * at, 6.).r;
        between = 1. - behind * max(shade, smoothstep(.97, 1.03, length(from)));
        open *= 1. - .55 * behind * textureLod(spokes, .5 + .5 * at, 5.).r;
      } else {
        // the edge of a spoke is round over four millimetres.
        vec2 e = vec2(.004 / lensAt.x, 0.);
        vec2 slope = vec2(texture(spokes, .5 + .5 * (at + e.xy), 1.5).r - texture(spokes, .5 + .5 * (at - e.xy), 1.5).r,
                          texture(spokes, .5 + .5 * (at + e.yx), 1.5).r - texture(spokes, .5 + .5 * (at - e.yx), 1.5).r);
        normal = leaning(normal, .5 * lensAt.x * vec2(dot(slope, right), dot(slope, above)));
      }
      if (disc > 0.) {
        // four rows of drilled holes on a swirl, and the fine marks of the pads.
        float row = clamp(floor((size - .657) / .121), 0., 3.), turn = atan(vPanel.z, vPanel.y) / 6.2832;
        vec2 hole = vec2((fract(turn * 32. + .31 * row) - .5) * .19635 * r, (size - .7175 - .121 * row) * pad.x);
        float drilled = .0034 - length(hole), clear = 1. - smoothstep(.0015, .004, pixel);
        float marks = cos(6.2832 * r / .0016) * (1. - smoothstep(.0003, .0009, pixel));
        diffuseColor.rgb = vec3(.17 + .02 * marks);
        diffuseColor.rgb *= 1. - .93 * mix(.07, saturate(.5 + drilled / pixel), clear);
        diffuseColor.rgb += .2 * clear * saturate(1. - abs(drilled + .0008) / max(.0006, pixel)) * step(hole.y, 0.);
      }
      if (traits.y < 0.) {
        // a cast calliper: round at its ends, with a bridge over the disc and a cap on each piston.
        vec2 p = vec2(r - pad.x, r * (atan(vPanel.y, abs(vPanel.z)) - pad.z)), half_ = vec2(pad.y, pad.w * pad.x);
        vec2 q = p / half_, cap = vec2(length(p - vec2(0., .5 * half_.y)), length(p + vec2(0., .5 * half_.y)));
        float up = .016 * (1. - pow(q.x, 4.)) * (1. - pow(q.y, 6.));
        up += .003 * (1. - smoothstep(.010, .013, min(cap.x, cap.y))) - .004 * (1. - smoothstep(.003, .006, abs(p.y)));
        normal = leaning(normal, vec2(dFdx(up), dFdy(up)));
      }
    }
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.13, .115, .1), dust);
  roughnessFactor = mix(roughnessFactor, .8, dust);
  if (traits.w < 0.) {
    // a guide of light is frosted glass with a row of small lights behind it.
    float row = vPanel.x / .008, seen = 1. - smoothstep(.15, .5, fwidth(row));
    diffuseColor.rgb *= .2;
    totalEmissiveRadiance *= .85 + .4 * seen * cos(6.2832 * row);
  }
  if (traits.w > 0.) {
    vec3 eye = normalize(cameraPosition - vAirWorld);
    vec2 slide = vec2(-dot(eye, cross(way, rise)), dot(eye, rise)) / max(.25, abs(dot(eye, way)));
    vec2 at = vPanel.xy - .02 * slide;
    float pixel = max(length(dFdx(at)), length(dFdy(at))), off = 1., brake = step(1., emissive.r);
    at.x = abs(at.x);
    for (int i = 0; i < 6; ++i) {
      vec4 line = i < 4 ? linesA[i] : linesB[i - 4];
      vec2 along = line.zw - line.xy, from = at - line.xy;
      off = min(off, length(from - along * saturate(dot(from, along) / dot(along, along))));
    }
    float core = min(1., .006 / pixel) * saturate(.5 + (.003 - off) / pixel);
    core *= mix(1., .3 + 1.4 * pow(.5 + .5 * cos(at.x * 520.), 2.), 1. - smoothstep(.002, .006, pixel));
    totalEmissiveRadiance *= mix(step(off, .06) * (.1 + exp(-80. * off)), 1., brake);
    totalEmissiveRadiance += emissive.r * core * vec3(1.5, .45, .3);
  }
`;

// the name on the side wall in worn white letters. it reads the same way on both sides of
// the car, and a tyre that turns fast shows a pale band.
const wall = `
  #include <roughnessmap_fragment>
  {
    vec2 at = vec2(2. * vMapUv.y, (.965 - vMapUv.x) / .075), dx = dFdx(vMapUv), dy = dFdy(vMapUv);
    at.x *= sign(dx.x * dy.y - dx.y * dy.x);
    float ink = texture(walls, at, 9. * smear).r * smoothstep(0., .1, at.y) * (1. - smoothstep(.9, 1., at.y));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.4, .39, .37), ink * (1. - .5 * smear));
  }
`;

// the mould leaves fine rings beside the rim and below the tread.
const rings = `
  {
    float up = (.965 - vMapUv.x) / .075, ring = up * 11., seen = 1. - smoothstep(.2, .6, fwidth(ring));
    seen *= step(-.4, up) * (1. - smoothstep(.1, .2, up)) + smoothstep(.88, .95, up) * step(up, 1.4);
    normal = normalize(normal + .5 * seen * sin(6.2832 * ring) * normalize(vAway));
  }
`;

function lettering() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.font = "italic 900 50px Arial";
  ctx.letterSpacing = "14px";
  ctx.fillText("EXACT", 150, 50);
  ctx.font = "700 24px Arial";
  ctx.letterSpacing = "9px";
  ctx.fillText("SPORT", 560, 40);
  const map = new T.CanvasTexture(canvas);
  map.wrapS = T.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}

// the loose parts that stand in a headlamp get a one in the first number of inside. a part that leaves the box of the
// lamp, as the line of the bonnet does, is no part of it.
function glaze({ attributes: { position }, index }, [middle, size]) {
  const at = position.array, inside = new Float32Array(2 * position.count), up = new Map(), places = new Map(), leaves = new Set();
  const root = (i) => {
    while (up.get(i) !== i) i = up.get(i);
    return i;
  };
  for (let i = 0; i < position.count; i++) {
    const x = Math.abs(at[3 * i]) - middle[0], y = at[3 * i + 1] - middle[1], z = at[3 * i + 2] - middle[2];
    if (Math.abs(x) > 1.1 * size[0] || Math.abs(y) > 1.1 * size[1] || Math.abs(z) > 1.1 * size[2]) continue;
    const key = [at[3 * i], y, z].map((v) => Math.round(v * 1e4)).join();
    if (!places.has(key)) places.set(key, i);
    up.set(i, places.get(key));
  }
  for (let t = 0; t < index.count; t += 3) {
    const corners = [index.array[t], index.array[t + 1], index.array[t + 2]], here = corners.filter((i) => up.has(i)).map(root);
    for (const i of here) up.set(root(i), root(here[0]));
    if (here.length % 3) leaves.add(here[0]);
  }
  const gone = new Set([...leaves].map(root));
  for (const i of up.keys()) inside[2 * i] = gone.has(root(i)) ? 0 : 1;
  return new T.BufferAttribute(inside, 2);
}

// a path of corners as pieces from corner to corner. there is room for six, in the columns of two matrices.
function pieces(paths) {
  const all = paths.flatMap((path) => Array.from({ length: path.length / 2 - 1 }, (_, i) => path.slice(2 * i, 2 * i + 4)));
  return [0, 4].map((first) => ({
    value: new T.Matrix4().fromArray([0, 1, 2, 3].flatMap((i) => all[Math.min(first + i, all.length - 1)])),
  }));
}

export function circuitLight() {
  // the letters on the tyres are painted when the first shader needs them.
  const walls = { value: null };
  const shared = { ...light, walls, roadside: { value: null }, stones: grit, lap: { value: 1 } };
  const installed = new WeakSet();
  function bind(track, texture) {
    shared.roadside.value = texture(track.key + "-side");
    shared.lap.value = track.length;
  }
  // paint and carbon share one shader and all other parts another one. traits tells them apart: carbon, a part with
  // holes or a part under a roof, then where the face of a wheel stands (below zero for its calliper), a part of a
  // wheel, and a lamp at the back or in front (below zero). heat is the brake disc of this wheel, rim its metal, first
  // the metal of the first wheel, whose front all wheels share, and pads its calliper. lens is the middle and the size
  // of the left headlamp, balls are the lenses in it, and lines the paths of light in the left rear lamp. a tyre with a
  // name of its own is plain, and so is a car whose black parts are not holes.
  function coat({ material, geometry }, place, { heat, rim, first, pads, plain, lens = [[0, 0, 0], [0.001, 0.001, 0.001]], balls = [], lines = [[0, 0, 0, 0.001]] } = {}) {
    if (!material?.isMeshStandardMaterial || installed.has(material)) return;
    installed.add(material);
    const { name } = material, { x: face, y: lip } = rim?.geometry.boundingBox.max ?? {};
    const carbon = name === "Wing" || name === "Blade", paint = name === "Paint" || carbon;
    if (lens[0][0] && ["Trim", "Metal", "Headlight"].includes(name) && !geometry.attributes.inside)
      geometry.setAttribute("inside", glaze(geometry, lens));
    const [linesA, linesB] = pieces(lines);
    const cabin = lens[0][0] && (name === "Cockpit" || name === "Driver");
    const own = {
      traits: {
        value: new T.Vector4(
          cabin ? 0.4 : +(carbon || (!plain && (name === "Trim" || name === "Metal"))),
          name === "Rim" ? face : name === "Calliper" ? -face : 0,
          heat ? 1 : 0,
          name === "Brakelight" ? 1 : name === "Headlight" ? -1 : 0,
        ),
      },
      spokes: { value: null },
      pad: { value: pads ? span(pads.geometry) : new T.Vector4() },
      ballA: { value: new T.Vector4(...(balls[0] ?? [0, 0, 0, 0])) },
      ballB: { value: new T.Vector4(...(balls[1] ?? [0, 0, 0, 0])) },
      heat: heat ?? { value: 0 },
      lensAt: { value: rim ? new T.Vector3(lip, 0, 0) : new T.Vector3(...lens[0]) },
      lensSize: { value: new T.Vector3(...lens[1]) },
      linesA,
      linesB,
    };
    const before = material.onBeforeCompile;
    const key = material.customProgramCacheKey() + "-circuit-light" + (paint ? "-paint" : plain && name === "Rubber" ? "-plain" : "");
    material.customProgramCacheKey = () => key;
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      walls.value ??= lettering();
      if (rim) own.spokes.value = front(first);
      Object.assign(shader.uniforms, shared, place, own);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>" + knows + (paint ? "" : "varying vec3 vEye, vBeam;"))
        .replace("#include <project_vertex>", corner + (paint ? "vSunny = 1.;" : inward));
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <fog_pars_fragment>", "#include <fog_pars_fragment>" + mirrors + (paint ? "" : lamp))
        .replace("#include <lights_fragment_maps>", lights)
        .replace(...(paint ? ["#include <normal_fragment_maps>", skin] : ["#include <emissivemap_fragment>", parts]))
        .replace("#include <lights_physical_fragment>", paint ? layers : "#include <lights_physical_fragment>");
      if (name === "Rubber" && !plain)
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <roughnessmap_fragment>", wall)
          .replace("#include <emissivemap_fragment>", rings + "#include <emissivemap_fragment>");
    };
    if (material.clearcoat > 0 || carbon) {
      material.clearcoat = 1;
      material.clearcoatRoughness = 0.02;
    }
    if (name === "Paint") {
      material.metalness = 0.6;
      material.roughness = 0.4;
    }
    material.needsUpdate = true;
  }
  return { bind, coat };
}
