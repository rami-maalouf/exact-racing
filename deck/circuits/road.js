import * as T from "../three.js";
import { light, sun } from "../light.js";
import { ground } from "../surface.js";
import { panel, wires, zinc } from "../armco.js";
import { paths } from "../survey/apex.js";
import { onRoad } from "./kit.js";
import { turf } from "./turf.js";

// the colour of the gravel, which comes from a quarry nearby.
const quarry = { spa: [0.4, 0.36, 0.31], spielberg: [0.25, 0.24, 0.22], aurelia: [0.4, 0.34, 0.25] };

function surface({ track, texture, land }) {
  return new T.ShaderMaterial({
    uniforms: {
      ...light,
      ...ground,
      ...turf(texture, land),
      past: { value: texture(track.key + "-road") },
      stones: { value: texture("stones") },
      wear: { value: texture("wear") },
      start: { value: track.start },
      lap: { value: track.length },
      turns: { value: Math.round(track.length / 82) },
      gravel: { value: new T.Vector3(...quarry[track.key]) },
    },
    defines: { [track.key.toUpperCase()]: 1 },
    vertexShader: `
      attribute vec4 road;
      attribute vec4 shoulder;
      attribute vec2 trim;
      varying vec2 finish;
      varying vec4 strip,verge;
      varying vec3 world,up;
      void main(){
        strip=road;verge=shoulder;finish=trim;world=position;up=normal;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      #include <light>
      #include <ground>
      #include <turf>
      varying vec4 strip,verge;
      varying vec2 finish;
      varying vec3 world,up;
      uniform sampler2D past;
      uniform float start,lap,turns;
      uniform vec3 gravel;
      const vec3 white=vec3(.8,.79,.75);
      const vec3 red=vec3(.47,.024,.02);
      const vec3 yellow=vec3(.75,.47,.02);
      const vec3 green=vec3(.02,.24,.13);
      const vec3 black=vec3(.027,.031,.036);
      // metres of road that one pixel covers, across and along.
      float wide,far;
      float across(float d,float r) { return stripe(d,r,wide); }
      float along(float s,float r) { return stripe(s,r,far); }
      float beyond(float d) { return clamp(.5+d/wide,0.,1.); }
      float segment(vec2 p,vec2 a,vec2 b) {
        vec2 axis=b-a;
        float t=clamp(dot(p-a,axis)/dot(axis,axis),0.,1.);
        return length(p-a-axis*t);
      }
      #ifdef SPA
      // measure the painted arcs from the white line. a change in the
      // width of a kerb must not move the paint on the pavement behind it.
      vec3 fan(float edge, float span, vec3 base) {
        float t=edge/max(.01,span);
        if(t>1.06) return base;
        vec3 crimson=vec3(.55,.02,.021);
        vec3 colour=t<.07?black:t<.17?red:t<.22?vec3(.23,.014,.02):
                    t<.36?crimson:t<.395?vec3(.75,.19,.17):
                    t<.51?red:t<.555?white:t<.88?yellow:t<.94?white:black;
        float stroke=max(across(edge-span*.745,.105),across(edge-span*1.03,.12));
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
          if(s<1253.) base=mix(base,white,across(edge-merge,.088));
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
            return mix(d>0.?green:base,white,across(d,.106));
          }
          float span=14.7-10.2*smoothstep(6881.,6960.,s);
          float t=edge/span;
          vec3 colour=t<.17?black:t<.20?white:t<.39?black:t<.49?white:
                      t<.73?yellow:t<.78?white:t<.95?red:base;
          return mix(colour,white,across(edge-.65*span,.114));
        }
        if(side>0. && s>2408. && s<2464.) return base;
        if(kerb>.2 || (s>540.&&s<1060.)) return mix(base,green,.82*step(outside,1.64));
        return base;
      }
      #endif
      void main() {
        float d=strip.x,s=strip.y,x=abs(d),edge=x-strip.z;
        float kerb=verge.z,outside=edge-kerb,bed=finish.x;
        vec2 dx=dFdx(world.xz),dy=dFdy(world.xz);
        vec2 px=vec2(dFdx(s),dFdx(d)),py=vec2(dFdy(s),dFdy(d));
        float trail=length(rush)*shutter,still=length(vec2(px.x,py.x));
        wide=length(vec2(px.y,py.y));far=still+trail;
        streak(dx,dy);
        // a long pixel far ahead still shows the lines along the road.
        float shorten=max(1.,min(far,5.*wide)/still);
        px.x*=shorten;py.x*=shorten;

        bool loose=outside>0.&&(outside<bed||x>verge.x&&verge.w>.5);
        float size=loose?6.6:2.56;
        vec4 rock=stone(world.xz,dx,dy,size);
        vec2 scale=vec2(turns,1.)/vec2(lap,10.24);
        vec3 used=textureGrad(wear,(vec2(d-strip.w,s)*scale.yx+vec2(.5,0.)),px.yx*scale.yx,py.yx*scale.yx).rgb;
        used.b+=.5;

        // the real tarmac from above, folded into rows of 1360 m.
        vec2 sheet=vec2(textureSize(past,0));
        float row=floor(s/1360.);
        vec2 at=vec2((s-row*1360.)*3.+8.,row*128.+64.+clamp(d,-15.5,15.5)*4.)/sheet;
        vec2 texel=vec2(3.,-4.)/sheet;
        float age=pow(textureGrad(past,vec2(at.x,1.-at.y),px*texel,py*texel).r*2.,1.5);
        float dark=clamp((1.05-age)*2.2,.4,1.);
        float rubber=used.r*dark;
        vec3 colour=vec3(.137,.132,.126)*age*used.b*rock.z*(1.-.62*rubber);
        colour*=1.-.6*used.g*(1.-dark)/(1.+12.*trail);
        float relief=1.-.55*max(rubber,dark*.6);
        float polish=.05+.04*(1.-dark);
        #ifdef SPA
          if(s>1390.&&s<2390.) {
            // drainage cuts on kemmel. they turn into their mean before they alias.
            float cut=abs(fract((s+d)/.055)-.5);
            float seen=1.-smoothstep(.2,.6,(far+wide)/.055);
            colour*=1.-.78*mix(.2,1.-smoothstep(.06,.14,cut),seen);
          }
        #endif

        // keep the wrap discontinuity far from the stripes. derivatives
        // across that join would otherwise paint a phantom line on the road.
        float paint=across(edge+.12,.094);
        float dist=s>lap*.5?s-lap:s;
        if(edge<.02 && dist>-100. && dist<start+260.){
          // timing stripe, starting line, staggered boxes and launch marks. the boxes
          // stand where the simulation puts the cars.
          #ifdef AURELIA
            const float gap=5.,lead=0.,slots=14.;
            vec2 check=floor(vec2(d,dist)/.4);
            paint=max(paint,along(dist,.4)*mod(check.x+check.y,2.));
          #else
            const float gap=8.,lead=3.,slots=22.;
            paint=max(paint,max(along(dist,.19),along(dist-start,.11)));
          #endif
          float row=step(0.,d),grid=start-lead-dist;
          float slot=2.*floor((grid/gap-row)*.5+.5)+row;
          float back=grid-slot*gap;
          float side=abs(x-2.);
          if(slot>=0. && slot<slots) {
            float nose=along(back+2.58,.07)*step(side,1.33);
            float foot=along(back-2.54,.06)*step(side,.7);
            float line=across(side-1.31,.063)*step(abs(back+.86),1.72);
            paint=max(paint,max(max(nose,foot),line));
            float launch=across(side-.89,.24)*smoothstep(-4.,-.2,back)*(1.-smoothstep(1.,3.,back));
            colour*=1.-launch*.35;
            colour=mix(colour,yellow,along(back+2.04,.05)*step(side,.9));
          }
          if(d>0.&&start>0.&&dist>start+150.) {
            float dash=1.-step(2.5,mod(s,6.));
            paint=max(paint,dash*across(edge+2.35,.065));
          }
        }
        #ifdef SPIELBERG
          if(d<0. && (s>3824.&&s<3948. || s>4015.&&s<4110.) && edge>-.67 && edge<0.) {
            // segmented concrete drain along the inside of the boundary stripe.
            float joint=max(along(mod(s+1.,2.)-1.,.012),across(edge+.59,.013));
            vec3 drain=vec3(.24,.235,.22)*(.7+.3*rock.z)*(1.-.72*joint);
            colour=mix(colour,drain,beyond(edge+.6));
          }
        #endif
        // paint fills the gaps between the stones and wears off where tyres cross it.
        vec3 chalk=white*(.88+.12*rock.z)*(1.12-.22*used.b*used.b)*(1.-.5*rubber);
        colour=mix(colour,chalk,paint);
        relief*=1.-.5*paint;
        if(edge>-wide) {
          float cover=beyond(edge);
          // grass creeps over the edge of the pavement and dies back from it.
          float rim=x-verge.x;
          if(abs(rim)<.4) rim+=.5*textureGrad(lawn,world.xz*.8,dx*.8,dy*.8).g-.125;
          vec3 lit=colour;
          if(outside<0.&&kerb>0.){
            vec3 coat=white;
            #ifdef SPA
              coat=yellow;
            #endif
            float u=edge/max(.01,kerb);
            float joint=along(mod(s+1.,2.)-1.,.012);
            float rib=sin(6.28318*(s*3.+.11*u))*(1.-smoothstep(.055,.24,far));
            float weight=smoothstep(.64,.92,u);
            vec3 slab=mix(coat,red,clamp(.5-(abs(mod(s,4.)-3.)-1.)/far,0.,1.));
            slab=mix(vec3(.3,.285,.26),slab,step(.5,finish.y));
            #ifdef SPA
              // the red outside bead caps the concrete blocks at the gravel traps.
              if(verge.w>.5 && u>.73) slab=red*(.88+.12*rib)*(1.-.55*across((u-.74)*kerb,.018));
              slab*=1.-.28*across((u-.56)*kerb,.007);
            #elif defined(SPIELBERG)
              if(d<0. && s>3820. && s<4112. && kerb>1.4) {
                // blue boundary stripe, a narrow red-white ledge, then the
                // dark outer kerb with paired white triangles at turns 9 and 10.
                vec3 navy=vec3(.033,.035,.103);
                float v=clamp((u-.36)/.64,0.,1.);
                float tooth=step(.5,fract(s*.5))*step(fract(s*2.),v);
                if(u<.065) slab=vec3(.17,.52,.74);
                else if(u>.36) slab=mix(navy,white,tooth);
                else slab=mix(white,red,step(.5,fract(s*.5)));
                float slot=abs(fract(s+.5)-.5);
                float pin=length(vec2(abs(slot-.055),abs(abs(v-.5)-.42)));
                slab*=1.-.27*across((u-.36)*kerb,.012)-.64*(1.-smoothstep(.007,.021,pin));
              }
            #endif
            lit=slab*(.72+.28*rock.z)*(1.-.24*weight+.048*rib)*(1.-.4*joint)*(1.-.5*rubber);
            relief=.45;
          } else if(outside<bed&&bed>0.) {
            lit=gravel*rock.z*(.62+.5*used.b)*(.66+.34*smoothstep(0.,.21,min(outside,bed-outside)));
            relief=1.6;polish=.4;
          } else if(rim<=0.) {
            vec3 runoff=vec3(.17,.16,.147)*rock.z*(.6+.4*used.b);
            #ifdef SPA
              runoff=spaApron(runoff,s,d,edge,kerb);
              if(d>0. && s>396. && s<654.) {
                float merge=8.6-3.8*smoothstep(420.,526.,s);
                runoff=mix(colour,white,across(d-merge,.09));
              }
            #elif defined(SPIELBERG)
              float width=verge.x-strip.z-kerb;
              if(s>805. && s<1145.) {
                // the grand prix course runs straight through the motorcycle chicane.
                vec2 q=vec2(s,d),a=vec2(961.,-22.),b=vec2(1017.,23.);
                float lane=min(segment(q,a,b),min(segment(q,vec2(835.,0.),a),segment(q,b,vec2(1124.,0.))));
                float band=d<0.?s*.075+d:s*.12+d;
                vec3 flag=mix(red,white,step(.49,fract(band/14.)));
                runoff=lane<5.2?runoff:lane<5.48?white:lane<6.55||outside<1.?green:flag;
              } else if((s>414.&&s<618.||s>3744.&&s<4133.)&&width>2.8) {
                float band=outside/width+.002*(s>3970.?s-4044.:s>3744.?s-3850.:s-516.);
                runoff=mix(red,white,smoothstep(.29,.297,band)*(1.-smoothstep(.663,.67,band)));
              } else if(kerb>.2) runoff=mix(green,runoff,smoothstep(.9,1.1,outside));
              if (d>0. && s>420. && s<562.) {
                float merge=14.-9.*smoothstep(434.,564.,s);
                runoff=mix(colour,white,across(d-merge,.09));
              }
            #else
              runoff=green;
            #endif
            if (start>0.&&d>0.&&dist<300.&&dist>-58.) runoff=colour;
            lit=runoff*(.8+.2*rock.z);
          } else {
            float room=verge.y-verge.x;
            vec3 tips=blades(world.xz,dx,dy);
            vec3 grass=sward(meadow(world.xz)*tips*.54,world);
            // the mower goes up and down the road, and each way lays the blades over.
            float way=sin(rim*3.14159*floor(room/1.6)/max(1.6,room));
            grass*=1.+.11*clamp(way*1.6/max(wide,.2),-1.,1.);
            // roots, dry stalks and soil show where the grass ends.
            grass=mix(grass,vec3(.15,.112,.06)*(.45+.55*tips.g),.85-.85*smoothstep(0.,.22,rim));
            lit=mix(grass,gravel*rock.z*(.62+.5*used.b),beyond(verge.w-.5));
            relief=verge.w>.5?1.6:.5;polish=.6;
          }
          lit*=.59+.41*smoothstep(-.6,1.45,verge.y-x);
          colour=mix(colour,lit,cover);
        }
        vec3 normal=normalize(up-vec3(rock.x,0.,rock.y)*relief);
        gl_FragColor=vec4(air(groundLight(colour,normal,polish+unseen(dx,dy,size)*relief*relief,mix(1.,rock.z,min(1.,relief)),max(0.,1.+(rock.w-1.)*relief),world),world),1.);
        #include <colorspace_fragment>
      }`,
  });
}

