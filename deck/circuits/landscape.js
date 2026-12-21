import * as T from "../three.js";
import * as belgium from "../survey/spa-hills.js";
import * as austria from "../survey/spielberg-hills.js";
import { sun } from "../coast.js";

function decode(grid) {
  const bytes = Uint8Array.from(atob(grid.data), (c) => c.charCodeAt(0));
  const length = grid.cols * grid.rows;
  const h = new Float32Array(length);
  for (let i = 0; i < length; i++) h[i] = (bytes[i * 2] + 256 * bytes[i * 2 + 1]) * 0.1;
  const canopy = bytes.subarray(2 * length);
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

function hills(ctx, near, far) {
  const { mesh, spa } = ctx;
  const { h, cols, rows, stride } = far;
  const xyz = [],
    indices = [],
    rgb = [];
  const xMax = near.x + (near.cols - 1) * near.stride,
    zMax = near.z + (near.rows - 1) * near.stride;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const q = i + j * cols,
        x = far.x + i * stride,
        z = far.z + j * stride;
      const y = h[q];
      const slope = (h[q + 1] ?? y) - (h[q - 1] ?? y);
      const raised = (h[q + cols] ?? y) - (h[q - cols] ?? y);
      const exposure = 0.6 + 0.54 * T.MathUtils.clamp((slope + raised) / stride, -0.65, 0.65);
      const rock = spa ? 0 : T.MathUtils.smoothstep(y, 1470, 1930);
      const tint = new T.Color(spa ? 0x344835 : 0x425343)
        .lerp(new T.Color(0x949894), rock)
        .multiplyScalar(exposure);
      xyz.push(x, y, z);
      rgb.push(tint.r, tint.g, tint.b);
      if (i && j) indices.push(q - cols - 1, q - 1, q, q - cols - 1, q, q - cols);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
  g.setIndex(indices);
  const mat = new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    uniforms: {
      edges: { value: new T.Vector4(near.x, near.z, xMax, zMax) },
      haze: { value: spa ? 0.00042 : 0.000285 },
    },
    vertexShader: `
      varying vec3 ridge;
      varying vec3 surface;
      void main(){
        ridge=color;
        surface=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
        // reserve the far end of the depth buffer for the mountain range,
        // preserving the ordering of ridges beyond the normal far plane.
        float d=gl_Position.w;
        if(d>1700.){
          float range=1700.+1450.*(d-1700.)/(d-250.);
          gl_Position.z=gl_Position.w*(projectionMatrix[3].z/range-projectionMatrix[2].z);
        }
      }`,
    fragmentShader: `
      uniform vec4 edges;
      uniform float haze;
      varying vec3 ridge;
      varying vec3 surface;
      void main(){
        vec2 border=min(surface.xz-edges.xy,edges.zw-surface.xz);
        if(min(border.x,border.y)>0.) discard;
        float d=distance(cameraPosition,surface);
        float air=1.-exp(-d*haze);
        vec3 colour=mix(ridge,vec3(.47,.56,.66),.02+.86*air);
        gl_FragColor=vec4(colour,1.);
        #include <colorspace_fragment>
      }`,
  });
  const distant = mesh(g, mat);
  distant.frustumCulled = false;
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
          haze: { value: ctx.scene.fog.density },
        },
        side: T.DoubleSide,
        alphaToCoverage: true,
        vertexShader: `
      attribute vec4 trunk;
      attribute vec4 leaf;
      uniform float columns;
      varying vec2 coord;
      varying vec3 shade;
      varying float depth;
      void main(){
        vec3 toCamera=cameraPosition-trunk.xyz;
        vec3 across=normalize(vec3(toCamera.z,0.,-toCamera.x));
        vec3 p=trunk.xyz+trunk.w*(vec3(0.,position.y,0.)+across*position.x*leaf.x);
        coord=vec2((leaf.y+uv.x)/columns,uv.y);
        shade=vec3(leaf.z,leaf.z*leaf.w,leaf.z*.98)*(.41+.75*position.y);
        depth=length(toCamera);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
        fragmentShader: `
      uniform sampler2D trees;
      uniform float haze;
      varying vec2 coord;
      varying vec3 shade;
      varying float depth;
      void main(){
        vec4 texel=texture2D(trees,coord);
        float a=smoothstep(.14,.56,texel.a);
        if(a<.04) discard;
        vec3 tree=texel.rgb*shade;
        float air=1.-exp(-depth*haze*.34);
        gl_FragColor=vec4(mix(tree,vec3(.45,.54,.65),air),a);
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
  for (let j = 1; j < rows - 1; j++)
    for (let i = 1; i < cols - 1; i++) {
      const k = j * cols + i;
      if (canopy[k] < 3) continue;
      const midX = x + i * stride,
        midZ = z + j * stride;
      const density = [-1, 1, -cols, cols, -cols - 1, -cols + 1, cols - 1, cols + 1].filter(
        (d) => canopy[k + d] > 4,
      ).length;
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

export function landscape(ctx, build) {
  const { mesh, texture, spa, shade, atlas } = ctx;
  const surveys = spa ? belgium : austria;
  const near = decode(surveys.near),
    far = decode(surveys.far);
  gradeBed(ctx.track, near);
  hills(ctx, near, far);
  const { cols, rows, h, canopy, stride } = near;
  const xyz = [],
    uv = [],
    rgb = [],
    indices = [];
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
      xyz.push(x, y, z);
      uv.push(x / 16, z / 16);
      rgb.push(paint.r, paint.g, paint.b);
      if (i && j) indices.push(k - cols - 1, k - 1, k, k - cols - 1, k, k - cols);
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  mesh(
    g,
    new T.ShaderMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      uniforms: {
        grass: { value: texture("grass_path_2_Diffuse") },
        shade: { value: shade },
        atlas: { value: atlas },
        sun: { value: sun },
      },
      vertexShader: `
      varying vec3 world;
      varying vec3 paint;
      uniform vec3 sun;
      void main(){
        world=position;
        paint=color*(.62+.73*max(0.,dot(normal,sun)));
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
      fragmentShader: `
      varying vec3 world;
      varying vec3 paint;
      uniform sampler2D grass,shade;
      uniform vec4 atlas;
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
        float air=1.-exp(-distance(cameraPosition,world)*.00035);
        gl_FragColor=vec4(mix(land,vec3(.45,.54,.65),air),1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  build(near.value, (x, z) => near.value(x, z, canopy));
  vegetation(ctx, near, ctx.built);
}
