import * as T from "../three.js";
import { light } from "../light.js";
import { farMirror } from "./far.js";
import { water } from "./sea.js";
import { POND } from "./lagoon.js";
import { basins, PAN, RING, wheel } from "./saltworks.js";

// the water of the salt pans and of the lagoon, what stands in it, and the wheel of the mill.
const vec = (list) => `vec${list.length}(${list.map((v) => v.toFixed(5)).join(", ")})`;

// `sink` puts a shape that hangs under the water, upside down, at the depth of the surface: so the banks and the cars hide
// it as they hide the water. `brine` is the water itself: its own lit colour, and how much it mirrors for this eye.
T.ShaderChunk.sink = `
  void sink(vec3 world) {
    float t = (cameraPosition.y - (${PAN})) / max(cameraPosition.y - world.y, .001);
    vec4 spot = projectionMatrix * viewMatrix * vec4(mix(cameraPosition, world, t), 1.);
    // a hair nearer than the water.
    #ifdef USE_REVERSED_DEPTH_BUFFER
      gl_Position.z = spot.z / spot.w * 1.002 * gl_Position.w;
    #else
      gl_Position.z = (spot.z / spot.w - .00002) * gl_Position.w;
    #endif
  }`;
T.ShaderChunk.brine = `
  ${water}
  vec4 brine(vec2 at, vec3 v, out vec4 w, out float reach) {
    vec3 plan = texture2D(sunShade, (at - sunAtlas.xy) * sunAtlas.zw).rgb;
    reach = smoothstep(.42, 1., plan.r);
    vec2 to = at - ${vec(basins.middle)};
    vec2 cell = vec2(dot(to, ${vec(basins.across)}) / ${basins.size[0].toFixed(1)}, dot(to, ${vec(basins.along)}) / ${basins.size[1].toFixed(1)});
    vec2 id = floor(cell), edge = (.5 - abs(cell - id - .5)) * ${vec(basins.size)};
    float dice = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453);
    // the wind draws dark patches on the water, and between them it lies still.
    vec4 patch_ = texture2D(waves, at * .0052 + time * .0021);
    float force = smoothstep(.46, .78, patch_.x + (dice - .5) * .12);
    w = ripple(at, 2.9, vec2(.16, .07), mix(.007, .05, force)) + ripple(at.yx, 8.3, vec2(-.09, .17), mix(.006, .04, force));
    float sigma = sqrt(dot(w.zw, vec2(.5)));
    float mirror = mirrored(v, leaning(w, v, sigma), sigma);
    // algae colour the strong brine rose, the weak brine stays green, and over some floors lies white salt.
    vec3 floor_ = dice < .34 ? vec3(.62, .24, .215) : dice < .56 ? vec3(.66, .33, .20) : dice < .8 ? vec3(.15, .33, .30) : vec3(.52, .47, .42);
    // salt dries along the banks.
    float grain = texture2D(waves, at * .21).x;
    float crust = 1. - smoothstep(.5, 1.5, min(edge.x, edge.y) + (grain - .5) * 2.6);
    floor_ = mix(floor_, vec3(.86, .82, .76), crust);
    mirror *= 1. - .75 * crust;
    // the lagoon is deeper: green water over dark mud, and sand along the shore.
    if (at.y > 36. || at.x > 300.) {
      floor_ = mix(mix(vec3(.035, .085, .075), vec3(.10, .17, .12), smoothstep(.25, .8, plan.b)), vec3(.34, .30, .20), smoothstep(.8, .98, plan.b));
      mirror = mirrored(v, leaning(w, v, sigma), sigma);
    }
    float open = plan.g * plan.g;
    return vec4(floor_ * (ambient(vec3(0., 1., 0.)) * open + sunlight * sun.y * 1.15 * reach) * (1. - mirror), mirror);
  }`;

