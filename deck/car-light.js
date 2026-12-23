import * as T from "./three.js";
import { light } from "./light.js";

// a car mirrors the place where it is. base is the point of the road below it, way the
// road ahead and rise away from the road. spot holds the metres along the lap, the metres
// from the middle, half the width of the road and its bend.
export function standing() {
  const place = { base: new T.Vector3(), way: new T.Vector3(), rise: new T.Vector3(), spot: new T.Vector4() };
  const uniforms = Object.fromEntries(Object.entries(place).map(([name, value]) => [name, { value }]));
  function stand(p, s, offset) {
    const sn = Math.sin(p.h), cs = Math.cos(p.h);
    place.base.set(p.x, p.y, p.z);
    place.way.set(sn, p.grade, -cs).normalize();
    place.rise.set(-p.grade * sn - p.bank * cs, 1, p.grade * cs - p.bank * sn).normalize();
    place.spot.set(s, offset, p.half, p.bend);
  }
  return { uniforms, stand };
}

const mirrors = `
  varying vec3 vPanel;
  uniform sampler2D roadside, stones;
  uniform vec3 base, way, rise;
  uniform vec4 spot;
  uniform float lap;

  // rough metal and plastic only see the sky above, a dark belt of trees and the road.
  vec3 about(vec3 ray, float rough, float solar) {
    vec3 road = .115 * (skyAbove + sunlight * sun.y * solar);
    return mix(road, skyLight(ray, rough), smoothstep(-rough, rough, ray.y - .12));
  }

  // a polished panel sees more. a ray that falls meets the road with its lines, its shade and
  // the shadow of the car. any other ray meets the strip of tools/roadside.mjs, which stands
  // 16 m to the sides and 9 m above the road and bends with it. the sky fills the gaps.
  vec3 around(vec3 world, vec3 ray) {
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
    float near = max(dot(ray, sun), 0.), bent = dot(fwidth(ray), fwidth(ray));
    float hard = 4000. / (1. + 1000. * bent);
    vec3 glare = vec3(1., .9, .75) * (.01 * hard * pow(near, hard) + .6 * pow(near, 24.)) * sunReach(world, p.y);
    vec3 far = mix(skyLight(ray) * (1. + exp(-7. * max(ray.y, 0.))) + glare, beside.rgb, beside.a);

    float fall = p.y / max(-r.y, .004);
    vec2 hit = p.xz + r.xz * fall;
    float x = abs(spot.y + hit.x);
    vec2 shade = hit + .55 * vec2(dot(sun, side), dot(sun, way)) / max(.2, dot(sun, rise));
    float open = max(smoothstep(.7, 1.15, abs(shade.x)), smoothstep(1.8, 2.5, abs(shade.y)));
    vec3 ground = mix(vec3(.115, .111, .106), vec3(.06, .09, .025), smoothstep(-.2, .2, x - spot.z - .5));
    ground = mix(ground, vec3(.6), smoothstep(.2, .08, abs(x - spot.z + .12)));
    ground *= ambient(rise) + sunlight * max(0., dot(sun, rise)) * open * sunReach(world + ray * min(fall, 90.));
    ground = mix(ground, beside.rgb, smoothstep(8., 20., x));
    float edge = max(.004, fwidth(r.y));
    return mix(far, ground, smoothstep(edge, -edge, r.y));
  }
`;

// the sun, the sky and the place take over from the picture that three would mirror.
const lights = `
  float solar = sunReach(vAirWorld, vPanel.y);
  reflectedLight.directDiffuse *= solar;
  reflectedLight.directSpecular *= solar;
  vec3 look = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix);
  radiance += about(look, material.roughness, solar);
  #ifdef USE_CLEARCOAT
    clearcoatSpecularDirect *= solar;
    look = inverseTransformDirection(reflect(-geometryViewDir, geometryClearcoatNormal), viewMatrix);
    clearcoatRadiance += around(vAirWorld, look);
  #endif
`;

// dark and grey paint carries small metal flakes that lean every way, a strong light colour
// is solid. from far away the picture of the flakes fades to its mean, so they never flicker.
// dust dulls the lower third of the body.
const flakes = `
  #include <normal_fragment_maps>
  vec3 facet = abs(cross(dFdx(vPanel), dFdy(vPanel)));
  vec2 skin = facet.y > max(facet.x, facet.z) ? vPanel.xz : facet.x > facet.z ? vPanel.zy : vPanel.xy;
  normal = normalize(normal + vec3(texture2D(stones, skin * 9.).rg * 2. - 1., 0.) * .3);
  float dust = smoothstep(.62, .12, vPanel.y) * (.35 + .7 * texture2D(stones, skin * .6, 2.).b);
  diffuseColor.rgb = mix(pow(diffuseColor.rgb, vec3(1.2)), vec3(.15, .14, .128), .3 * dust);
  metalnessFactor *= (1. - dust) * smoothstep(.9, .5, max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b));
  roughnessFactor = mix(roughnessFactor, .8, dust);
`;

// the flakes send their colour back like a soft mirror, and the coat lies over them. it
// mirrors less on solid paint, which would turn pale.
const layers = `
  material.specularColor = mix(vec3(.04), min(diffuseColor.rgb * 2.5, vec3(.9)), metalnessFactor);
  material.clearcoat *= 1. - .8 * dust;
  material.clearcoatF0 = vec3(.08 + .2 * metalnessFactor);
  material.clearcoatF90 = .8;
  #include <lights_fragment_begin>
`;

export function circuitLight() {
  const shared = { ...light, roadside: { value: null }, stones: { value: null }, lap: { value: 1 } };
  const installed = new WeakSet();
  function bind(track, texture) {
    shared.roadside.value = texture(track.key + "-side");
    shared.stones.value = texture("stones");
    shared.lap.value = track.length;
  }
  function coat({ material }, place) {
    if (!material?.isMeshStandardMaterial || installed.has(material)) return;
    installed.add(material);
    const paint = material.name === "Paint";
    const before = material.onBeforeCompile;
    const key = material.customProgramCacheKey() + "-circuit-light" + (paint ? "-paint" : "");
    material.customProgramCacheKey = () => key;
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      Object.assign(shader.uniforms, shared, place);
      shader.vertexShader =
        "varying vec3 vPanel;\n" +
        shader.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\nvPanel = transformed;");
      let text = shader.fragmentShader
        .replace("#include <fog_pars_fragment>", "#include <fog_pars_fragment>" + mirrors)
        .replace("#include <lights_fragment_maps>", lights);
      if (paint) {
        text = text
          .replace("#include <normal_fragment_maps>", flakes)
          .replace("#include <lights_fragment_begin>", layers);
      }
      shader.fragmentShader = text;
    };
    if (material.clearcoat > 0) {
      material.clearcoat = 1;
      material.clearcoatRoughness = 0.02;
    }
    if (paint) {
      material.metalness = 0.6;
      material.roughness = 0.4;
    }
    material.needsUpdate = true;
  }
  return { bind, coat };
}
