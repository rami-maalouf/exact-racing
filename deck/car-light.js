import * as T from "./three.js";
import { light } from "./light.js";

// a car mirrors the place where it is. base is the point of the road below it, way the
// road ahead and rise away from the road. spot holds the metres along the lap, the metres
// from the middle, half the width of the road and its bend. the axles throw up the dirt.
export function standing(axles) {
  const place = { base: new T.Vector3(), way: new T.Vector3(), rise: new T.Vector3(), spot: new T.Vector4() };
  const uniforms = Object.fromEntries(Object.entries(place).map(([name, value]) => [name, { value }]));
  function stand(p, s, offset) {
    const sn = Math.sin(p.h), cs = Math.cos(p.h);
    place.base.set(p.x, p.y, p.z);
    place.way.set(sn, p.grade, -cs).normalize();
    place.rise.set(-p.grade * sn - p.bank * cs, 1, p.grade * cs - p.bank * sn).normalize();
    place.spot.set(s, offset, p.half, p.bend);
  }
  return { uniforms: { ...uniforms, axles: { value: axles } }, stand };
}

const mirrors = `
  varying vec3 vPanel, vAway;
  varying vec2 vInside;
  uniform sampler2D roadside, stones, walls;
  uniform vec4 traits;
  uniform vec3 lensAt, lensSize;
  uniform vec2 axles;
  uniform float heat;
  uniform vec3 base, way, rise;
  uniform vec4 spot;
  uniform float lap;
  // the share of the light that gets into gaps, wheel wells and grilles, how turned metal
  // bends its mirror, and the glow of a hot brake.
  float open = 1.;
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
    float edge = max(.004, fwidth(r.y)), falls = smoothstep(edge, -edge, r.y);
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
    ground = mix(ground, vec3(.6), smoothstep(.2, .08, abs(x - spot.z + .12)));
    ground *= ambient(rise) + sunlight * max(0., dot(sun, rise)) * open * sunReach(world + ray * min(fall, 90.));
    ground = mix(ground, beside.rgb, smoothstep(8., 20., x));
    return mix(far, ground, falls);
  }
`;

// the sun, the sky and the place take over from the picture that three would mirror.
const lights = `
  float solar = open * sunReach(vAirWorld, mix(vPanel.y, .3, traits.z));
  reflectedLight.directDiffuse *= solar;
  reflectedLight.directSpecular *= solar;
  irradiance *= open;
  // the sun outshines a glowing brake.
  totalEmissiveRadiance += glow * (1. - .7 * solar);
  vec3 look = inverseTransformDirection(reflect(-geometryViewDir, normalize(geometryNormal + bent)), viewMatrix);
  radiance += open * about(look, material.roughness, solar);
  #ifdef USE_CLEARCOAT
    clearcoatSpecularDirect *= solar;
    look = inverseTransformDirection(reflect(-geometryViewDir, geometryClearcoatNormal), viewMatrix);
    clearcoatRadiance += open * around(vAirWorld, look, solar);
  #else
    // clear glass stands over the lamps.
    float glass = max(traits.w, smoothstep(1., .93, length((vec3(abs(vPanel.x), vPanel.yz) - lensAt) / lensSize)));
    if (glass > 0.) {
      vec3 dome = traits.w > 0. ? geometryNormal : normalize(vAway);
      float edge = .06 + .8 * pow(1. - saturate(dot(dome, geometryViewDir)), 5.);
      look = inverseTransformDirection(reflect(-geometryViewDir, dome), viewMatrix);
      totalEmissiveRadiance += glass * edge * around(vAirWorld, look, solar);
    }
  #endif
`;

// dark and grey paint carries small metal flakes that lean every way, a strong light colour
// is solid. from far away the picture of the flakes fades to its mean, so they never flicker.
// dust dulls the lower third of the body, most of all behind the wheels. carbon shows its
// twill, where each tow of 4 mm runs over two others and then under two.
const skin = `
  #include <normal_fragment_maps>
  vec3 facet = abs(cross(dFdx(vPanel), dFdy(vPanel)));
  vec2 skin = facet.y > max(facet.x, facet.z) ? vPanel.xz : facet.x > facet.z ? vPanel.zy : vPanel.xy;
  vec2 behind = smoothstep(.55, .1, abs(vPanel.z - axles + .6));
  float dust = smoothstep(.62, .12, vPanel.y) * (.35 + .7 * texture(stones, skin * .6, 2.).b);
  dust = min(1., dust * (1. + 1.4 * max(behind.x, behind.y)));
  if (traits.x > 0.) {
    vec2 tow = skin / .004, bow = fract(tow) - .5;
    float seen = 1. - smoothstep(.2, .7, max(length(dFdx(tow)), length(dFdy(tow))));
    float over = step(2., mod(floor(tow.x) - floor(tow.y), 4.));
    normal = normalize(normal + vec3(bow * vec2(over, 1. - over), 0.) * seen);
    diffuseColor.rgb = (diffuseColor.rgb + .012) * (1. + seen * (1.4 * over - .7));
  } else {
    open = smoothstep(.12, .75, vColor.g);
    normal = normalize(normal + vec3(texture2D(stones, skin * 9.).rg * 2. - 1., 0.) * .3);
    diffuseColor.rgb = pow(diffuseColor.rgb, vec3(1.2));
    metalnessFactor *= smoothstep(.9, .5, max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b));
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.15, .14, .128), .3 * dust);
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
  material.clearcoatF0 = vec3(.04 + .24 * metalnessFactor * (1. - traits.x));
  material.clearcoatF90 = .8;
`;

