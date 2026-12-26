import * as T from "../../three.js";
import { panel } from "../../armco.js";
import * as survey from "../../survey/miami-paint.js";

// the turquoise fields beside the road, their white words and the dark palms in them. the fields and the places of the
// words are measured in the picture of november 2025. the strokes of the word and of the palms are our own.

// the word and one palm crown, in white on black: red is the word, green the palm.
const art = () =>
  panel(1024, 512, (c) => {
    c.fillStyle = "#000";
    c.fillRect(0, 0, 1024, 512);
    c.globalCompositeOperation = "lighter";
    c.strokeStyle = "#f00";
    c.lineCap = c.lineJoin = "round";
    // a word written with a broad brush, slanted and without a pause between the letters.
    const stroke = (width, ...points) => {
      c.lineWidth = width;
      c.beginPath();
      c.moveTo(points[0], points[1]);
      for (let i = 2; i < points.length; i += 4) c.quadraticCurveTo(points[i], points[i + 1], points[i + 2], points[i + 3]);
      c.stroke();
    };
    c.save();
    c.beginPath();
    c.rect(0, 0, 1024, 256);
    c.clip();
    stroke(21, 34, 226, 92, 150, 148, 28, 150, 110, 168, 178, 214, 110, 268, 26, 268, 130, 262, 214, 276, 232, 318, 196);
    stroke(17, 318, 196, 346, 160, 372, 132, 352, 196, 352, 214, 374, 234, 424, 194);
    stroke(17, 520, 134, 452, 120, 440, 190, 446, 236, 506, 176, 516, 156, 528, 132, 506, 222, 528, 222, 556, 220, 588, 186);
    stroke(17, 588, 186, 612, 150, 622, 134, 616, 176, 604, 218, 634, 146, 676, 134, 684, 160, 664, 218, 700, 142, 742, 136, 748, 160, 728, 210, 738, 236, 796, 190);
    stroke(17, 796, 190, 826, 156, 848, 132, 826, 196, 826, 214, 846, 232, 910, 180);
    for (const x of [392, 872]) stroke(23, x, 78, x + 3, 74, x + 7, 72);
    c.restore();
    // the shadow of a crown: eleven long leaves that hang down at their ends, each a rib with a comb of thin blades.
    c.strokeStyle = "#0f0";
    c.translate(128, 384);
    for (let k = 0; k < 11; k++) {
      c.save();
      c.rotate(k * 0.571 + 0.24 * Math.sin(k * 5));
      const long = 100 + 22 * Math.sin(k * 3.1),
        turn = k % 2 ? 1 : -1,
        rib = (t) => [long * t * (1 - 0.1 * t * t), turn * 30 * t ** 2.4];
      for (let i = 0; i < 26; i++) {
        const t = 0.14 + (0.86 * i) / 25,
          [x, y] = rib(t),
          blade = 5 + 13 * Math.sin(Math.PI * Math.min(1, 0.12 + 0.86 * t));
        c.lineWidth = 1.7;
        for (const side of [-1, 1]) {
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(x + blade * 1.15, y + side * blade * 0.8 + turn * 7 * t);
          c.stroke();
        }
      }
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(0, 0);
      for (let t = 0.1; t <= 1; t += 0.1) c.lineTo(...rib(t));
      c.stroke();
      c.restore();
    }
  });

// a word runs from its first letter to its last one, in the coordinates of the world, and is so high. a palm has a middle,
// a size and a turn. both belong to a stretch of the lap.
const words = [
  [340, 420, [307.7, 201.8], [313.1, 224.5], 6.5],
  [396, 480, [339.5, 245], [317.6, 267], 7.5],
  [1500, 1660, [-597.5, 257], [-610.5, 309.5], 15],
  [3476, 3512, [871, 27], [874, 41], 5],
  [4900, 4950, [-451.5, -65.5], [-445.4, -85.5], 6.5],
];
const palms = [
  [396, 480, 366, 226, 24, 0.4],
  [396, 480, 385, 243, 22, 2.1],
  [396, 480, 349, 262, 17, 1.2],
  [1440, 1720, -626, 272, 25, 0.3],
  [1440, 1720, -560, 260, 26, 1.7],
  [1440, 1720, -578, 252, 20, 0.9],
  [1440, 1720, -634, 309, 28, 2.6],
  [1440, 1720, -640, 340, 27, 4.2],
  [1440, 1720, -622, 384, 24, 3.1],
  [4890, 4950, -478, -84, 22, 1],
  [4890, 4950, -500, -86, 19, 2.4],
  [5120, 5290, -196, -19, 17, 0.7],
  [5120, 5290, -150, -24, 14, 1.9],
];

