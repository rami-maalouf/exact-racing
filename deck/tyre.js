import * as T from "./three.js";

// rubber that carries weight. the road presses each tyre flat under its own load, the
// side walls give way beside that place, and a tread that turns fast is only a band.
export function tyre(rubber, procedural = true) {
  const material = rubber.clone();
  // the sine and cosine of the spin, the height of the axle and the lean of the road.
  const stand = { value: new T.Vector4(0, 1, 1, 0) };
  const smear = { value: 0 };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { stand, smear });
    shader.vertexShader =
      "uniform vec4 stand;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        {
          // work in the frame of the upright, then turn back with the wheel.
          mat2 turn = mat2(stand.y, stand.x, -stand.x, stand.y);
          vec2 p = turn * transformed.yz;
          float road = -stand.z - stand.w * transformed.x;
          float press = max(0., length(p) + road);
          transformed.x *= 1. + 3. * press * (1. - smoothstep(0., .11, p.x - road));
          // the tread curls up at both ends of the place where it lies on the road.
          float over = p.x - road;
          p.x = road + .5 * (over + sqrt(over * over + 2.6e-4));
          transformed.yz = p * turn;
        }`,
      );
    if (procedural) {
      shader.fragmentShader =
        "uniform float smear;\n" +
        shader.fragmentShader
          .replace(
            "#include <map_fragment>",
            `vec4 tread = texture2D(map, vMapUv);
            diffuseColor.rgb *= mix(tread.rgb, tread.aaa, smear);`,
          )
          .replace(
            "#include <roughnessmap_fragment>",
            `#include <roughnessmap_fragment>
            #ifdef USE_ROUGHNESSMAP
              roughnessFactor = mix(roughnessFactor, roughness * tread.a, smear);
            #endif`,
          );
    }
  };
  material.customProgramCacheKey = () => (procedural ? "tyre" : "tyre-film");
  return {
    material,
    // way is what the tread travels while the eye collects one picture, in metres.
    set(spin, axle, lean, way) {
      stand.value.set(Math.sin(spin), Math.cos(spin), axle, lean);
      smear.value = T.MathUtils.smoothstep(Math.abs(way), 0.02, 0.09);
    },
  };
}
