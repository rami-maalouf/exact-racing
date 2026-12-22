import * as T from "../three.js";
import { sun } from "../coast.js";
import { rubberMap } from "../surface.js";
import { panel, wires, zinc } from "../armco.js";
import { paths } from "../survey/apex.js";
import { onRoad } from "./kit.js";

function surface({ track, spa, texture, shade, atlas, scene }) {
  return new T.ShaderMaterial({
    uniforms: {
      gravel: { value: texture("gravel") },
      grass: { value: texture("grass_path_2_Diffuse") },
      base: { value: texture("clean_asphalt") },
      aggregate: { value: texture("asphalt_track") },
      grain: { value: texture("clean_asphalt_normal") },
      wear: { value: rubberMap() },
      shade: { value: shade },
      atlas: { value: atlas },
      sun: { value: sun },
      start: { value: track.start },
      lap: { value: track.length },
      haze: { value: scene.fog.density },
    },
    defines: spa ? { BELGIUM: 1 } : {},
    vertexShader: `
      attribute vec4 road;
      attribute vec4 shoulder;
      attribute float stripWidth;
      varying float bed;
      varying vec4 strip,verge;
      varying vec3 world,up;
      void main(){
        strip=road;verge=shoulder;bed=stripWidth;world=position;up=normal;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec4 strip,verge;
      varying float bed;
      varying vec3 world,up;
      uniform sampler2D gravel,grass,base,aggregate,grain,wear,shade;
      uniform vec3 sun;
      uniform vec4 atlas;
      uniform float start,lap,haze;
      const vec3 white=vec3(.78,.76,.69);
      const vec3 red=vec3(.56,.023,.018);
      const vec3 yellow=vec3(.94,.64,.019);
      const vec3 green=vec3(.018,.28,.18);
      const vec3 black=vec3(.027,.031,.036);
      float stripe(float d,float r) {
        float aa=max(.008,fwidth(d)*.55);
        return 1.-smoothstep(r-aa,r+aa,abs(d));
      }
      float segment(vec2 p,vec2 a,vec2 b) {
        vec2 axis=b-a;
        float along=clamp(dot(p-a,axis)/dot(axis,axis),0.,1.);
        return length(p-a-axis*along);
      }
      vec3 stones(float weather){
        vec3 rock=texture2D(gravel,world.xz/3.).rgb*vec3(3.82,4.78,6.12);
        return rock*(.82+weather*2.3+.062*sin(15.*strip.x+.14*strip.y));
      }
      #ifdef BELGIUM
      // measure the painted arcs from the white line. a change in the
      // width of a kerb must not move the paint on the pavement behind it.
      vec3 fan(float edge, float span, vec3 base) {
        float t=edge/max(.01,span);
        if(t>1.06) return base;
        vec3 crimson=vec3(.68,.019,.022);
        vec3 colour=t<.07?black:t<.17?red:t<.22?vec3(.29,.014,.02):
                    t<.36?crimson:t<.395?vec3(.93,.225,.21):
                    t<.51?red:t<.555?white:t<.88?yellow:t<.94?white:black;
        float stroke=max(stripe(edge-span*.745,.105),stripe(edge-span*1.03,.12));
        return mix(colour,white,stroke*.9);
      }
      vec3 spaApron(vec3 base,float s,float side,float edge,float kerb){
        float outside=edge-kerb;
        if(side<0. && s>1064. && s<1466.) {
          // the old escape road below the raidillon stand leads into
          // the long green apron along the outside of the spectator bank.
          float inner=1.6+8.*(1.-smoothstep(1208.,1282.,s));
          float width=15.*smoothstep(1184.,1276.,s)*(1.-smoothstep(1328.,1466.,s));
          if(width>0. && edge>inner && edge<inner+width) base=green;
          float span=20.5*smoothstep(1064.,1125.,s)*(1.-smoothstep(1145.,1238.,s));
          return fan(edge,span,base);
        }
        if(side>0. && s>1210. && s<1540.) {
          // pit exit from the secondary paddock meets the main road here.
          float merge=max(0.,5.3-.124*(s-1210.));
          if(s<1253.) base=mix(base,white,stripe(edge-merge,.088));
          float span=17.3*smoothstep(1243.,1338.,s)*(1.-smoothstep(1400.,1529.,s));
          float t=edge/max(.001,span);
          return t>1.?base:t<.12?black:t<.19?white:t<.48?yellow:
                 t<.54?white:t<.87?red:t<.91?white:black;
        }
        if(s>6648. && s<6955.) {
          if(side<0.){
            float flare=1.-smoothstep(2.,24.,abs(s-6757.));
            float span=(9.4+10.3*flare)*smoothstep(6648.,6675.,s)*(1.-smoothstep(6784.,6816.,s));
            return fan(edge,span,base);
          }
          if(s<6766.) return mix(base,green,smoothstep(6702.,6725.,s));
          // the entry to the pits curves away to the right of turn 19.
          float turn=1.-smoothstep(0.,50.,abs(s-6823.));
          float turnIn=6834.-.71*edge;
          if(s<turnIn){
            float d=6.7+2.8*turn-edge;
            return mix(d>0.?green:base,white,stripe(d,.106));
          }
          float span=14.7-10.2*smoothstep(6881.,6960.,s);
          float t=edge/span;
          vec3 colour=t<.17?black:t<.20?white:t<.39?black:t<.49?white:
                      t<.73?yellow:t<.78?white:t<.95?red:base;
          return mix(colour,white,stripe(edge-.65*span,.114));
        }
        if(side>0. && s>2408. && s<2464.) return base;
        if(kerb>.2 || (s>540.&&s<1060.)) return mix(base,green,.82*step(outside,1.64));
        return base;
      }
      #endif
      void main() {
        float d=strip.x,s=strip.y,x=abs(d),edge=x-strip.z;
        float border=verge.y;
        vec2 p=strip.xy;
        float grit=texture2D(aggregate,p/3.).r;
        vec3 rough=texture2D(base,p/8.).rgb;
        float fine=clamp(grit*39.+.15,.49,1.6);
        float coarse=texture2D(base,p/32.).r;
        vec3 tarmac=rough*vec3(1.32,1.30,1.32)*fine*(.78+coarse*4.);
        float weather=texture2D(base,world.xz/46.).g;
        tarmac*=clamp(.72+weather*5.,.81,1.21);
        float seam=abs(fract((d+.035*fine)/4.3)-.5);
        tarmac*=1.-.13*(1.-smoothstep(.001,.007,seam));
        vec2 marks=texture2D(wear,vec2((d-strip.w)/10.+.5,s*floor(lap/83.)/lap)).rg;
        float rubber=(1.-marks.g)*.77;
        tarmac*=1.-.76*rubber-.75*max(0.,marks.g-marks.r);
        float chips=clamp(.60+.34*fine+2.3*(rough.g-.05),.58,1.19);
        float paint=stripe(edge+.12+.022*(fine-1.),.094);
        float footprint=fwidth(s);
        #ifdef BELGIUM
          if(s>1390.&&s<2390.&&edge<0.) {
            // drainage cuts on kemmel. average them away before they alias.
            float line=abs(fract((s+.04*d)*20.)-.5);
            float groove=1.-smoothstep(.03,.095,line);
            tarmac*=1.-.36*mix(groove,.125,smoothstep(.008,.04,footprint));
          }
        #endif
        // keep the wrap discontinuity far from the stripes. derivatives
        // across that join would otherwise paint a phantom line on the road.
        float dist=s>lap*.5?s-lap:s;
        if(edge<.02 && dist>-100. && dist<start+260.){
          // timing stripe, starting line, staggered boxes and launch marks.
          paint=max(paint,max(stripe(dist,.19),stripe(dist-start,.11)));
          float grid=start-3.-dist;
          float slot=floor((grid+3.)/8.);
          float row=grid-slot*8.;
          float axis=mod(slot,2.)*4.-2.;
          float side=abs(d-axis);
          if(slot>=0. && slot<22.) {
            float nose=stripe(row+2.58,.07)*step(side,1.33);
            float foot=stripe(row-2.54,.06)*step(side,.7);
            float line=stripe(side-1.31,.063)*step(abs(row+.86),1.72);
            paint=max(paint,max(max(nose,foot),line));
            float launch=stripe(side-.89,.24)*smoothstep(-4.,-.2,row)*(1.-smoothstep(1.,3.,row));
            tarmac*=1.-launch*.25;
            tarmac=mix(tarmac,yellow*chips,stripe(row+2.04,.05)*step(side,.9));
          }
          if(d>0.&&dist>start+150.) {
            float dash=1.-step(2.5,mod(s,6.));
            paint=max(paint,dash*stripe(edge+2.35,.065));
          }
        }
        #ifndef BELGIUM
          if(d<0. && (s>3824.&&s<3948. || s>4015.&&s<4110.) && edge>-.67 && edge<0.) {
            // segmented concrete drain along the inside of the boundary stripe.
            float joint=stripe(mod(s+1.,2.)-1.,.012);
            float seam=stripe(edge+.59,.013);
            float dark=max(joint,seam)*(1.-smoothstep(.04,.27,footprint));
            vec3 drain=vec3(.14,.151,.162)*(.79+.21*fine)*(1.-.72*dark);
            tarmac=mix(tarmac,drain,smoothstep(-.61,-.58,edge));
          }
        #endif
        tarmac=mix(tarmac,white*chips,paint*(1.-.46*rubber));
        vec3 view=normalize(cameraPosition-world);
        vec2 perturb=texture2D(grain,p/3.).rg-.5;
        vec3 normal=normalize(up+vec3(perturb.x,0.,perturb.y)*.38);
        float grazing=pow(1.-clamp(dot(view,normal),0.,1.),4.);
        float highlight=pow(max(0.,dot(normalize(view+sun),normal)),18.);
        vec3 specular=vec3(.037,.051,.062)*grazing*(1.-.54*rubber)+vec3(.17,.14,.095)*highlight;
        if(edge>0.) {
          float kerb=verge.z;
          float outside=edge-kerb;
          vec3 paint2=white;
          #ifdef BELGIUM
            paint2=yellow;
          #endif
          if(outside<0.){
            float u=edge/max(.01,kerb);
            float joint=1.-smoothstep(.002,.014,min(fract(s*.5),1.-fract(s*.5)));
            float rib=sin(6.28318*(s*3.+.11*u))*(1.-smoothstep(.055,.24,footprint));
            float weight=smoothstep(.64,.92,u);
            float coat=step(.5,fract(s*.25));
            vec3 slabColor=mix(paint2,red,coat);
            #ifdef BELGIUM
              // the red outside bead caps the concrete blocks at the gravel traps.
              if(verge.w>.5 && u>.73) {
                slabColor=red*(.88+.12*rib);
                slabColor*=1.-.55*stripe(u-.74,.018);
              }
              slabColor*=1.-.28*stripe(u-.56,.006);
            #else
              if(d<0. && s>3820. && s<4112. && kerb>1.4) {
                // blue boundary stripe, a narrow red-white ledge, then the
                // dark outer kerb with paired white triangles at turns 9 and 10.
                vec3 navy=vec3(.033,.035,.103);
                float v=clamp((u-.36)/.64,0.,1.);
                float tooth=step(.5,fract(s*.5))*step(fract(s*2.),v);
                if(u<.065) slabColor=vec3(.21,.65,.93);
                else if(u>.36) slabColor=mix(navy,white,tooth);
                else slabColor=mix(white,red,step(.5,fract(s*.5)));
                float slot=abs(fract(s+.5)-.5);
                float pin=length(vec2(abs(slot-.055),abs(abs(v-.5)-.42)));
                slabColor*=1.-.27*stripe(u-.36,.012)-.64*(1.-smoothstep(.007,.021,pin));
              }
            #endif
            tarmac=slabColor*chips*(1.-.24*weight+.048*rib)*(.99-.31*joint)*(1.-.52*rubber);
            specular*=.54;
          } else if(outside<bed) {
            vec3 gravelMix=stones(weather);
            float flecks=texture2D(gravel,world.xz/1.55).r;
            tarmac=mix(gravelMix,vec3(dot(gravelMix,vec3(.3,.5,.2))),.44);
            tarmac*=clamp(.19+1.66*flecks,.28,1.2)*(.66+.34*smoothstep(0.,.21,min(outside,bed-outside)));
            specular*=.16;
          } else if(x<=verge.x) {
            vec3 runoff=tarmac*1.31;
            #ifdef BELGIUM
              runoff=spaApron(runoff,s,d,edge,kerb);
            #else
              float wide=verge.x-strip.z-kerb;
              if(s>805. && s<1145.) {
                // the grand prix course runs straight through the motorcycle chicane.
                vec2 q=vec2(s,d),a=vec2(961.,-22.),b=vec2(1017.,23.);
                float lane=min(segment(q,a,b),min(segment(q,vec2(835.,0.),a),segment(q,b,vec2(1124.,0.))));
                float band=d<0.?s*.075+d:s*.12+d;
                vec3 flag=mix(red,white,step(.49,fract(band/14.)));
                runoff=lane<5.2?tarmac:lane<5.48?white:lane<6.55||outside<1.?green:flag;
              } else if((s>414.&&s<618.||s>3744.&&s<4133.)&&wide>2.8) {
                float band=outside/wide+.002*(s>3970.?s-4044.:s>3744.?s-3850.:s-516.);
                runoff=mix(red,white,smoothstep(.29,.297,band)*(1.-smoothstep(.663,.67,band)));
              } else if(kerb>.2) runoff=mix(green,runoff,smoothstep(.9,1.1,outside));
            #endif
            #ifdef BELGIUM
              if(d>0. && s>396. && s<654.) {
                float merge=8.6-3.8*smoothstep(420.,526.,s);
                runoff=mix(tarmac,white,stripe(d-merge,.09));
              }
            #else
              if (d>0. && s>420. && s<562.) {
                float merge=14.-9.*smoothstep(434.,564.,s);
                runoff=mix(tarmac,white,stripe(d-merge,.09));
              }
            #endif
            if (d>0.&&dist<300.&&dist>-58.) runoff=tarmac;
            tarmac=runoff*chips*.9;
          } else {
            vec3 grassColor=texture2D(grass,world.xz/12.).rgb*vec3(.61,.93,.4);
            grassColor*=.79+3.*weather+.12*smoothstep(-.05,.05,sin(world.z*.41+world.x*.3));
            tarmac=mix(grassColor,stones(weather),smoothstep(.21,.77,verge.w));
            specular*=.17;
          }
          tarmac*=.59+.41*smoothstep(-.6,1.45,border-x);
        }
        float mask=texture2D(shade,(world.xz-atlas.xy)*atlas.zw).r;
        float exposure=.82+.42*dot(normalize(up),sun);
        vec3 result=(tarmac*exposure+specular)*mix(vec3(.16,.26,.42),vec3(1.),mask);
        float fog=1.-exp(-dot(cameraPosition-world,cameraPosition-world)*haze*haze);
        gl_FragColor=vec4(mix(result,vec3(.56,.64,.69),fog),1.);
        #include <colorspace_fragment>
      }`,
  });
}