// for each side of the lap and each metre of it: the edges of two fields.
function fields(track) {
  const wide = 2706,
    cells = new Uint16Array(wide * 2 * 4);
  for (const [row, side] of [survey.left, survey.right].entries()) {
    const used = new Uint8Array(wide);
    for (const rows of side) {
      let k = 1;
      const from = Math.ceil((rows[0][0] / track.length) * wide - 0.5),
        to = (rows.at(-1)[0] / track.length) * wide - 0.5;
      // the second field of a place, if there is one, comes later in the list.
      for (let i = from; i <= to; i++) {
        const s = ((i + 0.5) / wide) * track.length,
          p = track.at(s),
          wall = (row ? p.right : p.left).wall;
        while (k < rows.length - 1 && rows[k][0] < s) k++;
        const [s0, in0, out0] = rows[k - 1],
          [s1, in1, out1] = rows[k],
          t = Math.min(1, Math.max(0, (s - s0) / (s1 - s0)));
        let inner = in0 + (in1 - in0) * t,
          outer = out0 + (out1 - out0) * t;
        // the paint begins at the line, and most of it ends at the foot of the wall.
        if (inner < p.half + 1.8) inner = 0;
        if (outer > wall - 1.7 - 0.03 * wall) outer = wall + 2;
        const at = 4 * (row * wide + i) + 2 * used[i]++;
        if (at % 4 > 2 || used[i] > 2) continue;
        cells[at] = T.DataUtils.toHalfFloat(inner);
        cells[at + 1] = T.DataUtils.toHalfFloat(outer);
      }
    }
  }
  const map = new T.DataTexture(cells, wide, 2, T.RGBAFormat, T.HalfFloatType);
  map.wrapS = T.RepeatWrapping;
  map.needsUpdate = true;
  return map;
}

const f = (v) => v.toFixed(4);
// the way from the world into the picture of a mark: two rows that give its u and its v.
function mark([from, to], middle, along, across, [u0, v0, u1, v1], use) {
  const [a, b] = [along, across].map(([x, z]) => [x / (x * x + z * z), z / (x * x + z * z)]);
  return `if(s>${f(from)}&&s<${f(to)}) {
    vec2 q=vec2(dot(world.xz-vec2(${middle.map(f)}),vec2(${a.map(f)})),dot(world.xz-vec2(${middle.map(f)}),vec2(${b.map(f)})));
    if(max(abs(q.x),abs(q.y))<.5) {
      vec2 size=vec2(${f(u1 - u0)},${f(v1 - v0)});
      vec2 gx=vec2(dot(dx,vec2(${a.map(f)})),dot(dx,vec2(${b.map(f)})))*size,gy=vec2(dot(dy,vec2(${a.map(f)})),dot(dy,vec2(${b.map(f)})))*size;
      vec2 seen=textureGrad(art,vec2(${f(u0)},${f(v0)})+(q+.5)*size,gx,gy).rg;
      ${use}
    }
  }`;
}

export function painting(track) {
  const pictures = art();
  pictures.colorSpace = T.NoColorSpace;
  const marks = [
    ...palms.map(([from, to, x, z, size, turn]) =>
      mark([from, to], [x, z], [size * Math.cos(turn), size * Math.sin(turn)], [-size * Math.sin(turn), size * Math.cos(turn)], [0.0, 0.0, 0.25, 0.5], "shadow=max(shadow,seen.g);"),
    ),
    ...words.map(([from, to, a, b, high]) => {
      const [x, z] = [b[0] - a[0], b[1] - a[1]],
        long = Math.hypot(x, z),
        up = [(z / long) * high, (-x / long) * high];
      return mark([from, to], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], [x, z], up, [0.0, 0.5, 0.91, 1.0], "chalked=max(chalked,seen.r);");
    }),
  ].join("\n");
  return {
    uniforms: { fields: { value: fields(track) }, art: { value: pictures } },
    head: `
      uniform sampler2D fields,art;
      const vec3 sea=vec3(.035,.37,.43),orange=vec3(.78,.2,.025);`,
    // white blocks and orange ones of a metre, cut aslant.
    kerb: `
            slab=mix(white,orange,clamp(.5-(abs(mod(s+u*.55*sign(d),2.4)-1.2)-.62)/far,0.,1.));`,
    ground: `
            {
              // the asphalt goes on to the wall. where nobody races it is older and paler.
              float room=verge.y-strip.z;
              runoff=mix(colour,vec3(.125,.123,.118)*rock.z*(.62+.38*used.b),smoothstep(3.5,6.,edge)*smoothstep(6.,9.,room));
              // one sample for each two metres. a field goes straight from one to the next, and ends where it has no neighbour.
              float place=fract(s/lap)*2706.-.5;
              int first=int(floor(place)),low=d<0.?0:1;
              vec4 here=texelFetch(fields,ivec2((first+2706)%2706,low),0),next=texelFetch(fields,ivec2((first+1)%2706,low),0),field=mix(here,next,fract(place));
              vec4 near=fract(place)<.5?here:next;
              if(min(here.g,next.g)<=0.) field.rg=near.rg;
              if(min(here.a,next.a)<=0.) field.ba=near.ba;
              float cover=max(field.g>0.?beyond(x-field.r)*beyond(field.g-x):0.,field.a>0.?beyond(x-field.b)*beyond(field.a-x):0.);
              // a narrow field is a band of 90 cm along the white line, with a second thin line behind it.
              float slim=step(field.r,.01)*step(field.g-strip.z-kerb,2.6)*step(.01,field.g);
              cover*=1.-slim*beyond(outside-.95);
              if(cover>0.) {
                float shadow=0.,chalked=0.;
                ${marks}
                float worn=.86+.14*rock.z;
                // the paint is older where the cars run over it, and the rollers left a slightly uneven coat.
                vec3 coat=sea*worn*(.9+.14*used.b)*(1.-.4*rubber*(1.-smoothstep(0.,4.,outside)));
                coat=mix(coat,vec3(.012,.17,.215)*worn,.8*shadow);
                coat=mix(coat,white*worn,chalked);
                runoff=mix(runoff,coat,cover);
              }
              if(kerb<.2) runoff=mix(runoff,white*.95,slim*across(outside-1.01,.07));
            }`,
  };
}
