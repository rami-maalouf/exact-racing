import * as T from "../three.js";
import { light } from "../light.js";
import { layLand } from "./land.js";

// far land has few pixels for each vertex, so it reads the air there.
const airAhead = `
  #include <light>
  varying vec3 through, added;
  void lookThrough(vec3 world) {
    Air a = airTo(world);
    through = a.through;
    added = a.added;
  }`;

// a card for every tree of the survey that somebody on the lap can see.
async function vegetation(ctx, trees, blocked) {
  const { mesh, texture, random, shadow, turn } = ctx;
  const groups = new Map();
  const firs = texture("firs");
  const mats = [firs, texture("tree_small_02"), texture("island_tree_02")].map(
    (image, i) =>
      new T.ShaderMaterial({
        uniforms: {
          trees: { value: image },
          columns: { value: i === 0 ? 3 : 1 },
          ...light,
        },
        side: T.DoubleSide,
        vertexShader: `
      attribute vec4 trunk;
      attribute vec4 leaf;
      uniform float columns;
      varying vec2 coord;
      varying vec3 shade;
      ${airAhead}
      void main(){
        vec3 toCamera=cameraPosition-trunk.xyz;
        vec3 across=normalize(vec3(toCamera.z,0.,-toCamera.x));
        vec3 p=trunk.xyz+trunk.w*(vec3(0.,position.y,0.)+across*position.x*leaf.x);
        coord=vec2((leaf.y+uv.x)/columns,uv.y);
        shade=vec3(leaf.z,leaf.z*leaf.w,leaf.z*.98)*(.41+.75*position.y);
        lookThrough(trunk.xyz);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
        fragmentShader: `
      uniform sampler2D trees;
      varying vec2 coord;
      varying vec3 shade;
      varying vec3 through, added;
      void main(){
        vec4 texel=texture2D(trees,coord);
        float a=smoothstep(.14,.56,texel.a);
        if(a<.5) discard;
        vec3 tree=texel.rgb*shade;
        gl_FragColor=vec4(tree*through+added,1.);
        #include <colorspace_fragment>
      }`,
      }),
  );
  function plant(px, y, pz, height, type) {
    const key = type + ":" + Math.floor(px / 345) + ":" + Math.floor(pz / 345);
    if (!groups.has(key)) groups.set(key, { pos: [], leaf: [], type, box: new T.Box3() });
    const group = groups.get(key);
    group.box.expandByPoint(new T.Vector3(px, y, pz));
    const width = type ? 0.62 + 0.2 * random() : 0.43 + 0.15 * random();
    const brightness = (0.55 + 0.6 * random()) * (type ? 0.6 : 1.18);
    group.pos.push(px, y, pz, height);
    group.leaf.push(
      random() < 0.5 ? width : -width,
      type ? 0 : random() < 0.64 ? 0 : random() < 0.84 ? 1 : 2,
      brightness,
      (type ? 1.12 : 0.86) + 0.29 * random(),
    );
    if (height > 6) shadow({ x: px, z: pz }, height * 0.48, height * 0.44, height * 0.49, 0.28, true);
  }
  for (const [i, [x, y, z, height, leafy]] of trees.entries()) {
    if (i % 256 === 0) await turn();
    if (!blocked(x, z)) plant(x, y, z, height, leafy ? (random() < 0.55 ? 1 : 2) : 0);
  }
  for (const { pos, leaf, type, box } of groups.values()) {
    await turn();
    const g = new T.InstancedBufferGeometry();
    g.setAttribute(
      "position",
      new T.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3),
    );
    g.setAttribute("uv", new T.Float32BufferAttribute([0.006, 0, 0.994, 0, 0.994, 1, 0.006, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute("trunk", new T.InstancedBufferAttribute(new Float32Array(pos), 4));
    g.setAttribute("leaf", new T.InstancedBufferAttribute(new Float32Array(leaf), 4));
    g.instanceCount = pos.length / 4;
    g.boundingSphere = box.expandByScalar(32).getBoundingSphere(new T.Sphere());
    mesh(g, mats[type], 1540);
  }
}

export async function landscape(ctx, build) {
  const { land } = ctx,
    show = layLand(ctx, land);
  // people keep out of the trees.
  const spot = (x, z) => Math.floor(x / 4) + ":" + Math.floor(z / 4);
  const taken = new Set(land.trees.map(([x, , z]) => spot(x, z)));
  await build(land.ground, (x, z) => (taken.has(spot(x, z)) ? 9 : 0));
  await vegetation(ctx, land.trees, ctx.built);
  return show;
}