export function stillWater(scene, { pans, lagoon }, ripples) {
  const uniforms = { ...light, ...farMirror(), ...ripples };
  basin(scene, "still water", pans, RING, "skyline.webp", uniforms);
  basin(scene, "lagoon", lagoon, POND, "shoreline.webp", uniforms);
  sails(scene, uniforms);
}

// one sheet of water. `ring` tells where the picture of its shore stands.
function basin(scene, name, edge, ring, file, shared) {
  const skyline = new T.TextureLoader().load(new URL(file, import.meta.url).href, undefined, undefined, () => {
    skyline.image = new ImageData(1, 1);
    skyline.needsUpdate = true;
  });
  skyline.colorSpace = T.SRGBColorSpace;
  skyline.wrapS = T.RepeatWrapping;
  const uniforms = { ...shared, skyline: { value: skyline } };
  const face = new T.ShapeGeometry(new T.Shape(edge.map(([x, z]) => new T.Vector2(x, -z))));
  face.rotateX(-Math.PI / 2).translate(0, PAN, 0);
  scene.add(
    named(
      name,
      face,
      new T.ShaderMaterial({
        uniforms,
        vertexShader: `
        varying vec3 world;
        void main() {
          world = position;
          gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
        }`,
        fragmentShader: `
        #include <light>
        #include <far>
        #include <brine>
        varying vec3 world;
        uniform sampler2D skyline;
        void main() {
          vec3 v = normalize(cameraPosition - world);
          vec4 w;
          float reach;
          vec4 own = brine(world.xz, v, w, reach);
          float sigma = sqrt(dot(w.zw, vec2(.5)));
          vec3 r = reflect(-v, leaning(w, v, sigma));
          r.y = abs(r.y) + .0005;
          vec3 sky = skyLight(r, .05 + sigma);
          vec4 ridges = farLight(r, 1. + sigma * 20.);
          sky = mix(sky, ridges.rgb, ridges.a);
          vec2 p = world.xz - vec2(${ring.x}., ${ring.z}.);
          float a = dot(r.xz, r.xz), b = dot(p, r.xz), c = dot(p, p) - ${ring.wide ** 2}.;
          float t = (sqrt(max(b * b - a * c, 0.)) - b) / a;
          vec2 q = p + r.xz * t;
          vec4 shore = textureLod(skyline, vec2(atan(q.x, -q.y) / 6.283185, r.y * t / ${(ring.wide * ring.tall).toFixed(2)}), log2(1. + sigma * 260.));
          sky = mix(sky, shore.rgb, shore.a);
          vec3 colour = own.rgb + sky * own.a;
          // the road of the sun.
          vec3 h = normalize(v + sun);
          vec2 need = -h.xz / h.y - w.xy, spread = w.zw + .0004;
          float share = exp(-.5 * dot(need * need, 1. / spread)) / (6.2832 * sqrt(spread.x * spread.y)), up = h.y * h.y;
          colour += sunlight * min(12., share * (.02 + .98 * pow(1. - max(dot(v, h), 0.), 5.)) * 3.1416 / (4. * (v.y + .4 * sigma) * up * up)) * reach;
          gl_FragColor = vec4(air(colour, world), 1.);
          #include <colorspace_fragment>
        }`,
      }),
    ),
  );
}

function named(name, ...parts) {
  return Object.assign(new T.Mesh(...parts), { name });
}

