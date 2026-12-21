import * as T from "./three.js";
import { sun } from "./coast.js";

// bake the small slide and lock-up marks once. the shader moves this strip along
// a smoothed line through each bend and fades it out on open straights.
export function rubberMap() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 2048;
  const c = canvas.getContext("2d");
  let seed = 2716;
  const random = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296;
  c.fillStyle = "#fff";
  c.fillRect(0, 0, 512, 2048);
  c.lineCap = "round";
  for (let i = 0; i < 650; i++) {
    const drift = (random() - 0.5) * 49;
    const lane = (random() + random() - 1) * 135;
    const y = random() * 2048;
    const length = 42 + random() ** 2 * 1250;
    const strength = random() ** 6 * 0.17 + 0.006;
    const width = 1 + random() * 12;
    c.strokeStyle = "rgba(0,0,0," + strength + ")";
    c.lineWidth = width;
    for (const side of [-1, 1]) {
      const x = 256 + lane + side * 46;
      for (const start of [y, y - 2048]) {
        c.beginPath();
        c.moveTo(x, start);
        c.quadraticCurveTo(x, start + 0.6 * length, x + drift, start + length);
        c.stroke();
      }
    }
  }
  // small clumps of rubber collect just outside the regular wheel paths.
  c.fillStyle = "#00ffff";
  for (let i = 0; i < 2800; i++) {
    const x = (i % 2 ? 1 : -1) * (101 + random() * 137);
    const w = 0.25 + random() ** 3 * 2.2;
    c.fillRect(256 + x, random() * 2048, w, 0.52 + w * 0.82);
  }
  const map = new T.CanvasTexture(canvas);
  map.wrapT = T.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}

