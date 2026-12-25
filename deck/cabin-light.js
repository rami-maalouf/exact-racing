import * as T from "./three.js";
import { light } from "./light.js";
import { grit } from "./surface.js";

// the light inside of a car. the sun comes in through the glass, and the roof, the pillars,
// the doors, the mirror and the halo throw their shade on the dash and on the driver. all
// lengths are millimetres in the frame of the seat: x to the right, y up, -z to the nose.
// a bar is a start with its radius, and an end. the roof is half its width, its height, its
// front edge, and where the side windows end. the edge is the place and the height of the
// side, then the height and the place of the dash.
const both = (bar) => [bar, bar.map(([x, ...rest]) => [-x, ...rest])];
const shapes = {
  gt: {
    bars: [
      ...both([[781, 801, -915, 33], [692, 1016, -529]]),
      ...both([[692, 1016, -529, 33], [585, 1142, -100]]),
      [[-160, 1150, -450, 34], [52, 1150, -450]],
    ],
    roof: [590, 1150, -215, 110],
    edge: [700, 817, 828, -520],
  },
  formula: {
    bars: [
      ...both([[308, 954, 134, 32], [245, 972, -215]]),
      ...both([[245, 972, -215, 32], [0, 919, -463]]),
      [[0, 919, -463, 9], [0, 676, -548]],
    ],
    roof: [-1000, 2000, 0, 400],
    edge: [256, 672, 676, -560],
  },
};

// trees, stands and clouds are far away, so the corners know their shade well enough.
const outside = `
  #include <light>
  varying vec3 vSeat, vGrain, vRoom;
  varying float vReach;
  uniform mat4 seatWorld;
  void takeSeat(vec3 seat) {
    vSeat = seat;
    vec3 world = (seatWorld * vec4(seat, 1.)).xyz;
    vReach = sunReach(world, seat.y * .001);
    vRoom = skyReach(world);
  }
`;

const shade = `
  #include <light>
  varying vec3 vSeat, vGrain, vRoom;
  varying float vReach;
  uniform vec3 seatSun;
  uniform vec4 roof, edge;
  uniform mat4 barsA, barsB, barsC;
  uniform sampler2D stones;

  vec4 bars(int i) { return i < 4 ? barsA[i] : i < 8 ? barsB[i - 4] : barsC[i - 8]; }
  // the share of a beam that comes in through the glass, past the roof, the doors and the dash. its edges
  // get softer with the way that it has to go.
  float comesIn(vec3 p, vec3 beam, float wide) {
    float up = (roof.y - p.y) / max(beam.y, .02);
    float aside = (edge.x - p.x * sign(beam.x)) / max(abs(beam.x), .02);
    float ahead = max(0., p.z - edge.w) / max(-beam.z, .02);
    float way = max(0., min(up, aside)), soft = 5. + wide * way;
    vec3 high = p + up * beam;
    float lit = 1. - smoothstep(-soft, soft, roof.x - abs(high.x)) * smoothstep(-soft, soft, high.z - roof.z);
    if (aside > 0.) lit *= smoothstep(-soft, soft, p.y + aside * beam.y - edge.y);
    if (ahead > 0. && ahead < way) lit *= smoothstep(-soft, soft, p.y + ahead * beam.y - edge.z);
    return lit * (1. - smoothstep(0., 150., p.z + way * beam.z - roof.w));
  }
  float sunInside(vec3 p) {
    float lit = comesIn(p, seatSun, .008);
    for (int i = 0; i < 10 && lit > .01; i += 2) {
      vec4 bar = bars(i);
      vec3 a = bar.xyz - p, b = bars(i + 1).xyz - bar.xyz;
      vec3 from = a - seatSun * dot(a, seatSun), along = b - seatSun * dot(b, seatSun);
      float t = clamp(-dot(from, along) / dot(along, along), 0., 1.), away = dot(a + t * b, seatSun);
      float wide = 1.5 + .006 * max(away, 0.);
      lit *= max(step(away, 0.), smoothstep(bar.w - wide, bar.w + wide, length(from + t * along)));
    }
    return lit;
  }
`;

// dust on the windscreen. nobody sees it until the sun stands ahead, and then the trees
// throw their shade on it. the wiper has cleaned a part and left its fine arcs there.
const dust = `
  void main() {
    float near = max(0., dot(normalize(vSeat - cameraPosition), seatSun)), sees = vReach * (.02 * pow(near, 3.) + .12 * pow(near, 14.));
    gl_FragColor = vec4(0.);
    if (sees < .0015) return;
    vec2 at = (vSeat.xy - vec2(-60., 740.)) * vec2(1., 1.25);
    float swept = length(at), clean = 1. - smoothstep(600., 612., swept);
    float arcs = texture(stones, vec2(.1 * atan(at.y, at.x), swept / 330.), 1.).b, speck = texture2D(stones, vSeat.xy / 420.).b;
    float film = mix(1., .3 + .9 * smoothstep(.4, .65, arcs), clean) + (1. - smoothstep(2., 12., abs(swept - 604.)));
    film += 1.6 * smoothstep(.62, .8, speck) * (1.2 - clean);
    gl_FragColor = vec4(sunlight * film * sees, 1.);
  }
`;