// the longitudinal coordinates and crossfalls are shared with the tyre solver.
export function asphalt(ctx) {
  const { mesh, track } = ctx;
  const material = surface(ctx);
  const n = track.points.length,
    get = (i) => track.points[(i + n) % n];
  // rubber on the surface reflects repeated passes by the whole field.
  const lines = Object.values(paths[track.key]).filter(Array.isArray);
  for (let start = 0; start < n; start += 176) {
    const xyz = [],
      normals = [],
      road = [],
      verge = [],
      strips = [],
      idx = [];
    for (let i = start; i <= Math.min(start + 176, n); i++) {
      const p = get(i);
      const s = i * track.step;
      const line = lines.reduce((sum, path) => sum + path[i % n], 0) / lines.length;
      const a = Math.cos(p.h),
        b = Math.sin(p.h);
      const normal = [-p.grade * b - p.bank * a, 1, p.grade * a - p.bank * b];
      for (const sign of [-1, 1]) {
        const v = sign < 0 ? p.left : p.right;
        const offsets = [0, p.half, p.half + v.kerb * 0.64, p.half + v.kerb, v.wall + 0.7];
        const first = xyz.length / 3;
        for (let j = 0; j < offsets.length; j++) {
          const d = offsets[j] * sign;
          const r = onRoad(p, d, j === 2 ? v.rise : 0);
          xyz.push(r.x, r.y, r.z);
          normals.push(...normal);
          road.push(d, s, p.half, line);
          verge.push(v.paved, v.wall, v.kerb, v.gravel);
          strips.push(v.strip);
          if (i > start && j) {
            const k = first + j;
            if (sign > 0) idx.push(k - 11, k - 10, k, k - 11, k, k - 1);
            else idx.push(k - 10, k - 11, k - 1, k - 10, k - 1, k);
          }
        }
      }
    }
    const geo = new T.BufferGeometry();
    for (const [name, data, size] of [
      ["position", xyz, 3],
      ["normal", normals, 3],
      ["road", road, 4],
      ["shoulder", verge, 4],
      ["stripWidth", strips, 1],
    ]) {
      geo.setAttribute(name, new T.Float32BufferAttribute(data, size));
    }
    geo.setIndex(idx);
    mesh(geo, material, 1180);
  }
}

