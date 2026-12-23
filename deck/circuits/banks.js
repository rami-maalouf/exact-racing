import * as T from "../three.js";
import { wind } from "../wind.js";
import { local, anchor } from "./kit.js";

// a few strips of cloth can share one material across the hills and roofs.
// the pole edge stays fixed. the loose edge folds in the wind, and hangs in a lull.
function flags(ctx) {
  const cloth = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { ...wind },
    vertexShader: `
      #include <wind>
      varying vec2 cloth;
      varying float light;
      void main() {
        vec3 p=position;
        // a passing car pulls at the cloth as well.
        float push=length(breeze*gust(p.xz)+.1*wake(p.xz,220.))*2.3;
        float end=uv.x, t=flutter*7.6-7.*end+.24*p.x+.12*p.z;
        float fold=sin(t)+.4*sin(1.9*t-flutter*2.3+4.*uv.y), taut=smoothstep(.2,1.3,push);
        p.xz+=vec2(-.14,.18)*end*fold*min(1.4,.35+.6*push);
        p.xz-=vec2(.32,.26)*end*end*(1.-taut);
        p.y+=end*(.09*cos(t*1.24)-(.75-.6*taut)*end);
        light=.76+.19*cos(t)*min(1.,.3+.6*push);
        cloth=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec2 cloth;
      varying float light;
      void main() {
        vec3 red=vec3(.79,.013,.031), white=vec3(.91,.91,.86);
        float y=mod(cloth.y,2.);
        vec3 paint=y>.666?red:y>.333?white:cloth.y>3.?vec3(.017,.075,.31):red;
        if(cloth.y<1.)paint=cloth.x<.33?vec3(.017):cloth.x<.667?vec3(1.,.69,.01):red;
        gl_FragColor=vec4(paint*light,1.);
        #include <colorspace_fragment>
      }`,
  });
  function place(p, height, size, guest = false) {
    ctx.beam(local(p, 0, -0.18), local(p, 0, height), 0.066, 0xb1b4b7, true, 425);
    const point = (u, v) =>
      new T.Vector3(p.x + size * 1.12 * u, p.y + height - 0.06 + (v - 1) * size, p.z + size * 0.91 * u);
    const offset = guest ? 4 : ctx.spa ? 0 : 2;
    for (let k = 0; k < 10; k++) {
      const a = k / 10,
        b = (k + 1) / 10;
      ctx.quad(cloth, point(a, 0), point(b, 0), point(b, 1), point(a, 1), a, offset, 0.1, 1, 425);
    }
  }
  return place;
}

export function banks(ctx, crowd, ground, trees) {
  const { spa, track, random } = ctx;
  const flag = flags(ctx);
  // the spectator bank inside eau rouge has a short concrete terrace between
  // the service road and the catch fence, immediately below the steeper slope.
  if (spa) {
    for (let s = 967; s < 1039; s += 6) {
      const p = track.at(s);
      const base = anchor(p, -p.left.wall - 2.35);
      const before = track.at(s - 3),
        after = track.at(s + 3);
      const a = anchor(before, -before.left.wall - 2.35),
        b = anchor(after, -after.left.wall - 2.35);
      base.h = Math.atan2(b.x - a.x, a.z - b.z);
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      ctx.clear(base, 8, length);
      for (let j = 0; j < 6; j++) {
        const rise = 0.54 + 0.22 * j;
        ctx.block(base, -j * 0.9, 0, -2.8, 1.06, rise + 2.8, length + 0.19, 0x747475);
        for (let d = 0.31; d < length; d += 0.65) {
          if (random() < 0.13) continue;
          crowd.seat(base, -j * 0.9, d - length / 2, base.y + rise, 1.52 + 0.3 * random());
        }
      }
      if (s % 24 === 7) flag({ ...local(base, -3.8, 1.4), h: base.h }, 4.35, 1.11, s === 991);
    }
    crowd.finish(520);
  }
  // vary spacing along the slopes and leave service roads and forest clear.
  const slopes = spa
    ? [
        [1104, 1198, -1, 18, 45],
        [2980, 3072, -1, 21, 33],
        [3714, 3870, 1, 15, 36],
      ]
    : [
        [1016, 1130, -1, 22, 38],
        [1540, 1760, -1, 18, 35],
        [1892, 2190, -1, 19, 44],
      ];
  for (const [from, to, side, inner, outer] of slopes) {
    let count = 0,
      last = from;
    for (let s = from; s < to; s += 0.82) {
      const p = track.at(s);
      const wall = side < 0 ? p.left.wall : p.right.wall;
      const aisle = (s - from) % 29;
      if (aisle < 2.5) continue;
      for (let k = inner; k < outer; k += 1.29) {
        if (random() < 0.34) continue;
        const d = side * (wall + k + 0.75 * random());
        const q = local(p, d, 0, random() * 0.66);
        if (ctx.built(q.x, q.z) || trees(q.x, q.z) > 5) continue;
        q.y = ground(q.x, q.z);
        if (q.y < p.y + 0.4) continue;
        q.h = p.h + (random() - 0.5) * 0.45;
        crowd.seat(q, 0, 0, q.y - 0.05, 1.48 + 0.32 * random());
        count++;
        if (s - last > 24 && k < inner + 10) {
          flag(q, 3.7 + random(), 1.35, random() < 0.36);
          last = s;
        }
      }
    }
    if (count) crowd.finish(550);
  }
  if (!spa) {
    for (let i = 0; i < 7; i++) {
      const p = track.at(-12 + 43.4 * i);
      const roof = anchor(p, 22.12, (p.right.wall - 22.12) * p.bank + (i < 3 ? 10.85 : 12.87));
      flag(roof, 5.3, 1.5);
    }
  }
}
