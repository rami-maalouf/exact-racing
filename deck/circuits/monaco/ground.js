import * as T from "../../three.js";
import { light } from "../../light.js";
import { facing } from "../../patches.js";

// tools/monaco/land.py wrote whole numbers as steps from one to the next, one plane for each of their bytes.
function numbers(bytes, width, columns) {
  const total = bytes.length / width, rows = total / columns, out = new Int32Array(total);
  for (let c = 0; c < columns; c++)
    for (let i = 0, sum = 0; i < rows; i++) {
      let step = 0;
      for (let k = 0; k < width; k++) step |= bytes[k * total + c * rows + i] << (8 * k);
      sum += (step << (32 - 8 * width)) >> (32 - 8 * width);
      out[i * columns + c] = sum;
    }
  return out;
}

const vertexShader = `
  varying vec3 world, facing;
  void main() {
    world = position;
    facing = normal;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
  }`;

const fragmentShader = `
  #include <light>
  uniform sampler2D near, far, lawn;
  uniform vec4 nearBox, farBox;
  varying vec3 world, facing;
  void main() {
    vec2 at = (world.xz - nearBox.xy) * nearBox.zw, edge = min(at, 1. - at) / nearBox.zw;
    vec3 colour = texture2D(far, (world.xz - farBox.xy) * farBox.zw).rgb * .9;
    // from the air the bare limestone of the mountain is almost white, and from the port it would look like snow.
    float bright = max(colour.g, .001);
    colour *= mix(1., (.13 + .3 * max(0., bright - .13)) / bright, step(.13, bright) * smoothstep(60., 140., world.y));
    float inside = smoothstep(0., 40., min(edge.x, edge.y));
    if (inside > 0.) {
      vec3 seen = texture2D(near, at).rgb;
      // the photograph has half a metre for each point. closer to the eye the grain of stone and leaves goes on.
      float grain = texture2D(lawn, world.xz / 3.1).g + texture2D(lawn, world.zx / 11.7).g;
      colour = mix(colour, seen * (.62 + .37 * grain), inside);
    }
    vec3 n = normalize(facing), side = normalize(cross(dFdx(world), dFdy(world)));
    // from above a steep slope is only a line, so it has the pale stone of the walls, in courses. a rock is made of
    // triangles some metres wide, so one that lies flat between steep ones is stone too.
    float steep = 1. - smoothstep(.5, .72, min(abs(side.y), n.y));
    if (steep > 0. && world.y < 90.) {
      vec2 on = vec2(abs(side.x) > abs(side.z) ? world.z : world.x, world.y);
      float row = floor(on.y / .45), joint = min(stripeless(on.y / .45), stripeless(on.x / 1.1 + .5 * row));
      float grain = texture2D(lawn, on / 2.3).g;
      vec3 stone = vec3(.42, .38, .31) * (.7 + .55 * grain) * mix(.78, 1., joint);
      colour = mix(colour, stone * mix(.55, 1., smoothstep(.2, 1.1, world.y)), steep);
      // a wall takes the light of its own plane, and a rock the soft light over all its triangles.
      vec3 plane = side * sign(dot(side, cameraPosition - world));
      n = normalize(mix(n, plane, steep * smoothstep(.55, .8, n.y)));
    }
    vec2 open = reach(world);
    vec3 shine = ambient(n) * open.y + sunlight * (max(0., dot(n, sun)) * open.x);
    gl_FragColor = vec4(air(colour * shine, world), 1.);
    #include <colorspace_fragment>
  }`.replace("void main", `
  float stripeless(float v) {
    float wide = fwidth(v) + .03, line = abs(fract(v) - .5);
    return mix(1., smoothstep(0., wide, .5 - line), clamp(1.4 - 3. * wide, 0., 1.));
  }
  void main`);

export function ground(ctx, { parts, cuts, near, far, pictures }) {
  const flat = numbers(parts.corners, 4, 3), index = new Uint16Array(numbers(parts.faces, 3, 3));
  const position = new Float32Array(flat.length);
  for (let i = 0; i < flat.length; i += 3) {
    position[i] = flat[i] / 100;
    position[i + 1] = flat[i + 2] / 100;
    position[i + 2] = flat[i + 1] / 100;
  }
  const shape = new T.BufferGeometry();
  shape.setAttribute("position", new T.BufferAttribute(position, 3));
  shape.setAttribute("normal", new T.BufferAttribute(facing(position, index), 3));
  shape.setIndex(new T.BufferAttribute(index, 1));
  const material = new T.ShaderMaterial({
    uniforms: {
      ...light,
      near: { value: pictures.near },
      far: { value: pictures.far },
      lawn: { value: ctx.texture("lawn") },
      nearBox: { value: new T.Vector4(...near) },
      farBox: { value: new T.Vector4(...far) },
    },
    vertexShader,
    fragmentShader,
  });
  const patches = cuts.slice(1).map((end, k) => ({ start: cuts[k], count: end - cuts[k] }));
  ctx.spread(shape, material, patches).name = "ground";

  // the height of the ground at a place: that of the nearest corner, which stands less than 3 m away beside the road.
  const cells = new Map(), cell = (x, z) => Math.floor(x / 6) * 65536 + Math.floor(z / 6);
  for (let i = 0; i < position.length; i += 3) {
    const key = cell(position[i], position[i + 2]);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(i);
  }
  return (x, z) => {
    let best = Infinity, high = 0;
    for (const a of [-6, 0, 6])
      for (const b of [-6, 0, 6])
        for (const i of cells.get(cell(x + a, z + b)) ?? []) {
          const away = (position[i] - x) ** 2 + (position[i + 2] - z) ** 2;
          if (away < best) [best, high] = [away, position[i + 1]];
        }
    return high;
  };
}
