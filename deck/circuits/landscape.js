import { gradeStand } from "./sites.js";
import * as T from "../three.js";
import * as belgium from "../survey/spa-hills.js";
import * as austria from "../survey/spielberg-hills.js";
import { sun } from "../coast.js";

// light scattered along the view ray needs to agree on the near slopes,
// the trees and the distant hills, especially when looking into the sun.
const atmosphere = `
  uniform vec3 sun;
  uniform float haze;
  varying vec4 air;
  void atmosphere(vec3 ray){
    float d=length(ray);
    float glare=pow(max(0.,dot(normalize(ray),sun)),6.);
    vec3 mist=mix(vec3(.214,.29,.405),vec3(.43,.54,.65),smoothstep(6000.,25000.,d));
    air=vec4(mist+vec3(.3,.25,.19)*glare,1.-exp(-d*haze));
  }`;

const daylight = (spa) => ({
  haze: { value: spa ? 0.00036 : 0.00011 },
  sun: { value: sun },
});

function decode(grid) {
  const raw = atob(grid.data);
  const length = grid.cols * grid.rows;
  const h = new Float32Array(length);
  const canopy = new Uint8Array(length);
  for (let i = 0; i < length; i++) {
    h[i] = (raw.charCodeAt(2 * i) + 256 * raw.charCodeAt(2 * i + 1)) * 0.1;
    canopy[i] = raw.charCodeAt(2 * length + i);
  }
  const value = (x, z, arr = h) => {
    const i = T.MathUtils.clamp((x - grid.x) / grid.stride, 0, grid.cols - 1.001);
    const j = T.MathUtils.clamp((z - grid.z) / grid.stride, 0, grid.rows - 1.001);
    const u = Math.floor(i),
      v = Math.floor(j),
      k = u + v * grid.cols;
    // interpolate on the two actual triangles so spectators can stand on
    // steep embankments without floating above the ground between samples.
    const a = i - u,
      b = j - v;
    const other = arr[k + (a > b ? 1 : grid.cols)];
    return arr[k] * (1 - Math.max(a, b)) + arr[k + grid.cols + 1] * Math.min(a, b) + other * Math.abs(a - b);
  };
  return { ...grid, h, canopy, value };
}

// remove the low resolution terrain triangles underneath each road cross
// section. the denser banked strip supplies the ground right to the armco.
function gradeBed(track, grid) {
  const { cols, rows, h, canopy, stride } = grid;
  const nearest = new Float32Array(h.length).fill(Infinity);
  const ceiling = new Float32Array(h.length).fill(Infinity);
  const original = h.slice();
  for (let i = 0; i < track.points.length; i += 2) {
    const p = track.points[i],
      sn = Math.sin(p.h),
      cs = Math.cos(p.h);
    const u = Math.round((p.x - grid.x) / stride),
      v = Math.round((p.z - grid.z) / stride);
    const area = Math.ceil(Math.max(p.left.wall, p.right.wall) / stride) + 3;
    for (let j = Math.max(0, v - area); j <= Math.min(rows - 1, v + area); j++) {
      for (let k = Math.max(0, u - area); k <= Math.min(cols - 1, u + area); k++) {
        const dx = grid.x + k * stride - p.x,
          dz = grid.z + j * stride - p.z;
        const d2 = dx * dx + dz * dz,
          idx = j * cols + k;
        const side = dx * cs + dz * sn,
          forward = dx * sn - dz * cs;
        const wall = (side < 0 ? p.left : p.right).wall;
        const y = p.y + p.bank * side + forward * p.grade;
        // a grid cell can support two sides of a hairpin. keep it below
        // both aprons even when the higher ribbon is closer to this vertex.
        if (Math.abs(forward) < stride && Math.abs(side) < wall + stride) {
          ceiling[idx] = Math.min(ceiling[idx], y - 1.25);
        }
        if (d2 >= nearest[idx]) continue;
        nearest[idx] = d2;
        const outside = Math.sqrt(d2) - wall;
        if (outside < 14) canopy[idx] = 0;
        if (outside > 28) continue;
        const target = y - (outside < 2 ? 1.6 : 1.05);
        const blend = T.MathUtils.smoothstep(outside, 13, 27);
        h[idx] = T.MathUtils.lerp(target, original[idx], blend);
      }
    }
  }
  for (let i = 0; i < h.length; i++) h[i] = Math.min(h[i], ceiling[i]);
}

