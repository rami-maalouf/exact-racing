import * as T from "./three.js";

// one hour of one day for each circuit. light is linear, and one is a white
// matte surface that faces the sun. distances are in metres.
const hours = {
  // late afternoon. the sun stands behind the driver up raidillon and beside them on kemmel.
  spa: {
    bearing: 248,
    height: 36,
    haze: [0.0003, 0.00036, 0.00044],
    floor: 370,
    depth: 1100,
    cool: [0.23, 0.31, 0.425],
    warm: [0.3, 0.25, 0.19],
  },
  // two hours past noon. the climb to turn three and the peaks behind it face the sun.
  spielberg: {
    bearing: 218,
    height: 48,
    haze: [0.00009, 0.00011, 0.00014],
    floor: 670,
    depth: 1500,
    cool: [0.27, 0.36, 0.48],
    warm: [0.3, 0.25, 0.19],
  },
  // evening, with the sun low over the open sea and never ahead on the main straight.
  aurelia: {
    bearing: 243,
    height: 16,
    haze: [0.00009, 0.00011, 0.00014],
    floor: 0,
    depth: 900,
    cool: [0.36, 0.45, 0.52],
    warm: [0.42, 0.29, 0.15],
  },
};

// towards the sun. it changes in place before a circuit is built, because the
// circuit projects its shadows along it.
export const sun = new T.Vector3();

// every material of the world reads these same objects, so a new hour reaches
// all of them at once.
export const light = {
  sun: { value: sun },
  sunlight: { value: new T.Vector3(0.987, 0.812, 0.622) },
  sunShade: { value: null },
  sunAtlas: { value: new T.Vector4() },
  skyAbove: { value: new T.Vector3(0.249, 0.324, 0.415) },
  skyBelow: { value: new T.Vector3(0.188, 0.15, 0.108) },
  skyPicture: { value: null },
  skyHills: { value: 0 },
  airHaze: { value: new T.Vector3() },
  airCool: { value: new T.Vector3() },
  airWarm: { value: new T.Vector3() },
  airLayer: { value: new T.Vector2() },
  lodShift: { value: 0 },
};

T.ShaderChunk.light = `
  uniform vec3 sun, sunlight, skyAbove, skyBelow, airHaze, airCool, airWarm;
  uniform sampler2D skyPicture, sunShade;
  uniform vec4 sunAtlas;
  uniform vec2 airLayer;
  uniform float skyHills;
  #ifdef gl_FragDepthEXT
    uniform float lodShift;
    #undef texture2D
    #define texture2D(map, uv) texture(map, uv, lodShift)
  #endif

  // the sky along a ray, without the disc of the sun.
  vec3 skyLight(vec3 ray, float roughness) {
    // a clear evening over the sea, until the coast gets its own picture of the sky.
    if (skyHills < .5) {
      float up = max(0., ray.y), near = max(dot(ray, sun), 0.);
      float toward = .5 + .5 * dot(normalize(ray.xz + 1e-5), normalize(sun.xz));
      vec3 low = mix(vec3(.60, .58, .57), vec3(1.02, .74, .45), pow(toward, 3.));
      vec3 c = mix(low, vec3(.17, .29, .47), 1. - exp(-up * 4.2));
      return c + vec3(1., .66, .34) * (.32 * pow(near, 7.) + .3 * pow(near, 60. / (1. + 40. * roughness)));
    }
    float y = max(0., ray.y);
    float v = mix(.533 + asin(ray.y) * .375, .651 + asin(y) * .24, skyHills);
    vec2 uv = vec2(.205 - atan(ray.z, ray.x) / 6.283185, clamp(v * 2. - 1., .018, .992));
    vec3 photo = textureLod(skyPicture, uv, roughness * 9.).rgb * vec3(1.05, 1., .94);
    vec3 warmth = vec3(1., .71, .40) * pow(max(dot(ray, sun), 0.), 5.);
    return mix(photo, vec3(.82, .81, .77), .085 * exp(-y * 5.)) + .14 * warmth;
  }
  vec3 skyLight(vec3 ray) { return skyLight(ray, 0.); }

  // what a white matte surface sends back from the sky and the ground around it.
  vec3 ambient(vec3 normal) { return mix(skyBelow, skyAbove, .5 + .5 * normal.y); }

  // the share of the sun that the clouds let through.
  float cloudReach(vec3 world) { return 1.; }

  // the share of the sun that reaches a point on the ground, or a point that
  // stands above it. that one looks down the sun ray to its shade.
  float sunReach(vec3 world, float height) {
    vec2 ground = world.xz - sun.xz * height / sun.y;
    float seen = texture2D(sunShade, (ground - sunAtlas.xy) * sunAtlas.zw).r;
    return smoothstep(.42, 1., seen) * cloudReach(world);
  }
  float sunReach(vec3 world) { return sunReach(world, 0.); }

  // the air between the eye and a point thins with height. it takes a part of
  // the light and adds its own, blue away from the sun and warm towards it.
  struct Air { vec3 through, added; };
  Air airTo(vec3 world) {
    vec3 way = world - cameraPosition;
    float far = max(length(way), .001);
    float rise = way.y * airLayer.y;
    float thick = abs(rise) > .001 ? (1. - exp(-rise)) / rise : 1.;
    thick *= exp((airLayer.x - cameraPosition.y) * airLayer.y);
    vec3 through = exp(-airHaze * far * thick);
    float towards = pow(max(0., dot(way, sun) / far), 6.);
    return Air(through, (1. - through) * (airCool + airWarm * towards));
  }
  vec3 air(vec3 colour, vec3 world) {
    Air a = airTo(world);
    return colour * a.through + a.added;
  }`;

