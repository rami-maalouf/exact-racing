import * as T from "./three.js";
import { bring } from "./files.js";
import { skies } from "./sky.js";
import { lampLight } from "./night.js";
import { surveyed } from "./track.js";

// one hour of one day for each circuit. light is linear, and one is a white
// matte surface that faces the sun. distances are in metres. the haze takes
// this share of red, green and blue on each metre at its floor, and thins out
// over its depth. the pictures in deck/sky.js belong to these suns.
const hours = {
  // late afternoon after a shower. the sun stands behind the driver up raidillon and
  // beside them on kemmel, and mist stays low in the valley.
  spa: {
    bearing: 248,
    height: 27,
    sunlight: [1.18, 0.98, 0.72],
    haze: [0.00016, 0.0002, 0.00027],
    floor: 370,
    depth: 260,
    exposure: 1.35,
    usual: -2.46,
  },
  // two hours past noon in high summer. the climb to turn three and the peaks behind it face the sun.
  spielberg: {
    bearing: 218,
    height: 48,
    sunlight: [1.06, 0.99, 0.89],
    haze: [0.00007, 0.0001, 0.00014],
    floor: 670,
    depth: 700,
    exposure: 1,
    usual: -2.27,
  },
  // evening, with the sun low over the open sea and never ahead on the main straight.
  aurelia: {
    bearing: 243,
    height: 16,
    sunlight: [1.3, 0.94, 0.56],
    haze: [0.00009, 0.00011, 0.00014],
    floor: 0,
    depth: 900,
    exposure: 1.2,
    usual: -2.05,
  },
  // ten at night in november. the lamps stand high beside the road, white and a little cold. a mast stands every pitch
  // metres. fall is how far behind the wall a third of the light is left, and stray is what gets everywhere.
  vegas: {
    bearing: 200,
    height: 58,
    sunlight: [0.86, 0.88, 0.9],
    haze: [0.00009, 0.0001, 0.00012],
    floor: 600,
    depth: 500,
    exposure: 1.1,
    usual: -2.4,
    lamps: { pitch: 42, fall: 12, stray: 0.05 },
  },
  // eleven in the morning in late may. the sun stands over the sea, so the harbour glitters and the fronts of the town
  // are bright.
  monaco: {
    bearing: 113,
    height: 50,
    sunlight: [1.1, 1.01, 0.88],
    haze: [0.00007, 0.0001, 0.00014],
    floor: 0,
    depth: 900,
    exposure: 1,
    usual: -2.2,
  },
  // the end of qualifying on a saturday in july. the sun is at the back of the cars out of the last corner and lights
  // the front of the pit building, and rain has washed the air.
  silverstone: {
    bearing: 257,
    height: 39,
    sunlight: [1.1, 0.98, 0.82],
    haze: [0.00009, 0.00012, 0.00017],
    floor: 140,
    depth: 500,
    exposure: 1.08,
    usual: -2.3,
  },
  // half an hour into the race on a clear sunday at the end of march. the sun stands to the right of the grid, and the
  // air of spring lies over the hills.
  suzuka: {
    bearing: 236,
    height: 43,
    sunlight: [1.09, 0.99, 0.85],
    haze: [0.0001, 0.00013, 0.00018],
    floor: 17,
    depth: 500,
    exposure: 1.05,
    usual: -2.28,
  },
  // half past three on the day of the race of 2026. the sun stands in the west, beside the driver on the climb to
  // the line, and the air over the big city is never quite clear.
  interlagos: {
    bearing: 266.8,
    height: 38,
    sunlight: [1.11, 0.99, 0.82],
    haze: [0.00009, 0.00012, 0.00016],
    floor: 740,
    depth: 900,
    exposure: 1.1,
    usual: -2.27,
  },
  // twenty past four on the sunday of the race, some laps before the flag. the sun stands to the right of the climb to
  // turn one and ahead on the back straight, and the dry air lets the eye go to the horizon.
  austin: {
    bearing: 233.5,
    height: 28.3,
    sunlight: [1.13, 0.985, 0.79],
    haze: [0.00006, 0.000085, 0.00012],
    floor: 150,
    depth: 700,
    exposure: 1.12,
    usual: -2.3,
  },
  // the flag falls at almost half past five on the sunday of the race. the sun stands over the city in the west. it lights
  // the pits and the trees along the basin, and the air over the river is clear.
  montreal: {
    bearing: 271,
    height: 29,
    sunlight: [1.14, 0.985, 0.78],
    haze: [0.00007, 0.0001, 0.00014],
    floor: 0,
    depth: 800,
    exposure: 1.12,
    usual: -2.3,
  },
  // ten to four on the first sunday of september, some laps before the flag. the sun stands behind the main stand, so its
  // roof throws a shade on the seats, and the air over the plain is milky.
  monza: {
    bearing: 230,
    height: 40,
    sunlight: [1.1, 0.99, 0.84],
    haze: [0.0001, 0.00013, 0.00018],
    floor: 172,
    depth: 700,
    exposure: 1.08,
    usual: -2.3,
  },
  // half past four on the sunday of the race, half an hour after the start. the sun is still high over the everglades in the
  // west, small clouds from the sea stand in the sky, and the wet air takes the edge off everything far away.
  miami: {
    bearing: 267.1,
    height: 44.3,
    sunlight: [1.12, 1.02, 0.87],
    haze: [0.0001, 0.00013, 0.00017],
    floor: 0,
    depth: 700,
    exposure: 1.1,
    usual: -2.3,
  },
};

