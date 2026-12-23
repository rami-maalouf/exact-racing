import * as T from "./three.js";
import { sun } from "./light.js";

// use the same projected light as the road. move the lookup down the sun ray
// from each raised panel so a gantry reaches the roof before the doors.
const project = `
  #include <project_vertex>
  vec3 panel = (modelMatrix * vec4(transformed, 1.)).xyz;
  vec2 ray = -trackSun.xz / trackSun.y;
  vShadow = (panel.xz + transformed.y * ray - trackAtlas.xy) * trackAtlas.zw;
`;
const reflect = `
  #include <lights_fragment_maps>
  float canopy = texture2D(trackShade, vShadow).r;
  float solar = smoothstep(.43, 1., canopy);
  reflectedLight.directDiffuse *= solar;
  reflectedLight.directSpecular *= solar;
  #ifdef USE_CLEARCOAT
    clearcoatSpecularDirect *= solar;
    // estimate the nearby roofline from the same mask, in the reflected
    // direction. keep distant hills and the sky from the circuit panorama.
    vec3 ray = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix);
    vec2 reach = ray.xz * trackAtlas.zw;
    float nearby = texture2D(trackShade, vShadow + reach * 6.).r;
    float distant = texture2D(trackShade, vShadow + reach * 16.).r;
    float openSky = smoothstep(.38, .98, mix(nearby, distant, .36));
    openSky = mix(openSky, canopy, smoothstep(.24, .88, ray.y));
    float above = smoothstep(-.15, .11, ray.y);
    vec3 mirror = mix(vec3(.074,.073,.069) * (.60 + .4*solar),
      clearcoatRadiance * mix(vec3(.30,.39,.51), vec3(1.40), openSky), above);
    clearcoatRadiance = mix(clearcoatRadiance, mirror, .83);
  #endif
`;

export function circuitLight() {
  const uniforms = {
    trackSun: { value: sun },
    trackShade: { value: null },
    trackAtlas: { value: new T.Vector4() },
  };
  const installed = new WeakSet();
  function bind({ shade, atlas }) {
    uniforms.trackShade.value = shade;
    uniforms.trackAtlas.value = atlas;
  }
  function coat({ material }) {
    if (!material?.isMeshStandardMaterial) return;
    // each rig resets the shared glass. occlude the later driving aids
    // after drawing the view through the windows on every car.
    if (material.name === "Glass") material.depthWrite = true;
    if (installed.has(material)) return;
    installed.add(material);
    const before = material.onBeforeCompile;
    const key = material.customProgramCacheKey() + "-circuit-light";
    material.customProgramCacheKey = () => key;
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      const shared = "uniform vec4 trackAtlas; varying vec2 vShadow;\n";
      shader.vertexShader =
        shared +
        "uniform vec3 trackSun;\n" +
        shader.vertexShader.replace("#include <project_vertex>", project);
      shader.fragmentShader =
        shared +
        "uniform sampler2D trackShade;\n" +
        shader.fragmentShader.replace("#include <lights_fragment_maps>", reflect);
    };
    if (material.clearcoat > 0) {
      material.clearcoat = 1;
      material.clearcoatRoughness = material.name === "Glass" ? 0.05 : 0.083;
    }
    material.needsUpdate = true;
  }
  return { bind, coat, uniforms };
}