// built-in materials get the same air. it mixes into the linear light, before
// three changes that light to display colours.
T.ShaderChunk.fog_pars_vertex = `
  #ifdef USE_FOG
    varying vec3 vAirWorld;
  #endif`;
T.ShaderChunk.fog_vertex = `
  #ifdef USE_FOG
    vAirWorld = mvPosition.xyz * mat3(viewMatrix) + cameraPosition;
  #endif`;
T.ShaderChunk.fog_pars_fragment = `
  #ifdef USE_FOG
    #include <light>
    varying vec3 vAirWorld;
  #endif`;
T.ShaderChunk.fog_fragment = "";
T.ShaderChunk.opaque_fragment += `
  #ifdef USE_FOG
    gl_FragColor.rgb = air(gl_FragColor.rgb, vAirWorld);
  #endif`;
// a material with a hook of its own has to add the shared uniforms itself.
T.Material.prototype.onBeforeCompile = (shader) => Object.assign(shader.uniforms, light);

// set the hour before the circuit is built.
export function daylight(scene, key, texture) {
  const { bearing, height, haze, floor, depth, cool, warm } = hours[key];
  const { degToRad } = T.MathUtils;
  sun.setFromSphericalCoords(1, degToRad(90 - height), degToRad(180 - bearing));
  light.airHaze.value.set(...haze);
  light.airCool.value.set(...cool);
  light.airWarm.value.set(...warm);
  light.airLayer.value.set(floor, 1 / depth);
  light.skyPicture.value = texture("alpine");
  light.skyHills.value = key === "aurelia" ? 0 : 1;

  const colour = ({ value }) => new T.Color(...value);
  const beam = new T.DirectionalLight(colour(light.sunlight), Math.PI);
  beam.position.copy(sun);
  scene.add(beam, new T.HemisphereLight(colour(light.skyAbove), colour(light.skyBelow), Math.PI));
  // built-in materials only need a fog to be there. the road still reads its density.
  scene.fog = new T.FogExp2(0xc6d2d9, key === "spa" ? 0.00104 : 0.00094);
  const clouds = texture("clouds");
  clouds.mapping = T.EquirectangularReflectionMapping;
  scene.environment = clouds;
  scene.environmentIntensity = 0.66;

  // drawn behind everything else, so it only costs where nothing covers it.
  const sky = new T.Mesh(
    new T.SphereGeometry(1, 32, 16),
    new T.ShaderMaterial({
      uniforms: { ...light },
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * ray, 1.);
        #ifdef USE_REVERSED_DEPTH_BUFFER
          gl_Position.z = 0.;
        #else
          gl_Position.z = gl_Position.w;
        #endif
      }`,
      fragmentShader: `
      #include <light>
      varying vec3 ray;
      void main() {
        vec3 d = normalize(ray);
        float glow = pow(max(dot(d, sun), 0.), 225.);
        gl_FragColor = vec4(skyLight(d) + .88 * glow * vec3(1., .71, .40), 1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  sky.renderOrder = 1;
  sky.frustumCulled = false;
  scene.add(sky);
}

// the circuit's own picture of where the sun reaches the ground.
export function bindShade({ shade, atlas }) {
  light.sunShade.value = shade;
  light.sunAtlas.value.copy(atlas);
}
