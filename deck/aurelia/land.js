import * as T from "../three.js";
import { light } from "../light.js";
import { layers } from "../layers.js";
import { boulders } from "./boulders.js";
import { cliff } from "./cliff.js";

// the ground beside the road. tools/coast/ground.py makes the net from real
// heights and packs the scans, tools/coast/light.py casts the light.
function net({ x, z, y, face, origin }) {
  let [px, pz, py, corner] = [origin[0], origin[1], 0, 0];
  const place = new Float32Array(x.length * 3);
  for (let i = 0; i < x.length; i++) place.set([(px += x[i]), (py += y[i]) / 20, (pz += z[i])], i * 3);
  const shape = new T.BufferGeometry();
  shape.setAttribute("position", new T.BufferAttribute(place, 3));
  shape.setIndex(new T.BufferAttribute(Uint16Array.from(face, (step) => (corner += step)), 1));
  shape.computeVertexNormals();
  return shape;
}

// three scans, each as tone, share of the low sun and tint. the colours are here.
T.ShaderChunk.earth = `
  uniform sampler2DArray earth;
  vec3 rock(vec3 world, vec3 n) {
    vec2 side = smoothstep(.35, .65, abs(n.xz) / (abs(n.x) + abs(n.z) + 1e-9));
    vec3 a = texture(earth, vec3(-world.zy / 8.3, 0.)).rgb, b = texture(earth, vec3(world.x, -world.y, 0.) / vec3(8.3, 8.3, 1.)).rgb;
    return mix(b, a, side.x);
  }
  vec3 rockColour(vec3 r, vec3 world) {
    // beds of paler and redder stone, a few metres thick and slightly tilted.
    float bed = sin((world.y + world.x * .06 + world.z * .03) * 1.1) * .5 + sin((world.y - world.x * .02) * .37 + 1.) * .5;
    return mix(vec3(.52, .43, .315), vec3(.55, .37, .22), clamp(r.b + bed * .16, 0., 1.)) * r.r * 2.;
  }
  // the sea keeps the foot of a rock dark and wet.
  vec3 stoneLight(vec3 colour, vec3 r, vec3 world, vec3 n, float open, float reach) {
    float wet = 1. - smoothstep(-2.5, -1.7, world.y + (r.r - .5) * .8);
    colour *= mix(vec3(1.), vec3(.36, .37, .34), wet);
    float beam = max(0., dot(n, sun) + .34 * (r.g - .5)) * r.g * 2.;
    vec3 v = normalize(cameraPosition - world), h = normalize(v + sun);
    return colour * (ambient(n) * open + sunlight * beam * reach) + sunlight * reach * wet * .25 * pow(max(dot(n, h), 0.), 40.);
  }`;

export function land(scene, shape, rock) {
  const uniforms = { ...light, earth: { value: layers(new URL("earth.webp", import.meta.url).href, 256, 3) } };
  const updateBlocks = boulders(scene, shape.rocks, uniforms);
  cliff(scene, rock, uniforms);
  const mesh = new T.Mesh(
    net(shape),
    new T.ShaderMaterial({
      uniforms,
      vertexShader: `
      #include <light>
      varying vec3 world, facing, through, added;
      void main() {
        world = position;
        facing = normal;
        Air a = airTo(position);
        through = a.through;
        added = a.added;
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
      }`,
      fragmentShader: `
      precision highp sampler2DArray;
      #include <light>
      #include <earth>
      varying vec3 world, facing, through, added;
      void main() {
        vec3 n = normalize(facing);
        // a cliff takes the light of the open ground in front of it.
        // it sees one row of that picture from its foot to its top, so soft shadows look better there than sharp ones.
        float upright = smoothstep(.12, .5, 1. - n.y);
        vec2 front = world.xz + n.xz * upright * 5.;
        vec3 plan = texture(sunShade, (front - sunAtlas.xy) * sunAtlas.zw, upright * 3.5).rgb;
        vec3 grass = texture(earth, vec3(world.xz / 15., 1.)).rgb;
        vec3 soil = texture(earth, vec3(world.xz / 4.3, 2.)).rgb;
        // dry earth, then straw, then green.
        float lush = clamp(plan.b + (grass.b - .5) * .7 + (grass.r - .5) * .4, 0., 1.);
        float bare = 1. - smoothstep(.22, .42, lush);
        vec3 r = mix(grass, soil, bare);
        vec3 colour = mix(mix(vec3(.30, .235, .105), vec3(.115, .145, .045), smoothstep(.45, .8, lush)), vec3(.36, .255, .15), bare) * (.35 + r.r * 1.3);
        float steep = smoothstep(.30, .46, 1. - n.y + (soil.r - .5) * .25);
        // the stone lies on the true face, so that no edge pulls it long.
        vec3 face = cross(dFdx(world), dFdy(world));
        if (steep > 0.) {
          vec3 s = rock(world, face);
          r = mix(r, s, steep);
          colour = mix(colour, rockColour(s, world), steep);
        }
        // the sea keeps the foot of the land dark and wet.
        colour *= mix(vec3(1.), vec3(.36, .37, .34), 1. - smoothstep(-2.5, -1.7, world.y + (soil.r - .5) * .8));
        float beam = max(0., dot(n, sun) + .34 * (r.g - .5)) * r.g * 2.;
        vec3 lit = colour * (ambient(n) * (.12 + 1.05 * plan.g * plan.g) + sunlight * beam * smoothstep(.42, 1., plan.r) * cloudReach(world) + sunlight * vec3(.05, .036, .022) * steep);
        gl_FragColor = vec4(lit * through + added, 1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  scene.add(mesh);
  return updateBlocks;
}