// six sails of cloth on wooden arms. the sun shines through the cloth, and the wheel turns slowly.
function sails(scene, uniforms) {
  const { at, way, reach } = wheel(),
    place = [],
    kind = [],
    index = [];
  // along the arm, beside it and out of the wheel. `cloth` is 1 for cloth and 0 for wood.
  const quad = (arm, corners, cloth) => {
    const first = place.length / 3;
    const [s, c] = [Math.sin((arm * Math.PI) / 3), Math.cos((arm * Math.PI) / 3)];
    for (const [r, u, d] of corners) {
      place.push(r * s + u * c, r * c - u * s, d);
      kind.push(cloth, r / reach, u);
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  };
  for (let arm = 0; arm < 6; arm++) {
    quad(arm, [[0.2, -0.08, 0.02], [0.2, 0.08, 0.02], [reach, 0.05, 0.02], [reach, -0.05, 0.02]], 0);
    quad(arm, [[0.2, 0, -0.08], [0.2, 0, 0.1], [reach, 0, 0.06], [reach, 0, -0.04]], 0);
    // the cloth fills a little in the wind.
    const cuts = [1.3, 2.6, 4, 5.3, reach - 0.15];
    for (let i = 0; i < 4; i++) {
      const [p, q] = [cuts[i], cuts[i + 1]],
        wide = (r) => 0.9 + 0.62 * (r / reach),
        full = (r) => 0.3 * Math.sin((r / reach) * 3);
      quad(arm, [[p, 0.05, 0], [p, wide(p), full(p)], [q, wide(q), full(q)], [q, 0.05, 0]], 1);
    }
  }
  const shape = new T.BufferGeometry();
  shape.setAttribute("position", new T.Float32BufferAttribute(place, 3));
  shape.setAttribute("kind", new T.Float32BufferAttribute(kind, 3));
  shape.setIndex(index);
  shape.boundingSphere = new T.Sphere(new T.Vector3(at[0], 0, at[2]), 16);
  const make = (still) =>
    new T.ShaderMaterial({
      uniforms,
      side: T.DoubleSide,
      transparent: still,
      depthWrite: !still,
      defines: still ? { STILL: 1 } : {},
      vertexShader: `
      #include <light>
      #include <sink>
      attribute vec3 kind;
      uniform float time;
      varying vec3 world, part, through, added;
      void main() {
        float a = time * .42, s = sin(a), c = cos(a);
        vec3 right = ${vec([Math.cos(way), 0, Math.sin(way)])}, ahead = ${vec([Math.sin(way), 0, -Math.cos(way)])};
        world = ${vec(at)} + right * (position.x * c - position.y * s) + ahead * position.z;
        world.y += position.x * s + position.y * c;
        part = kind;
        #ifdef STILL
          world.y = ${(2 * PAN).toFixed(2)} - max(world.y, ${PAN});
        #endif
        Air a_ = airTo(world);
        through = a_.through;
        added = a_.added;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
        #ifdef STILL
          sink(world);
        #endif
      }`,
      fragmentShader: `
      #include <light>
      #include <brine>
      varying vec3 world, part, through, added;
      void main() {
        vec3 ahead = ${vec([Math.sin(way), 0, -Math.cos(way)])}, eye = normalize(cameraPosition - world);
        vec3 n = dot(eye, ahead) > 0. ? ahead : -ahead;
        // seams and ropes cross the cloth. it lets a third of the sun through.
        float bars = 1. - .35 * step(.93, fract(part.y * 11.)) - .3 * step(1.2, part.z);
        vec3 colour = part.x > .5 ? vec3(.80, .72, .58) * bars : vec3(.10, .065, .045);
        float facing = dot(n, sun);
        vec3 lit = colour * (ambient(n) + sunlight * (max(facing, 0.) + part.x * .5 * max(-facing, 0.)));
        lit = lit * through + added;
        #ifdef STILL
          vec4 w;
          float reach;
          vec3 spot = mix(cameraPosition, world, (cameraPosition.y - (${PAN})) / (cameraPosition.y - world.y));
          vec4 own = brine(spot.xz, eye, w, reach);
          gl_FragColor = vec4(own.rgb + lit * own.a, 1.);
        #else
          gl_FragColor = vec4(lit, 1.);
        #endif
        #include <colorspace_fragment>
      }`,
    });
  const real = named("sails", shape, make(false)),
    mirror = named("sunk sails", shape, make(true));
  mirror.renderOrder = 1;
  scene.add(real, mirror);
}