// the brake and the barrel lie deep behind the spokes, and turned metal draws its mirror
// into a wedge. a disc that has done its work glows, a dull red near 500 degrees and orange
// at 850. the rear lamps are rows of small lights two centimetres behind their glass.
const parts = `
  #include <emissivemap_fragment>
  if (traits.z > 0.) {
    float r = length(vPanel.yz), warm = smoothstep(470., 980., heat), depth = traits.y - vPanel.x;
    float disc = step(.001, traits.y) * step(.105, r) * step(r, .205) * step(.055, depth) * step(depth, .085);
    open = 1. - .92 * max(vInside.y, step(.001, traits.y) * smoothstep(.02, .12, depth));
    if (disc + vInside.y > 0.) {
      vec3 groove = normalize(cross(normal, vAway)), eye = normalize(vViewPosition);
      bent = 2. * normalize(eye - groove * dot(eye, groove));
    }
    glow = max(disc, vInside.x) * warm * vec3(.36, .012 + .1 * warm, .002 + .012 * warm);
  }
  if (traits.w > 0.) {
    vec3 eye = normalize(cameraPosition - vAirWorld);
    vec2 slide = vec2(-dot(eye, cross(way, rise)), dot(eye, rise)) / max(.25, abs(dot(eye, way)));
    vec2 cell = (vPanel.xy - .02 * slide) / .021, from = fract(cell) - .5;
    float seen = 1. - smoothstep(.3, .9, max(length(dFdx(cell)), length(dFdy(cell))));
    totalEmissiveRadiance *= mix(1., .2 + 1.7 * exp(-6.5 * dot(from, from)), seen);
  }
`;

// the name on the side wall in worn white letters. it reads the same way on both sides of
// the car, and a tyre that turns fast shows a pale band.
const wall = `
  #include <roughnessmap_fragment>
  {
    vec2 at = vec2(2. * vMapUv.y, (.965 - vMapUv.x) / .075), dx = dFdx(vMapUv), dy = dFdy(vMapUv);
    at.x *= sign(dx.x * dy.y - dx.y * dy.x);
    float ink = texture(walls, at, 9. * smear).r * smoothstep(0., .1, at.y) * smoothstep(1., .9, at.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.4, .39, .37), ink * (1. - .5 * smear));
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

export function circuitLight() {
  // the letters on the tyres are painted when the first shader needs them.
  const walls = { value: null };
  const shared = { ...light, walls, roadside: { value: null }, stones: { value: null }, lap: { value: 1 } };
  const installed = new WeakSet();
  function bind(track, texture) {
    shared.roadside.value = texture(track.key + "-side");
    shared.stones.value = texture("stones");
    shared.lap.value = track.length;
  }
  // paint and carbon share one shader and all other parts another one. traits tells them
  // apart: carbon, where the face of a rim stands, a part of a wheel, and a rear lamp. heat
  // is the brake disc of this wheel, and lens the middle and the size of the left headlamp.
  function coat({ material, geometry }, place, { heat, lens = [[0, 0, 0], [0.001, 0.001, 0.001]] } = {}) {
    if (!material?.isMeshStandardMaterial || installed.has(material)) return;
    installed.add(material);
    const { name } = material;
    const carbon = name === "Wing" || name === "Blade", paint = name === "Paint" || carbon;
    const own = {
      traits: {
        value: new T.Vector4(
          +carbon,
          name === "Rim" ? geometry.boundingBox.max.x : 0,
          heat ? 1 : 0,
          name === "Brakelight" ? 1 : 0,
        ),
      },
      heat: heat ?? { value: 0 },
      lensAt: { value: new T.Vector3(...lens[0]) },
      lensSize: { value: new T.Vector3(...lens[1]) },
    };
    const before = material.onBeforeCompile;
    const key = material.customProgramCacheKey() + "-circuit-light" + (paint ? "-paint" : "");
    material.customProgramCacheKey = () => key;
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      walls.value ??= lettering();
      Object.assign(shader.uniforms, shared, place, own);
      shader.vertexShader =
        "varying vec3 vPanel, vAway;\nvarying vec2 vInside;\nattribute vec2 inside;\nuniform vec4 traits;\nuniform vec3 lensAt, lensSize;\n" +
        shader.vertexShader.replace(
          "#include <project_vertex>",
          `#include <project_vertex>
          vPanel = transformed;
          vInside = inside;
          // away from the axle of a wheel, or out of the middle of the nearest lamp.
          vec3 twin = vec3(sign(position.x), 1., 1.);
          vec3 dome = twin * ((position * twin - lensAt) / lensSize + vec3(.3, .45, 1.2));
          vAway = normalMatrix * (traits.z > 0. ? vec3(0., position.yz) : dome);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <fog_pars_fragment>", "#include <fog_pars_fragment>" + mirrors)
        .replace("#include <lights_fragment_maps>", lights)
        .replace(...(paint ? ["#include <normal_fragment_maps>", skin] : ["#include <emissivemap_fragment>", parts]))
        .replace("#include <lights_physical_fragment>", paint ? layers : "#include <lights_physical_fragment>");
      if (name === "Rubber") shader.fragmentShader = shader.fragmentShader.replace("#include <roughnessmap_fragment>", wall);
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