// towards the sun. it changes in place before a circuit is built, because the
// circuit projects its shadows along it.
export const sun = new T.Vector3();

// the middle of a bridge, how far it reaches, and the height from which a point lies on it. most circuits have none.
const flat = new T.Vector4(0, 0, 0, 1e6);

// every material of the world reads these same objects, so a new hour reaches
// all of them at once.
export const light = {
  sun: { value: sun },
  sunlight: { value: new T.Vector3() },
  sunShade: { value: null },
  sunAtlas: { value: new T.Vector4() },
  sunBridge: { value: flat.clone() },
  skyPart: { value: new T.Vector2() },
  // one where the road goes under a roof. only there a car asks how much of the sky it sees.
  underRoof: { value: 0 },
  skySoft: { value: null },
  skyPicture: { value: null },
  // what the sun adds to the sky far around it, and close to its disc.
  skyGlow: { value: new T.Vector3() },
  skyFlare: { value: new T.Vector3() },
  // the nine colours of the sky on a matte surface. a matrix goes to the chip when it has changed, but an array goes there
  // again for every material.
  skyShapeA: { value: new T.Matrix3() },
  skyShapeB: { value: new T.Matrix3() },
  skyShapeC: { value: new T.Matrix3() },
  skyAbove: { value: new T.Vector3() },
  // how far the clouds have turned, and how far their shadows have gone.
  skyTurn: { value: new T.Vector4(1, 0, 0, 0) },
  cloudCover: { value: null },
  // one over the size of a tile of clouds, and how much of the sun they take. at night the picture holds the lamps.
  cloudTile: { value: new T.Vector3() },
  // from the frame of the scene to the world. only the seat of the driver has its own.
  lightFrame: { value: new T.Matrix3() },
  airHaze: { value: new T.Vector3() },
  airCool: { value: new T.Vector3() },
  airWarm: { value: new T.Vector3() },
  airLayer: { value: new T.Vector4() },
  // the brightness that needs this exposure, in stops, for the middle of the picture.
  exposure: { value: 1 },
  usual: { value: 0 },
  lodShift: { value: 0 },
};