// six metres of moulded impact barrier or precast pit wall. use a single
// greyscale relief map across the coloured sections, including the foot.
function wallTexture(padded) {
  return panel(768, 144, (c) => {
    const finish = c.createLinearGradient(0, 0, 0, 144);
    for (const [at, value] of [
      [0, "#c1c0ba"],
      [0.035, "#ffffff"],
      [0.22, "#f4f3ee"],
      [0.72, "#dfdfdc"],
      [0.96, "#babbb9"],
      [1, "#868480"],
    ])
      finish.addColorStop(at, value);
    c.fillStyle = finish;
    c.fillRect(0, 0, 768, 144);
    let seed = 340;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    c.fillStyle = padded ? "#16141824" : "#24242439";
    for (let i = 0; i < (padded ? 1100 : 5800); i++) {
      c.fillRect(random() * 768, random() * 144, 0.6 + random(), 0.5 + random() * 2);
    }
    if (padded) {
      for (const y of [19, 64, 109]) {
        c.fillStyle = "#130f123b";
        c.fillRect(0, y, 768, 2.5);
        c.fillStyle = "#ffffffab";
        c.fillRect(0, y + 3, 768, 1.5);
      }
      c.fillStyle = "#171920ad";
      c.fillRect(0, 132, 768, 12);
      c.fillStyle = "#100f112a";
      for (let i = 0; i < 58; i++) {
        const x = random() * 768;
        c.fillRect(x, 94 + 7 * Math.sin(x / 26) + random() * 12, 2 + random() * 35, 0.5 + random() * 3);
      }
    }
    for (let x = 0; x < 768; x += padded ? 256 : 384) {
      c.fillStyle = "#1b161c99";
      c.fillRect(x, 0, padded ? 4 : 2, 144);
      c.fillStyle = "#ffffff93";
      c.fillRect(x + (padded ? 4 : 2), 1, 2, 132);
      for (const y of [34, 91]) {
        for (const dx of [19, padded ? 237 : 365]) {
          c.fillStyle = "#fffc";
          c.fillRect(x + dx - 2, y, 5, 5);
          c.fillStyle = "#322f3099";
          c.fillRect(x + dx - 3, y - 2, 6, 5);
        }
      }
    }
  });
}