// a fine grain in plastic and cloth, which are never as black as their colour says.
const grain = `
  #include <normal_fragment_maps>
  vec3 facet = abs(cross(dFdx(vGrain), dFdy(vGrain)));
  bool level = facet.y > max(facet.x, facet.z), side = facet.x > facet.z;
  vec2 bump = texture2D(stones, (level ? vGrain.xz : side ? vGrain.zy : vGrain.xy) / 300.).rg * 2. - 1.;
  normal = normalize(normal + .35 * normalMatrix * (level ? vec3(bump.x, 0., bump.y) : side ? vec3(0., bump.yx) : vec3(bump, 0.)));
  diffuseColor.rgb = diffuseColor.rgb * 1.2 + .026;
`;

// what stands low in the cabin sees less of the sky. behind a windscreen the day is one large soft lamp, so
// everything gets darker with the way from the glass and on the side that looks away. suede and dust catch
// light on their edges. a smooth part mirrors the sky only where its ray finds the glass.
const inside = `
  #include <lights_fragment_maps>
  float open = mix(.2, .8, smoothstep(edge.y - 330., edge.y + 60., vSeat.y));
  if (roof.x > 0.) {
    vec3 day = vec3(clamp(vSeat.x, -500., 500.), 1010., -650.) - vSeat, face = inverseTransformDirection(geometryNormal, viewMatrix);
    float far = dot(day, day), rim = 1. - saturate(dot(geometryNormal, geometryViewDir));
    open *= (.7 + 2.6 * saturate(.3 + .7 * dot(face, day) * inversesqrt(far)) * 9e4 / (9e4 + far)) * (1. + rim * rim * rim);
    // the display shines on what is right in front of it.
    vec3 screen = vec3(clamp(vSeat.x, -480., -220.), 902., -560.) - vSeat;
    far = dot(screen, screen);
    irradiance += vec3(.1, .16, .2) * max(0., dot(face, screen)) * max(0., -screen.z) * 9e3 / (far * (far + 9e3));
  }
  float lit = vReach > .01 && dot(geometryNormal, directLight.direction) > 0. ? vReach * sunInside(vSeat) : 0.;
  reflectedLight.directDiffuse *= lit;
  reflectedLight.directSpecular *= lit;
  irradiance *= open;
  radiance *= material.roughness < .6 ? comesIn(vSeat, inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix), .3) : open;
  if (underRoof > .5) {
    irradiance *= vRoom;
    radiance *= vRoom;
  }
`;

export function cabinLight(materials) {
  const uniforms = {
    ...light,
    stones: grit,
    seatWorld: { value: new T.Matrix4() },
    seatSun: { value: new T.Vector3() },
    // the starts and the ends of the five bars, in the columns of three matrices.
    barsA: { value: new T.Matrix4() },
    barsB: { value: new T.Matrix4() },
    barsC: { value: new T.Matrix4() },
    roof: { value: new T.Vector4() },
    edge: { value: new T.Vector4() },
  };
  for (const material of materials) {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>" + outside)
        .replace(
          "#include <project_vertex>",
          `#include <project_vertex>
          vGrain = position;
          takeSeat((modelMatrix * vec4(position, 1.)).xyz);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <envmap_physical_pars_fragment>", "#include <envmap_physical_pars_fragment>\nuniform mat3 normalMatrix;" + shade)
        .replace("#include <normal_fragment_maps>", grain)
        .replace("#include <lights_fragment_maps>", inside);
    };
    material.customProgramCacheKey = () => "cabin";
  }
  // the windscreen, from its lower edge to the roof.
  const screen = new T.PlaneGeometry(2, 1, 12, 8), { position } = screen.attributes;
  for (let i = 0; i < position.count; i++) {
    const up = position.getY(i) + 0.5;
    position.setXYZ(i, position.getX(i) * (781 - 166 * up), 801 + 339 * up, 700 * up - 915);
  }
  const pane = new T.Mesh(
    screen,
    new T.ShaderMaterial({
      uniforms,
      blending: T.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      vertexShader: outside + "void main() { takeSeat(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: shade + dust,
    }),
  );
  pane.frustumCulled = false;
  // which cabin it is, where it stands in the world, and where the sun stands in its frame.
  function sit(kind, frame, sun) {
    const { bars, roof, edge } = shapes[kind];
    const ends = bars.flat().flatMap(([x, y, z, wide = 0]) => [x, y, z, wide]);
    for (const [k, part] of [uniforms.barsA, uniforms.barsB, uniforms.barsC].entries())
      part.value.fromArray(Array.from({ length: 16 }, (_, i) => ends[16 * k + i] ?? 0));
    uniforms.roof.value.fromArray(roof);
    uniforms.edge.value.fromArray(edge);
    uniforms.seatWorld.value.copy(frame);
    uniforms.seatSun.value.copy(sun);
    pane.visible = sun.z < -0.1;
  }
  return { pane, sit };
}