T.ShaderChunk.light = `
  #ifndef LIGHT
  #define LIGHT
  uniform vec3 sun, sunlight, skyAbove, skyGlow, skyFlare, airHaze, airCool, airWarm;
  uniform samplerCube skySoft;
  uniform sampler2D skyPicture, cloudCover, sunShade;
  uniform vec4 sunAtlas, sunBridge, skyTurn, airLayer;
  uniform vec2 skyPart;
  uniform vec3 cloudTile;
  uniform float underRoof;
  uniform mat3 skyShapeA, skyShapeB, skyShapeC, lightFrame;
  #ifdef gl_FragDepthEXT
    uniform float lodShift;
    #undef texture2D
    #define texture2D(map, uv) texture(map, uv, lodShift)
  #endif

  // the sky as the eye sees it, without the disc of the sun. two reads.
  vec3 skyLight(vec3 ray) {
    float y = max(ray.y, 0.), near = max(dot(ray, sun), 0.);
    vec3 way = vec3(ray.x * skyTurn.x - ray.z * skyTurn.y, y, ray.x * skyTurn.y + ray.z * skyTurn.x);
    vec2 at = .5 + vec2(.49, -.49) * way.xz / (1. + y);
    vec3 c = textureLod(skySoft, way, 0.).rgb * texture2D(skyPicture, at).rgb * 5.;
    return c + skyGlow * pow(near, 40.) + skyFlare * pow(near, 300.);
  }
  // the sky and the land below it, as a surface of this roughness mirrors them. one read.
  vec3 skyLight(vec3 ray, float roughness) { return textureLod(skySoft, ray, max(1., 4. * roughness)).rgb; }

  // what a white matte surface sends back from the sky and the ground around it.
  vec3 ambient(vec3 n) {
    return skyShapeA * vec3(1., n.y, n.z) + skyShapeB * vec3(n.x, n.x * n.y, n.y * n.z)
      + skyShapeC * vec3(n.z * n.z, n.x * n.z, n.x * n.x - n.y * n.y);
  }

  // the share of the sun that the clouds let through.
  float cloudReach(vec3 world) { return 1. - cloudTile.z * texture2D(cloudCover, world.xz * cloudTile.xy + skyTurn.zw).r; }

  // the share of the sun, and of the open sky, that gets past the trees and the stands.
  // the picture has one number for both: the sky fills its lower part, and the sun the rest.
  vec2 reach(vec3 world, float cloud) {
    float all = texture2D(sunShade, (world.xz - sunAtlas.xy) * sunAtlas.zw).r;
    // the picture knows the ground below a bridge. what lies on the bridge has the open sky.
    if (world.y > sunBridge.w && distance(world.xz, sunBridge.xy) < sunBridge.z) all = 1.;
    all *= all;
    return vec2(max(0., all - skyPart.x) / (1. - skyPart.x) * cloud, 1. - max(0., skyPart.x - all) * skyPart.y);
  }
  vec2 reach(vec3 world) { return reach(world, cloudReach(world)); }
  // the light of the sky at a car. under a roof it is the light of lamps, which is warmer.
  vec3 skyReach(vec3 world) {
    if (underRoof < .5) return vec3(1.);
    float open = reach(world, 1.).y;
    return open * mix(vec3(1.35, 1., .66), vec3(1.), smoothstep(.45, .9, open));
  }
  // the share of the sun that gets past the trees and the stands, for a point above the ground.
  float shadeReach(vec3 world, float height) { return reach(world - sun * (height / sun.y), 1.).x; }
  // the share of the sun that reaches a point on the ground, or a point that
  // stands above it. that one looks down the sun ray to its shade.
  float sunReach(vec3 world, float height) { return shadeReach(world, height) * cloudReach(world); }
  float sunReach(vec3 world) { return sunReach(world, 0.); }

  // the air between the eye and a point thins with height. it takes a part of
  // the light and adds its own, blue away from the sun and warm towards it.
  // very far away it is the lowest part of the sky.
  struct Air { vec3 through, added; };
  Air airTo(vec3 world) {
    vec3 way = world - cameraPosition;
    float far = max(length(way), .001);
    float rise = way.y * airLayer.y;
    float thick = abs(rise) > .001 ? (1. - exp(-rise)) / rise : 1.;
    thick *= exp((airLayer.x - cameraPosition.y) * airLayer.y);
    vec3 through = exp(-airHaze * far * thick);
    float towards = pow(max(0., dot(way.xz, airLayer.zw) / far), 6.);
    return Air(through, (1. - through) * (airCool + airWarm * towards));
  }
  vec3 air(vec3 colour, vec3 world) {
    Air a = airTo(world);
    return colour * a.through + a.added;
  }
  #endif`;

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
// the shadows of the clouds cross them too.
T.ShaderChunk.lights_fragment_begin = T.ShaderChunk.lights_fragment_begin.replace(
  "getDirectionalLightInfo( directionalLight, directLight );",
  `$&
  #ifdef USE_FOG
    directLight.color *= cloudReach(vAirWorld);
  #endif`,
);
// and shiny ones mirror the same sky. its light on matte parts comes from a probe.
T.ShaderChunk.envmap_physical_pars_fragment = `
  #ifdef USE_ENVMAP
    #include <light>
    vec3 getIBLIrradiance(const in vec3 normal) { return vec3(0.); }
    vec3 getIBLRadiance(const in vec3 viewDir, const in vec3 normal, const in float roughness) {
      vec3 ray = normalize(mix(reflect(-viewDir, normal), normal, pow4(roughness)));
      ray = lightFrame * inverseTransformDirection(ray, viewMatrix);
      return (roughness < .2 && ray.y > 0. ? skyLight(ray) : skyLight(ray, roughness)) * envMapIntensity;
    }
    #ifdef USE_ANISOTROPY
      vec3 getIBLAnisotropyRadiance(const in vec3 viewDir, const in vec3 normal, const in float roughness, const in vec3 bitangent, const in float anisotropy) {
        return getIBLRadiance(viewDir, normal, roughness);
      }
    #endif
  #endif`;