export function barriers(ctx) {
  const { track, spa, beam, quad, paint, shadow } = ctx;
  const steel = new T.MeshLambertMaterial({ map: panel(864, 144, zinc), side: T.DoubleSide });
  const net = new T.MeshBasicMaterial({
    map: panel(768, 384, wires),
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
  });
  net.forceSinglePass = true;
  const map = wallTexture(true);
  const cushions = [spa ? 0xf8c325 : 0xf6f4f0, 0xbf231f].map((color) => ({
    face: new T.MeshLambertMaterial({ color, map, side: T.DoubleSide }),
    lid: paint(color),
  }));
  const base = paint(0x444a43),
    cap = paint(0x9c9fa3),
    pit = new T.MeshLambertMaterial({ color: 0xb7b6b0, map: wallTexture(false), side: T.DoubleSide });
  const p = track.points;
  const up = new T.Vector3(0, 1, 0);
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length],
      s = i * track.step;
    for (const sign of [-1, 1]) {
      const left = sign < 0;
      const edge = left ? a.left : a.right,
        next = left ? b.left : b.right;
      const q = onRoad(a, sign * edge.wall),
        r = onRoad(b, sign * next.wall);
      const lift = (origin, y) => origin.clone().addScaledVector(up, y);
      const high =
        s < 460 ||
        s > track.length - 250 ||
        edge.wall > 15 ||
        (spa ? s < 1520 || (s > 2130 && s < 3440) || s > 5960 : s < 1510 || s > 2080);
      const pits = !left && (s < 300 || s > track.length - 90 || (spa && s > 517 && s < 1024));
      const cushion = !pits && (edge.gravel > 0.5 || edge.wall > 15) && cushions[Math.floor(s / 6) % 2];
      const top = cushion ? 1.12 : pits ? 1.17 : 0.9;
      const u = lift(q, top),
        v = lift(r, top);
      const centre = q.clone().lerp(r, 0.5);
      centre.h = Math.atan2(r.x - q.x, q.z - r.z);
      shadow(centre, 0.85, q.distanceTo(r) + 0.21, top * 0.6, 0.5);
      // continue the face down below the cut in the coarser terrain.
      quad(base, lift(q, -4), lift(r, -4), r, q);
      const finish = cushion ? cushion.face : pits ? pit : steel;
      const length = finish === steel ? 5.4 : 6;
      quad(finish, q, r, v, u, s / length, 0, track.step / length, 1);
      quad(
        cushion ? cushion.lid : cap,
        u,
        v,
        onRoad(b, sign * (next.wall + 0.51), top),
        onRoad(a, sign * (edge.wall + 0.51), top),
      );
      if (high) {
        const foot = onRoad(a, sign * (edge.wall + 0.48), top);
        const end = onRoad(b, sign * (next.wall + 0.48), top);
        const height = pits ? 1.72 : 2.98;
        quad(net, foot, end, lift(end, height), lift(foot, height), s / 6, 0, track.step / 6, 1, 410);
        if (i % 3 === 0) {
          beam(foot, lift(foot, height + 0.07), 0.105, 0x47505a, false, 390);
          shadow(
            { x: foot.x, z: foot.z, h: Math.atan2(sun.x, -sun.z) },
            0.21,
            height * 1.81,
            top + height * 0.5,
            0.63,
          );
          if (!pits)
            beam(
              lift(foot, height),
              onRoad(a, sign * edge.wall, top + height + 0.67),
              0.08,
              0x404b58,
              false,
              270,
            );
        }
      } else if (i % 2 === 0)
        beam(
          onRoad(a, sign * (edge.wall + 0.32), 0),
          onRoad(a, sign * (edge.wall + 0.32), 1.12),
          0.15,
          0x4b5355,
        );
    }
  }
}