// share the survey buffers and normals across tile edges. three can reject
// whole sections of the valley behind the player using each tile's bounds.
function terrain(mesh, grid, source, material) {
  const { cols, rows } = grid;
  const { position } = source.attributes;
  const point = new T.Vector3();
  const span = 64;
  for (let z = 0; z < rows - 1; z += span) {
    for (let x = 0; x < cols - 1; x += span) {
      const tile = new T.BufferGeometry();
      for (const [name, attr] of Object.entries(source.attributes)) tile.setAttribute(name, attr);
      const bounds = new T.Box3();
      const triangles = [];
      for (let j = z; j <= Math.min(z + span, rows - 1); j++) {
        for (let i = x; i <= Math.min(x + span, cols - 1); i++) {
          const k = i + j * cols;
          bounds.expandByPoint(point.fromBufferAttribute(position, k));
          if (i > x && j > z) triangles.push(k - cols - 1, k - 1, k, k - cols - 1, k, k - cols);
        }
      }
      tile.setIndex(triangles);
      tile.boundingSphere = bounds.getBoundingSphere(new T.Sphere());
      mesh(tile, material);
    }
  }
}

function hills(ctx, near, far) {
  const { mesh, spa } = ctx;
  const { h, cols, rows, stride } = far;
  const woodland = new T.Color(spa ? 0x344835 : 0x263d36);
  const meadow = new T.Color(0x869652);
  const rock = new T.Color(0x928a82);
  const tint = new T.Color();
  const xyz = new T.BufferAttribute(new Float32Array(3 * h.length), 3);
  const rgb = new T.BufferAttribute(new Float32Array(3 * h.length), 3);
  const xMax = near.x + (near.cols - 1) * near.stride,
    zMax = near.z + (near.rows - 1) * near.stride;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const q = i + j * cols,
        x = far.x + i * stride,
        z = far.z + j * stride;
      const y = h[q];
      const slope = (i + 1 < cols ? h[q + 1] : y) - (i > 0 ? h[q - 1] : y);
      const raised = (h[q + cols] ?? y) - (h[q - cols] ?? y);
      const light = sun.y - (slope * sun.x + raised * sun.z) / (2 * stride);
      // each far cell packs three bits of vegetation and five of brightness.
      const cover = far.canopy[q];
      const green = (cover >> 5) / 7;
      const bright = (cover & 31) / 31;
      const open = T.MathUtils.smoothstep(bright, 0.33, 0.79);
      const bare = Math.max(
        1 - T.MathUtils.smoothstep(green, 0.2, 0.66),
        T.MathUtils.smoothstep(y, 1650, 2050),
      );
      tint
        .copy(woodland)
        .lerp(meadow, open)
        .lerp(rock, bare * open)
        .multiplyScalar((0.47 + bright) * (0.3 + 1.12 * Math.max(0, light)));
      xyz.setXYZ(q, x, y, z);
      rgb.setXYZ(q, tint.r, tint.g, tint.b);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", xyz);
  g.setAttribute("color", rgb);
  const mat = new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    uniforms: {
      edges: { value: new T.Vector4(near.x, near.z, xMax, zMax) },
      ...daylight(spa),
      detail: { value: ctx.texture("grass_path_2_Diffuse") },
    },
    vertexShader: `
      varying vec3 ridge;
      varying vec3 surface;
      ${atmosphere}
      void main(){
        ridge=color;
        surface=position;
        atmosphere(position-cameraPosition);
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform vec4 edges;
      uniform sampler2D detail;
      varying vec4 air;
      varying vec3 ridge;
      varying vec3 surface;
      void main(){
        vec2 border=min(surface.xz-edges.xy,edges.zw-surface.xz);
        if(min(border.x,border.y)>0.) discard;
        float canopy=texture2D(detail,surface.xz/730.).g;
        float shadow=texture2D(detail,surface.xz/4900.).g;
        vec3 ground=ridge*clamp(.4+canopy*2.+shadow*1.6,.52,1.53);
        vec3 colour=mix(ground,air.rgb,air.a);
        gl_FragColor=vec4(colour,1.);
        #include <colorspace_fragment>
      }`,
  });
  terrain(mesh, far, g, mat);
}