// a material with a hook of its own has to add the shared uniforms itself.
T.Material.prototype.onBeforeCompile = (shader) => Object.assign(shader.uniforms, light);

// a board or a banner: a flat picture in the light that falls on the side that you see.
// each corner looks that light up, so a pixel costs no more than one without light.
export function board(options) {
  const material = new T.MeshBasicMaterial(options);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, light);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\n#include <light>\nvarying vec3 lit;")
      .replace(
        "#include <fog_vertex>",
        `#include <fog_vertex>
        vec3 face = normalize(mat3(modelMatrix) * normal);
        face *= dot(face, cameraPosition - vAirWorld) < 0. ? -1. : 1.;
        lit = ambient(face) + sunlight * max(dot(face, sun), 0.) * cloudReach(vAirWorld);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 lit;")
      .replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb *= lit;");
  };
  return material;
}

// three only draws reflections when a scene has a picture for them. it takes
// one in this layout as it is, and the shader above never reads it.
const shiny = new T.DataTexture(new Uint8Array(8), 1, 2);
shiny.mapping = T.CubeUVReflectionMapping;
shiny.needsUpdate = true;

// five sizes of a cube. each texel is three fractions with one exponent.
async function softSky(key) {
  const file = await bring(new URL(`./sky/${key}.bin`, import.meta.url));
  if (!file.ok) throw Error("Sky unavailable");
  const texels = new Uint32Array(await file.arrayBuffer());
  let at = 0;
  const sides = (size) =>
    Array.from({ length: 6 }, () => {
      const side = texels.subarray(at, (at += size * size));
      return new T.DataTexture(side, size, size, T.RGBFormat, T.UnsignedInt5999Type);
    });
  const cube = new T.CubeTexture(sides(16));
  cube.mipmaps = [8, 4, 2, 1].map((size) => ({ image: sides(size) }));
  cube.format = T.RGBFormat;
  cube.type = T.UnsignedInt5999Type;
  cube.generateMipmaps = false;
  cube.needsUpdate = true;
  return cube;
}

// where clouds stand before the sun: a tile of two kilometres that fits to itself.
function cover() {
  const size = 64,
    data = new Uint8Array(size * size);
  const waves = [];
  for (let x = 0; x < 6; x++)
    for (let z = -5; z < 6; z++) {
      const long = Math.hypot(x, z);
      if (long > 1.5 && long < 6) waves.push([x, z, (x * 7.7 + z * 3.1) ** 2, long ** -1.2]);
    }
  for (let i = 0; i < data.length; i++) {
    const u = ((i % size) / size) * 2 * Math.PI,
      v = (Math.floor(i / size) / size) * 2 * Math.PI;
    let high = 0;
    for (const [x, z, start, tall] of waves) high += tall * Math.cos(x * u + z * v + start);
    data[i] = 255 * T.MathUtils.smoothstep(high, 0.9, 2.4);
  }
  const tile = new T.DataTexture(data, size, size, T.RedFormat);
  tile.wrapS = tile.wrapT = T.RepeatWrapping;
  tile.minFilter = T.LinearMipmapLinearFilter;
  tile.magFilter = T.LinearFilter;
  tile.generateMipmaps = true;
  tile.needsUpdate = true;
  return tile;
}

const clouds = { map: cover(), scale: [1 / 2048, 1 / 2048], take: 0.7 };
// what stands between the light and the ground: clouds that drift, or the lamps of a circuit at night.
let above = clouds;
function hang(next) {
  if (above !== clouds) above.map.dispose();
  above = next;
  light.cloudCover.value = above.map;
  light.cloudTile.value.set(...above.scale, above.take);
  moveSky(0);
}

// set the hour before the circuit is built. fillLight() brings the rest.
export function daylight(scene, key, texture) {
  const { bearing, height, sunlight, haze, floor, depth, exposure, usual } = hours[key];
  const { air, warm, glow, shape } = skies[key];
  const { degToRad } = T.MathUtils;
  sun.setFromSphericalCoords(1, degToRad(90 - height), degToRad(180 - bearing));
  const flat = Math.hypot(sun.x, sun.z);
  light.sunlight.value.set(...sunlight);
  light.airHaze.value.set(...haze);
  light.airCool.value.set(...air);
  light.airWarm.value.set(...warm);
  light.airLayer.value.set(floor, 1 / depth, sun.x / flat, sun.z / flat);
  light.exposure.value = exposure;
  light.usual.value = usual;
  // aurelia has no sky in this picture yet.
  if (key === "aurelia") light.skyPart.value.set(0.42 ** 2, 0);
  else light.skyPart.value.set(0.3, 1 / 0.3);
  light.skyGlow.value.set(...glow[0]);
  light.skyFlare.value.set(...glow[1]);
  light.skyPicture.value = texture("sky-" + key);
  hang(clouds);

  // the sky on a matte surface, as nine numbers for each colour. the shader
  // gets them with their constants already in place.
  const probe = new T.LightProbe();
  probe.sh.coefficients.forEach((c, i) => c.set(...shape[i]));
  const share = [0.886227, 1.023328, 1.023328, 1.023328, 0.858086, 0.858086, 0.743125, 0.858086, 0.429043];
  const tones = shape.map((c, i) => new T.Vector3(...c).multiplyScalar(share[i] / Math.PI));
  tones[0].addScaledVector(probe.sh.coefficients[6], -0.247708 / Math.PI);
  for (const [k, part] of [light.skyShapeA, light.skyShapeB, light.skyShapeC].entries())
    part.value.fromArray(tones.slice(3 * k, 3 * k + 3).flatMap((c) => c.toArray()));
  const [middle, up, , , , , , , round] = tones;
  light.skyAbove.value.copy(middle).add(up).sub(round);

  const beam = new T.DirectionalLight(new T.Color(...sunlight), Math.PI);
  beam.position.copy(sun);
  scene.add(beam, probe);
  // built-in materials only need a fog to be there.
  scene.fog = new T.Fog();
  scene.environment = shiny;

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
        float disc = smoothstep(.999986, .99999, dot(d, sun));
        gl_FragColor = vec4(skyLight(d) + 60. * disc * sunlight, 1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  sky.name = "sky";
  sky.renderOrder = 1;
  sky.frustumCulled = false;
  scene.add(sky);
}

// what comes a little later: the soft light of the sky is a file, and at night the lamps stand along the road.
export async function fillLight(key, turn = async () => {}) {
  const [soft, track] = await Promise.all([softSky(key), surveyed(key)]),
    { lamps } = hours[key];
  await turn();
  light.skySoft.value?.dispose();
  light.skySoft.value = soft;
  if (lamps) hang({ ...(await lampLight(track, lamps, turn)), take: 1 });
}

// clouds go east with the wind. the sky turns a few degrees to and fro, and
// their shadows cross the land at 8 metres in each second.
export function moveSky(seconds) {
  const turn = 0.1 * Math.sin(seconds / 190),
    way = (seconds * 8) / 2048;
  light.skyTurn.value.set(Math.cos(turn), Math.sin(turn), ...(above.corner ?? [(-0.9 * way) % 1, (0.44 * way) % 1]));
}

// the circuit's own picture of where the sun reaches the ground.
export function bindShade({ shade, atlas, tunnel, bridge = flat }) {
  light.underRoof.value = tunnel ? 1 : 0;
  light.sunShade.value = shade;
  light.sunAtlas.value.copy(atlas);
  light.sunBridge.value.copy(bridge);
}