export function pavement(track, { texture, mesh, offset, shadows }) {
  const pos = [],
    indices = [],
    road = [];
  const n = track.points.length;
  // local coordinates are metres. keeping longitudinal distance continuous
  // through the lap seam stops texture motion as a car crosses the start line.
  for (let i = 0; i <= n; i++) {
    const p = track.points[i % n],
      s = i * track.step;
    const bend = (d) => track.at(s + d).bend;
    const curve = (bend(-18) + bend(-9) + p.bend + bend(9) + bend(18)) * 0.2;
    const future = (bend(34) + bend(54) + bend(70)) / 3;
    const line = 4.75 * Math.tanh(curve * 101 - future * 75 - bend(-54) * 35);
    const intensity = Math.min(1, 0.43 + Math.abs(curve) * 42 + Math.abs(future) * 27);
    for (const x of [-12.45, 12.45]) {
      const [a, b] = offset(p, x);
      pos.push(a, 0, b);
      road.push(x, (s * 2400) / track.length, line, intensity);
    }
    const k = i * 2;
    if (i) indices.push(k - 2, k - 1, k + 1, k - 2, k + 1, k);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("road", new T.Float32BufferAttribute(road, 4));
  geo.setIndex(indices);
  const grain = texture("clean_asphalt_normal");
  grain.colorSpace = T.NoColorSpace;
  mesh(
    geo,
    new T.ShaderMaterial({
      uniforms: {
        gravel: { value: texture("gravel") },
        base: { value: texture("clean_asphalt") },
        aggregate: { value: texture("asphalt_track") },
        grain: { value: grain },
        wear: { value: rubberMap() },
        shade: { value: shadows },
        sun: { value: sun },
      },
      vertexShader: `
      attribute vec4 road;
      varying vec4 pavement;
      varying vec3 world;
      void main() {
        pavement = road;
        world = position;
        gl_Position = projectionMatrix * viewMatrix * vec4(position,1.);
      }`,
      fragmentShader: `
      varying vec4 pavement;
      varying vec3 world;
      uniform sampler2D base, aggregate, grain, wear, shade, gravel;
      uniform vec3 sun;
      void main() {
        vec2 p = pavement.xy;
        float x = abs(p.x);
        vec3 view = normalize(cameraPosition-world);
        vec3 grit = texture2D(aggregate,p/3.).rgb;
        vec3 stone = texture2D(base,p/8.).rgb;
        vec2 relief = texture2D(grain,p/3.).rg-.5;
        float coarse = texture2D(base,p/32.).r;
        float fine = clamp(grit.r*39.+.15,.49,1.56);
        vec3 tarmac = stone*vec3(1.37,1.34,1.35) * fine * (coarse*4.+.76);
        float joint = abs(fract((p.x+.03*fine)/5.)-.5);
        tarmac *= 1.-.16*(1.-smoothstep(.001,.007,joint));

        vec2 groove = vec2((p.x-pavement.z)/10.+.5,p.y/80.);
        vec2 marks = texture2D(wear,groove).rg;
        float worn = 1.-marks.g;
        float rubber = worn * pavement.w;
        tarmac *= 1.-.76*rubber;
        tarmac *= 1.-.82*max(0.,marks.g-marks.r)*pavement.w;
        float edge = x+.024*(fine-1.);
        float aa = clamp(fwidth(edge),.01,.15);
        float paint = smoothstep(7.27-aa,7.27+aa,edge) * (1.-smoothstep(7.47-aa,7.47+aa,edge));
        tarmac = mix(tarmac,vec3(.72,.71,.67)*fine,paint*(1.-.32*rubber));
        if(x>=7.5) {
          float chips = smoothstep(.7,1.15,fine);
          vec3 shoulder = mix(vec3(.145,.15,.137),vec3(.08,.177,.133),smoothstep(8.6,8.85,x));

          shoulder *= .28+stone.g*8.+chips*.28;

          vec3 stones = texture2D(gravel,p/3.).rgb*vec3(2.26,2.60,3.);
          shoulder = mix(shoulder,stones,smoothstep(9.48,9.55,x+.12*fine));
          shoulder *= 1.-.48*smoothstep(11.07,12.,x);
          float stripe = smoothstep(8.85-aa,8.85+aa,edge)*(1.-smoothstep(8.95-aa,8.95+aa,edge));
          tarmac = mix(shoulder,vec3(.68,.68,.62)*fine,stripe);
        }
        float grazing = pow(1.-clamp(view.y+.26*relief.x,0.,1.),4.);
        float highlight = pow(max(.0,dot(normalize(view+sun),vec3(relief.x*.44,1.,relief.y*.44))),10.);
        tarmac += vec3(.042,.059,.074)*grazing*(1.-.54*rubber) + vec3(.148,.12,.087)*highlight;
        float cover = 1.-texture2D(shade,(world.xz+vec2(100.,400.))/800.).r;
        tarmac *= 1.-cover*vec3(1.74,1.50,1.12);
        float fog = 1.-exp(-dot(cameraPosition-world,cameraPosition-world)*.0000065);
        gl_FragColor=vec4(mix(tarmac,vec3(.565,.646,.694),fog),1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
}

// a sloping concrete lip meets the tarmac. bevels catch the sun on each slab.
export function kerbs(track, { mesh, offset, texture, groundMaterial }) {
  const positions = [],
    uv = [],
    colours = [],
    faces = [];
  const n = track.points.length;
  for (let i = 0; i < n; i++) {
    const p = track.points[i],
      q = track.points[(i + 1) % n];
    const painted = Math.abs(p.bend) >= 0.004 || Math.abs(track.at(i * track.step + 21).bend) >= 0.007;
    for (const side of [-1, 1]) {
      const colour = new T.Color(painted ? (i % 2 ? 0xe2e1dd : 0xc53624) : 0x949393);
      const base = positions.length / 3;
      const profile = [
        [7.5, 0.006],
        [7.69, 0.021],
        [8.56, 0.067],
        [8.74, 0.065],
        [8.8, 0.003],
      ];
      for (const [j, t] of [0, 0.07, 0.94, 1].entries()) {
        for (const [k, [x, y]] of profile.entries()) {
          const a = offset(p, x * side),
            b = offset(q, x * side);
          positions.push(
            a[0] + t * (b[0] - a[0]),
            y * (j === 0 ? 0.16 : 1) * (painted ? 1 : 0.46),
            a[1] + t * (b[1] - a[1]),
          );
          uv.push((x - 7.5) * 0.55, (i + t) * 0.43);
          const fade = (j === 0 ? 0.52 : 1) * (k === 0 ? 0.62 : 1);
          colours.push(colour.r * fade, colour.g * fade, colour.b * fade);
          const h = base + j * profile.length + k;
          const previous = h - profile.length;
          if (j && k) faces.push(previous - 1, previous, h, previous - 1, h, h - 1);
        }
      }
    }
  }
  const geo = new T.BufferGeometry();
  for (const [name, data, size] of [
    ["position", positions, 3],
    ["color", colours, 3],
    ["uv", uv, 2],
  ])
    geo.setAttribute(name, new T.Float32BufferAttribute(data, size));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  mesh(
    geo,
    groundMaterial({
      map: texture("concrete_wall_004_Diffuse"),
      color: new T.Color(3.3, 3.4, 3.55),
      vertexColors: true,
    }),
  );
}