// the height above ground in the surface survey locates real stands of
// trees. suppress isolated returns from gantries and paddock structures.
function vegetation(ctx, near, blocked) {
  const { x, z, stride, canopy, cols, rows } = near;
  const { mesh, texture, random, shadow, spa } = ctx;
  const groups = new Map();
  const firs = texture("firs");
  const mats = [firs, texture("tree_small_02"), texture("island_tree_02")].map(
    (image, i) =>
      new T.ShaderMaterial({
        uniforms: {
          trees: { value: image },
          columns: { value: i === 0 ? 3 : 1 },
          ...daylight(spa),
        },
        side: T.DoubleSide,
        alphaToCoverage: true,
        vertexShader: `
      attribute vec4 trunk;
      attribute vec4 leaf;
      uniform float columns;
      varying vec2 coord;
      varying vec3 shade;
      ${atmosphere}
      void main(){
        vec3 toCamera=cameraPosition-trunk.xyz;
        vec3 across=normalize(vec3(toCamera.z,0.,-toCamera.x));
        vec3 p=trunk.xyz+trunk.w*(vec3(0.,position.y,0.)+across*position.x*leaf.x);
        coord=vec2((leaf.y+uv.x)/columns,uv.y);
        shade=vec3(leaf.z,leaf.z*leaf.w,leaf.z*.98)*(.41+.75*position.y);
        atmosphere(-toCamera);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
        fragmentShader: `
      uniform sampler2D trees;
      varying vec2 coord;
      varying vec3 shade;
      varying vec4 air;
      void main(){
        vec4 texel=texture2D(trees,coord);
        float a=smoothstep(.14,.56,texel.a);
        if(a<.04) discard;
        vec3 tree=texel.rgb*shade;
        gl_FragColor=vec4(mix(tree,air.rgb,air.a),a);
        #include <colorspace_fragment>
      }`,
      }),
  );
  function plant(px, pz, height, type) {
    const y = near.value(px, pz) - 0.65;
    const key = type + ":" + Math.floor(px / 345) + ":" + Math.floor(pz / 345);
    if (!groups.has(key)) groups.set(key, { pos: [], leaf: [], type, box: new T.Box3() });
    const group = groups.get(key);
    group.box.expandByPoint(new T.Vector3(px, y, pz));
    const width = type ? 1 : random() * 0.15 + 0.43;
    const brightness = (0.55 + 0.6 * random()) * (type ? 0.55 : 1.18);
    group.pos.push(px, y, pz, height);
    group.leaf.push(
      random() < 0.5 ? width : -width,
      type ? 0 : random() < 0.64 ? 0 : random() < 0.84 ? 1 : 2,
      brightness,
      0.86 + 0.29 * random(),
    );
    if (height > 6) shadow({ x: px, z: pz }, height * 0.48, height * 0.44, height * 0.49, 0.28, true);
  }
  const neighbours = [-1, 1, -cols, cols, -cols - 1, -cols + 1, cols - 1, cols + 1];
  for (let j = 1; j < rows - 1; j++)
    for (let i = 1; i < cols - 1; i++) {
      const k = j * cols + i;
      if (canopy[k] < 3) continue;
      const midX = x + i * stride,
        midZ = z + j * stride;
      let density = 0;
      for (const d of neighbours) if (canopy[k + d] > 4) density++;
      if (density < 3 || (density < 5 && canopy[k] < 7)) continue;
      const count = density > 5 ? 3 : 2;
      for (let n = 0; n < count; n++) {
        const px = midX + (random() - 0.5) * stride,
          pz = midZ + (random() - 0.5) * stride;
        if (blocked(px, pz)) continue;
        const height = Math.min(canopy[k], 32) * (0.77 + random() * 0.41);
        const conifer = height > 10 && random() < (spa ? 0.86 : 0.78);
        plant(px, pz, conifer ? height : Math.min(height, 17), conifer ? 0 : random() < 0.55 ? 1 : 2);
      }
    }
  for (const { pos, leaf, type, box } of groups.values()) {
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

// the terrain samples form a regular grid. use the gradient at the vertex
// so sunlight on a hillside is independent of the diagonal of the cell.
function normals(position, cols, rows, stride) {
  const result = new T.BufferAttribute(new Float32Array(position.count * 3), 3);
  const n = new T.Vector3();
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      const left = i ? k - 1 : k,
        right = i < cols - 1 ? k + 1 : k;
      const top = j ? k - cols : k,
        bottom = j < rows - 1 ? k + cols : k;
      const dx = (position.getY(right) - position.getY(left)) / (right - left);
      const dz = (position.getY(bottom) - position.getY(top)) / ((bottom - top) / cols);
      n.set(-dx, stride, -dz).normalize();
      result.setXYZ(k, n.x, n.y, n.z);
    }
  }
  return result;
}

export function landscape(ctx, build) {
  const { mesh, texture, spa, shade, atlas } = ctx;
  const surveys = spa ? belgium : austria;
  const near = decode(surveys.near),
    far = decode(surveys.far);
  gradeBed(ctx.track, near);
  gradeStand(ctx.track, near);
  hills(ctx, near, far);
  const { cols, rows, h, canopy, stride } = near;
  const xyz = new T.BufferAttribute(new Float32Array(3 * h.length), 3);
  const rgb = new T.BufferAttribute(new Float32Array(3 * h.length), 3);
  const paint = new T.Color(),
    forest = new T.Color(0x252f20);
  const grass = new T.Color(spa ? 0x91a44e : 0x9eb852);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const x = near.x + i * stride,
        z = near.z + j * stride,
        k = i + j * cols;
      const border = Math.min(i, j, cols - i - 1, rows - j - 1);
      const y = T.MathUtils.lerp(far.value(x, z), h[k], T.MathUtils.smoothstep(border, 0, 7));
      const green = T.MathUtils.clamp(canopy[k] / 11, 0, 1);
      paint
        .copy(grass)
        .lerp(forest, green)
        .multiplyScalar(
          0.89 + 0.09 * Math.sin(0.057 * z + 0.025 * x) + 0.12 * Math.cos(0.015 * x - 0.044 * z),
        );
      xyz.setXYZ(k, x, y, z);
      rgb.setXYZ(k, paint.r, paint.g, paint.b);
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", xyz);
  g.setAttribute("color", rgb);
  g.setAttribute("normal", normals(xyz, cols, rows, stride));
  terrain(
    mesh,
    near,
    g,
    new T.ShaderMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      uniforms: {
        grass: { value: texture("grass_path_2_Diffuse") },
        shade: { value: shade },
        atlas: { value: atlas },
        ...daylight(spa),
      },
      vertexShader: `
      varying vec3 world;
      varying vec3 paint;
      ${atmosphere}
      void main(){
        world=position;
        atmosphere(world-cameraPosition);
        paint=color*(.62+.73*max(0.,dot(normal,sun)));
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
      fragmentShader: `
      varying vec3 world;
      varying vec3 paint;
      uniform sampler2D grass,shade;
      uniform vec4 atlas;
      varying vec4 air;
      void main(){
        float detail=texture2D(grass,world.xz/18.).g;
        float grain=texture2D(grass,world.xz/94.).g;
        vec2 uv=(world.xz-atlas.xy)*atlas.zw;
        vec3 yard=texture2D(shade,uv).rgb;
        vec2 ink=yard.gb/max(.018,yard.r);
        vec3 land=paint*(.23+1.9*detail+1.3*grain);
        vec3 pavement=vec3(.81,.89,.97)*(.052+ink.y*.35)*(.74+1.6*detail+.9*grain);
        float fade=1.-smoothstep(.488,.5,max(abs(uv.x-.5),abs(uv.y-.5)));
        land=mix(land,pavement,ink.x*fade)*mix(.29,1.,yard.r);
        gl_FragColor=vec4(mix(land,air.rgb,air.a),1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  build(near.value, (x, z) => near.value(x, z, canopy));
  vegetation(ctx, near, ctx.built);
}
