import * as T from "../three.js";

// grass. the survey knows the green of a place, and a lawn from tools/flora/lawn.py brings
// the blades. the land and the strip beside the road share them, so no eye sees the change.
T.ShaderChunk.turf = `
  uniform sampler2D lawn;
  #ifdef AURELIA
    vec3 meadow(vec2 p) { return vec3(.3, .38, .09); }
  #elif defined(VEGAS)
    vec3 meadow(vec2 p) { return vec3(.3, .26, .2); }
  #else
    uniform sampler2D near;
    uniform vec4 nearBox;
    vec3 meadow(vec2 p) { return texture2D(near, (p - nearBox.xy) * nearBox.zw).rgb; }
  #endif

  // blades and their clumps, then soft patches of some metres. their mean is one.
  vec3 blades(vec2 p, vec2 dx, vec2 dy) {
    const mat2 turn = mat2(.8, .6, -.6, .8) / 13.;
    float sharp = exp2(lodShift) * .8, level = 5.3 + lodShift + .5 * log2(max(dot(dx, dx), dot(dy, dy)));
    vec3 fine = textureGrad(lawn, p * .8, dx * sharp, dy * sharp).rgb * 4.;
    return fine * (.2 + 3.2 * textureLod(lawn, turn * p, max(4., level)).g);
  }

  // low over the ground the eye meets the tips and not the gaps between them, and
  // towards the sun the light comes through the blades.
  vec3 sward(vec3 colour, vec3 world) {
    vec3 way = normalize(world - cameraPosition);
    float low = 1. - abs(way.y), against = max(0., dot(way.xz, sun.xz) / length(sun.xz));
    return colour * (1. + low * low * mix(vec3(.25), vec3(.75, .6, .1), against * against));
  }`;

export function turf(texture, land) {
  const uniforms = { lawn: { value: texture("lawn") } };
  if (!land) return uniforms;
  const { near, pictures } = land,
    { width, height } = pictures.near.image;
  uniforms.near = { value: pictures.near };
  uniforms.nearBox = { value: new T.Vector4(near[0], near[1], 1 / width / near[2], 1 / height / near[2]) };
  return uniforms;
}