// how far from the middle most cars pass this point of the lap. nobody has measured
// costa aurelia, so its line comes from the bends behind and ahead.
export function driven(track, i) {
  const lines = Object.values(paths[track.key] ?? {}).filter(Array.isArray);
  if (lines.length) return lines.reduce((sum, path) => sum + path[i], 0) / lines.length;
  const bend = (...ahead) => ahead.reduce((sum, s) => sum + track.at(i * track.step + s).bend, 0) / ahead.length;
  return 4.75 * Math.tanh(101 * bend(-18, -9, 0, 9, 18) - 75 * bend(34, 54, 70) - 35 * bend(-54));
}

// the longitudinal coordinates and crossfalls are shared with the tyre solver.
export function asphalt(ctx) {
  const { mesh, track } = ctx;
  const material = surface(ctx);
  const kerbed = track.key !== "aurelia";
  const n = track.points.length,
    get = (i) => track.points[(i + n) % n];
  for (let start = 0; start < n; start += 176) {
    const xyz = [],
      normals = [],
      road = [],
      verge = [],
      trim = [],
      idx = [];
    for (let i = start; i <= Math.min(start + 176, n); i++) {
      const p = get(i);
      const s = i * track.step;
      const line = driven(track, i % n);
      // costa aurelia has a kerb all the way round, but only the bends are painted.
      const painted = kerbed || Math.abs(p.bend) >= 0.004 || Math.abs(track.at(s + 21).bend) >= 0.007;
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
          trim.push(v.strip, painted ? 1 : 0);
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
      ["trim", trim, 2],
    ]) {
      geo.setAttribute(name, new T.Float32BufferAttribute(data, size));
    }
    geo.setIndex(idx);
    mesh(geo, material, 1180);
  }
  return ({ cars, paused }) => {
    const { h, speed } = cars[0];
    ground.rush.value.set(Math.sin(h), -Math.cos(h)).multiplyScalar(paused ? 0 : speed);
  };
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
