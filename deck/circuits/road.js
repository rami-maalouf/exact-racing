import * as T from "../three.js";
import { light } from "../light.js";
import { ground } from "../surface.js";
import { panel, weather, wires, zinc } from "../armco.js";
import { seams } from "../relief.js";
import { onRoad } from "./kit.js";
import { turf } from "./turf.js";

// the colour of the gravel, which comes from a quarry nearby.
const quarry = { spa: [0.64, 0.54, 0.43], spielberg: [0.55, 0.52, 0.46], aurelia: [0.52, 0.43, 0.31], vegas: [0.5, 0.45, 0.38], monaco: [0.5, 0.48, 0.45], silverstone: [0.63, 0.52, 0.37], suzuka: [0.36, 0.318, 0.258], interlagos: [0.56, 0.47, 0.38], austin: [0.6, 0.54, 0.45], montreal: [0.5, 0.48, 0.44], monza: [0.4, 0.37, 0.315], miami: [0.62, 0.58, 0.5] };

// a place can have a street of its own: glsl for its paint, and for the light under a roof. and it can paint
// its kerbs and the ground behind them: glsl, and the pictures that it reads.
function surface({ track, texture, land, mirror, paintwork, coat = {}, street = { head: "", paint: "", light: "" } }) {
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
      ...coat.uniforms,
      // the lights beside a street at night, see deck/circuits/vegas/signs.js.
      ...(mirror && { mirror: { value: mirror } }),
      // the painted fields beside the bends, see deck/circuits/interlagos/paint.js.
      ...(paintwork && { paintwork: { value: paintwork } }),
    },
    defines: { [track.key.toUpperCase()]: 1, PITS: track.pits.toFixed(1) },
    vertexShader: `
      attribute vec4 road;
      attribute vec4 shoulder;
      attribute vec4 trim;
      varying vec3 finish;
      flat varying float seam;
      varying vec4 strip,verge;
      varying vec3 world,up,through,added;
      varying float cloud;
      #include <light>
      void main(){
        strip=road;verge=shoulder;finish=trim.xyz;seam=trim.w;world=position;up=normal;
        // the air and the clouds change slowly, so one value per corner is enough.
        Air thin=airTo(world);
        through=thin.through;added=thin.added;cloud=cloudReach(world);
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      #include <light>
      #include <ground>
      #include <turf>
      varying vec4 strip,verge;
      varying vec3 finish;
      flat varying float seam;
      varying vec3 world,up,through,added;
      varying float cloud;
      uniform sampler2D past;
      uniform float start,lap,turns;
      uniform vec3 gravel;
      #ifdef VEGAS
        uniform sampler2D mirror;
      #endif
      #ifdef INTERLAGOS
        uniform sampler2D paintwork;
      #endif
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
      // how many of the beds nobody drove through.
      #ifdef SUZUKA
        #define FRESH .85
      #else
        #define FRESH .45
      #endif
      ${coat.head ?? ""}
      ${street.head}
      // a bed of gravel. rakes leave furrows along the road, the ground below has soft
      // waves, and cars that came off have ploughed through it. at holds the metres along
      // the lap and from the start of the bed. lean tips the ground along and away.
      vec3 bedding(vec2 at,float tone,out vec2 lean) {
        float path=(at.x-3.*at.y)/29.,id=floor(path);
        vec2 luck=fract(sin(id*vec2(12.99,78.23))*43758.5);
        float wheel=abs(abs((path-id-.3-.4*luck.x)*9.2)-.82),ploughed=step(FRESH,luck.y);
        float rut=ploughed*(1.-smoothstep(.12,.24+wide,wheel));
        float heap=ploughed*(1.-smoothstep(.24,.5+wide,wheel))-rut;
        float furrow=(at.y+.3*sin(at.x*.19)+.1*sin(at.x*.7+at.y*2.))*14.;
        lean=.16*vec2(sin(at.x*.8+1.7*sin(at.y*.5)),cos(at.y*.9+1.3*sin(at.x*.27)));
        lean.y+=(.22+.16*sin(at.x*.13+at.y*.9))*cos(furrow)*(1.-smoothstep(.1,.35,wide))*(1.-rut);
        #ifdef SUZUKA
          // photographs show its beds level, and rolled for the race.
          lean*=.3;
        #endif
        return gravel*tone*(1.-.45*rut+.2*heap)*(.3+.7*smoothstep(0.,.16,at.y));
      }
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
        // the way to the right of the road, as a direction in the world.
        vec2 rv=(dx*py.x-dy*px.x)*sign(px.y*py.x-py.y*px.x);
        vec2 right=dot(rv,rv)>1e-12?normalize(rv):vec2(1.,0.),lean=vec2(0.),tip;
        float trail=length(rush)*shutter,still=max(length(vec2(px.x,py.x)),1e-5);
        wide=length(vec2(px.y,py.y));far=still+trail;
        streak(dx,dy);
        // a long pixel far ahead still shows the lines along the road.
        float shorten=max(1.,min(far,5.*wide)/still);
        px.x*=shorten;py.x*=shorten;

        bool loose=outside>0.&&(outside<bed||x>verge.x&&verge.w>.5);
        float size=loose?6.6:2.56;
        vec4 rock=stone(world.xz,dx,dy,size);
        vec2 scale=vec2(turns,1.)/vec2(lap,10.24);
        vec4 used=textureGrad(wear,(vec2(d-strip.w,s)*scale.yx+vec2(.5,0.)),px.yx*scale.yx,py.yx*scale.yx);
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
        #ifdef MONZA
          // the whole lap got new tarmac in 2024, and it is still nearly black.
          colour*=.5;
        #endif
        float relief=1.-.55*max(rubber,dark*.6);
        float polish=.05+.04*(1.-dark);
        // where one layer of tarmac meets the next, tar closes the gap.
        float tar=along(s-seam,.08),gap=along(s-seam+.05*sin(d*1.7),.011);
        colour*=1.-.5*tar-.4*gap;
        relief*=1.-.7*tar;polish+=.3*tar;
        // no two pictures along the lap show their black lines with the same strength.
        float skid=loose?0.:used.a*finish.z*(.35+.65*fract(.618*floor(s*scale.x)));
        colour*=1.-.55*skid;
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
        #ifdef SPA
          // a white lip of concrete runs along the foot of each kerb.
          paint=max(paint,across(edge+.14,.15)*min(1.,kerb*3.));
        #endif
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
          #ifndef MIAMI
          if(d*PITS>0.&&start>0.&&dist>start+150.) {
            float dash=1.-step(2.5,mod(s,6.));
            paint=max(paint,dash*across(edge+2.35,.065));
          }
          #endif
        }
        #ifdef SPIELBERG
          if(d<0. && (s>3824.&&s<3948. || s>4015.&&s<4110.) && edge>-.67 && edge<0.) {
            // segmented concrete drain along the inside of the boundary stripe.
            float joint=max(along(mod(s+1.,2.)-1.,.012),across(edge+.59,.013));
            vec3 drain=vec3(.24,.235,.22)*(.7+.3*rock.z)*(1.-.72*joint);
            colour=mix(colour,drain,beyond(edge+.6));
          }
        #endif
        ${street.paint}
        // paint fills the gaps between the stones and wears off where tyres cross it.
        vec3 chalk=white*(.88+.12*rock.z)*(1.12-.22*used.b*used.b)*(1.-.5*rubber);
        colour=mix(colour,chalk,paint);
        relief*=1.-.5*paint;
        if(edge>-wide) {
          float cover=beyond(edge);
          // grass creeps over the edge of the pavement and dies back from it.
          float rim=x-verge.x;
          if(abs(rim)<.4) rim+=.5*textureGrad(lawn,world.xz*.8,dx*.8,dy*.8).g-.125;
          vec3 lit=colour,concrete=vec3(.3,.285,.26);
          // paint on concrete chips off in small plates, and tyres leave rubber on it.
          vec4 plate=vec4(0.,0.,.6,1.);
          float chip=0.,scuff=0.;
          if(!loose&&rim<=0.&&far<1.) {
            plate=stone(vec2(d,s),px.yx,py.yx,23.);
            chip=1.-smoothstep(.4,.62,plate.z+.25*used.b);
            scuff=max(skid,.8*textureGrad(wear,vec2(edge/10.24+.64,s*scale.x+.4),px.yx*scale.yx,py.yx*scale.yx).r);
          }
          if(outside<0.&&kerb>0.){
            vec3 coat=white;
            #ifdef SPA
              coat=yellow;
            #endif
            float u=edge/max(.01,kerb);
            float joint=max(along(mod(s+1.,2.)-1.,.014),across(edge-.012,.012));
            float tooth=6.28318*(s*3.+.11*u),sharp=1.-smoothstep(.055,.24,far);
            float rib=sin(tooth)*sharp;
            float block=fract(sin(floor(s*.5+.5)*12.99)*43758.5);
            vec3 slab=mix(coat,red,clamp(.5-(abs(mod(s,4.)-3.)-1.)/far,0.,1.));
            #ifdef MONTREAL
              // short blocks, about a metre each.
              slab=mix(coat,red,clamp(.5-(abs(mod(s,2.2)-1.65)-.55)/far,0.,1.));
            #endif
            slab=mix(concrete,slab,step(.5,finish.y));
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
            #elif defined(INTERLAGOS)
              // the colours of the flag, with white between them.
              slab=mix(white,green*1.25,clamp(.5-(abs(mod(s,8.)-1.)-1.)/far,0.,1.));
              slab=mix(slab,yellow,clamp(.5-(abs(mod(s,8.)-5.)-1.)/far,0.,1.));
              slab=mix(concrete,slab,step(.5,finish.y));
            #endif
            ${coat.kerb ?? ""}
            lit=mix(slab,concrete,.75*chip)*(.8+.2*rock.z)*(.86+.2*block+.05*rib)*(1.-.7*joint)*(1.-.6*scuff);
            lit=mix(lit,vec3(.15,.12,.08),.55*smoothstep(.72,1.,u));
            lean.x=.2*cos(tooth)*sharp;
            relief=.45;polish=.5;
          } else if(outside<bed&&bed>0.) {
            lit=bedding(vec2(s,outside),rock.z*(.62+.4*used.b),lean);
            relief=1.2;polish=.5;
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
            #elif defined(VEGAS)
              // the streets are paved from wall to wall. the wide places behind a kerb are painted: rays of green on blue.
              float width=verge.x-strip.z-kerb,ray=abs(fract(s/5.)-.5)*5.;
              vec3 flag=mix(vec3(.015,.13,.42),vec3(.03,.34,.13),clamp((1.5*outside/max(width,4.)-ray)/wide+.5,0.,1.));
              runoff=mix(colour,flag,smoothstep(4.,4.3,width)*smoothstep(1.,1.05,outside)*(1.-.35*rubber));
            #elif defined(MONACO)
              // the street goes on to the foot of the barrier.
              runoff=colour;
            #elif defined(SILVERSTONE)
              // plain asphalt, with a green band and a blue line behind each kerb.
              if(kerb>.2) {
                runoff=mix(green,runoff,smoothstep(.95,1.05,outside));
                runoff=mix(runoff,vec3(.03,.13,.42),across(outside-1.2,.12));
              }
              runoff=mix(runoff,white,across(x-verge.x+.25,.07));
            #elif defined(SUZUKA)
              // two metres of green paint lie behind the kerbs and beside turn 1, and all over the island of the chicane.
              // elsewhere the tarmac goes on, for half a metre or as far as the gravel.
              float width=verge.x-strip.z-kerb;
              bool painted=outside<2.2&&(kerb>.2||d<0.&&width>.6)||d<0.&&s>5394.&&s<5498.;
              runoff=painted?green:width>.6?runoff*.62:colour;
            #elif defined(INTERLAGOS)
              vec4 field=texture2D(paintwork,vec2(s/lap,d<0.?.25:.75));
              runoff=mix(runoff,green,beyond(x-field.r)*beyond(field.g-x));
              runoff=mix(runoff,vec3(.012,.1,.42),beyond(x-field.b)*beyond(field.a-x));
            #elif defined(MONTREAL)
              // no paint beside the lap: the tarmac ends a hand behind the line. the wide places are older and paler,
              // and new and nearly black at the hairpin. bright bars lie behind the kerbs of the slow corners.
              float width=verge.x-strip.z-kerb;
              runoff=width>.6?mix(runoff*.86,runoff*.42,step(2660.,s)*step(s,2790.)*step(d,0.)):colour;
              if(kerb>.2) {
                vec3 orange=vec3(.7,.3,.03);
                bool bar=d<0.?s>2058.&&s<2080.||s>3929.&&s<3950.:s>3901.&&s<3918.;
                if(bar) runoff=mix(runoff,orange,1.-beyond(outside-.95));
                if(d<0.&&s>1240.&&s<1300.) runoff=mix(red*.8,runoff,smoothstep(.97,1.,outside/width));
              }
              // concrete without a joint to the wall.
              if(d<0.?s>3214.&&s<3480.:s>2110.&&s<2419.) runoff=mix(runoff,concrete*1.1,.62);
              // new in 2026: a blue line behind the white one where turn 2 ends, and a wide pair of them after turn 14.
              if(d<0.?s>480.&&s<556.:s>4033.&&s<4118.) {
                float pale=d<0.?0.:.2;
                runoff=mix(vec3(.03,.1,.42),runoff,beyond(outside-pale-.28));
                runoff=mix(white*.85,runoff,beyond(outside-pale));
              }
              // a red field with white borders parts the road from the way out of the pits.
              if(d<0.&&s>61.&&s<190.) {
                float field=s<120.?3.1:s<140.?mix(3.1,8.,(s-120.)/20.):s<160.?mix(8.,3.7,(s-140.)/20.):mix(3.7,0.,(s-160.)/30.);
                runoff=mix(white*.85,runoff,beyond(outside-field));
                runoff=mix(red*.8,runoff,beyond(outside-field+.16));
              }
            #else
              runoff=green;
            #endif
            ${coat.ground ?? ""}
            if (start>0.&&d*PITS>0.&&dist<300.&&dist>-58.) runoff=colour;
            lit=mix(runoff,concrete*.6,.8*(1.-smoothstep(.35,.95,plate.z+.5*used.b-.25)))*(.8+.2*rock.z)*(.7+.3*used.b)*(1.-.5*scuff);
            polish=.3;
          } else {
            float room=verge.y-verge.x;
            vec3 tips=blades(world.xz,dx,dy);
            vec3 grass=sward(meadow(world.xz)*tips*.54,world);
            // the mower goes up and down the road, and each way lays the blades over.
            float way=sin(rim*3.14159*floor(room/1.6)/max(1.6,room));
            grass*=1.+.11*clamp(way*1.6/max(wide,.2),-1.,1.);
            #ifdef MONTREAL
              // the strips along the walls are thin and full of weeds and dust.
              grass=mix(grass,vec3(.165,.145,.095)*(.55+.6*tips.g),(.25+.6*smoothstep(.35,.7,used.b))*(1.-smoothstep(2.4,7.,room)));
            #endif
            // roots, dry stalks and soil show where the grass ends.
            grass=mix(grass,vec3(.15,.112,.06)*(.45+.55*tips.g),.85-.85*smoothstep(0.,.22,rim));
            lit=grass;relief=.5;polish=.6;
            #ifdef INTERLAGOS
              // the old circuit and its links cross the verge. where the survey is grey lies their asphalt.
              vec3 bare=meadow(world.xz);
              lit=mix(lit,vec3(.15,.143,.132)*rock.z*(.6+.4*used.b),smoothstep(.62,.72,bare.b/bare.g));
            #endif
            if(verge.w>.5) {
              lit=bedding(vec2(s,x-verge.x),rock.z*(.62+.4*used.b),lean);
              relief=1.2;
            }
          }
          lit*=.59+.41*smoothstep(-.6,1.45,verge.y-x);
          colour=mix(colour,lit,cover);
        }
        tip=vec2(right.y,-right.x)*lean.x+right*sign(d)*lean.y+rock.xy*relief;
        vec3 normal=normalize(up-vec3(tip.x,0.,tip.y));
        float rough=polish+unseen(dx,dy,size)*relief*relief,top=mix(1.,rock.z,min(1.,relief));
        vec3 lit=groundLight(colour,normal,rough,top,max(0.,1.+(rock.w-1.)*relief),world,reach(world,cloud));
        #ifdef VEGAS
          // at night the asphalt is dark, and what shines hangs in it as long streaks towards the eye: the grain spreads a
          // mirrored light up and down much more than to the sides. so the ray of the eye goes on to the row of lights
          // beyond the wall, and only then asks how high it is there.
          // each mast stands over a pool of light, and the asphalt between two of them is darker.
          lit*=mix(.22+.56*smoothstep(.25,1.,cloud),.9,.8*paint);
          vec3 look=normalize(world-cameraPosition);
          // the way of the road comes from a picture of the lap: between the triangles of a bend it would jump.
          float here=s/lap+.5/1024.;
          vec2 abeam=normalize(vec2(texture2D(mirror,vec2(here,.25)).a,texture2D(mirror,vec2(here,.75)).a));
          vec2 way=vec2(dot(look.xz,abeam),dot(look.xz,vec2(abeam.y,-abeam.x)));
          float hand=sign(way.x),turn=max(abs(way.x),.012),high=abs(look.y),low=pow(1.-high,6.);
          float grain=(.55+.45*rock.z)*(.75+.5*rubber)*(1.-.6*paint);
          float on=min(max(.1,28.-d*hand)/turn,260.),up=high*on/26.;
          vec3 glow=texture2D(mirror,vec2((s+way.y*on)/lap,hand<0.?.25:.75)).rgb;
          lit+=glow*glow*low*grain*exp(-up*up)*.85;
          // the masts: one each 42 metres, first on the left and then on the right, 13.7 metres high.
          float beside=max(.1,verge.y-1.6-d*hand)/turn,at0=hand<0.?0.:42.,there=s+way.y*beside;
          float miss=(84.*floor((there-at0)/84.+.5)+at0-there)*turn;
          float wide0=.35+.012*beside,rise=log(high*beside/13.7+.001);
          lit+=vec3(1.,1.02,1.05)*low*grain*step(0.,way.y)*step(beside,420.)*exp(-miss*miss/(wide0*wide0)-rise*rise*.55)*.55;
        #endif
        ${street.light}
        gl_FragColor=vec4(lit*through+added,1.);
        #include <colorspace_fragment>
      }`,
  });
}

// how far from the middle most cars pass this point of the lap. nobody has measured
// costa aurelia, so its line comes from the bends behind and ahead.
export function driven(track, i, lines) {
  const paths = Object.values(lines ?? {}).filter(Array.isArray);
  if (paths.length) return paths.reduce((sum, path) => sum + path[i], 0) / paths.length;
  const bend = (...ahead) => ahead.reduce((sum, s) => sum + track.at(i * track.step + s).bend, 0) / ahead.length;
  return 4.75 * Math.tanh(101 * bend(-18, -9, 0, 9, 18) - 75 * bend(34, 54, 70) - 35 * bend(-54));
}

// the longitudinal coordinates and crossfalls are shared with the tyre solver.
export function asphalt(ctx) {
  const { spread, track } = ctx;
  const material = surface(ctx);
  const kerbed = track.key !== "aurelia";
  const n = track.points.length,
    get = (i) => track.points[(i + n) % n];
  const xyz = [],
    normals = [],
    road = [],
    verge = [],
    trim = [],
    idx = [],
    patches = [];
  for (let start = 0; start < n; start += 176) {
    const from = idx.length;
    for (let i = start; i <= Math.min(start + 176, n); i++) {
      const p = get(i);
      const s = i * track.step;
      const line = driven(track, i % n, ctx.lines);
      // costa aurelia has a kerb all the way round, but only the bends are painted.
      const painted = kerbed || Math.abs(p.bend) >= 0.004 || Math.abs(track.at(s + 21).bend) >= 0.007;
      // cars lock their wheels before and in the bends, and now and then on a straight.
      const marked = 0.25 + 0.75 * Math.min(1, 130 * Math.max(Math.abs(p.bend), Math.abs(track.at(s + 34).bend)));
      const joint = seams[track.key].reduce((a, b) => (Math.abs(b - s) < Math.abs(a - s) ? b : a), -99);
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
          trim.push(v.strip, painted ? 1 : 0, marked, joint);
          if (i > start && j) {
            const k = first + j;
            if (sign > 0) idx.push(k - 11, k - 10, k, k - 11, k, k - 1);
            else idx.push(k - 10, k - 11, k - 1, k - 10, k - 1, k);
          }
        }
      }
    }
    patches.push({ start: from, count: idx.length - from, range: 1180 });
  }
  const geo = new T.BufferGeometry();
  for (const [name, data, size] of [
    ["position", xyz, 3],
    ["normal", normals, 3],
    ["road", road, 4],
    ["shoulder", verge, 4],
    ["trim", trim, 4],
  ]) {
    geo.setAttribute(name, new T.Float32BufferAttribute(data, size));
  }
  geo.setIndex(idx);
  spread(geo, material, patches);
  return ({ cars: [car], paused }) => {
    if (paused || !car) return ground.rush.value.set(0, 0);
    ground.rush.value.set(Math.sin(car.h), -Math.cos(car.h)).multiplyScalar(car.speed);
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

// where a net stands on every barrier, and where the right one is the wall of the pits.
const nets = {
  spa: (s) => s < 1520 || (s > 2130 && s < 3440) || s > 5960,
  spielberg: (s) => s < 1510 || s > 2080,
  silverstone: (s) => s < 1500 || (s > 2000 && s < 3300),
  // every photograph of the lap shows these posts.
  suzuka: () => true,
  interlagos: (s) => s < 700 || (s > 1040 && s < 1560) || (s > 1650 && s < 1900) || s > 3230,
  // the laser points of 2017 have them here, first on the left and then on the right.
  austin: (s, side) =>
    (side < 0
      ? [[0, 608], [714, 896], [1080, 1280], [1400, 1480], [1796, 1880], [2942, 2962], [3166, 3760], [3818, 4004], [4114, 4198], [4386, 4478], [5068, 5300], [5418, 5514]]
      : [[0, 1212], [1336, 1394], [1412, 1730], [1860, 1890], [1928, 2576], [2610, 3784], [3866, 3936], [4152, 4244], [4306, 4360], [4384, 5056], [5240, 5348], [5472, 5514]]
    ).some(([from, to]) => s >= from && s < to),
  // every photograph of the lap shows a fence of wire behind the rails.
  monza: () => true,
};
const walls = {
  spa: (s) => s < 300 || (s > 517 && s < 1024),
  spielberg: (s) => s < 300,
  silverstone: (s) => s < 385 || (s > 2640 && s < 3005),
  interlagos: (s) => s < 355 || s > 4140,
  austin: (s) => s < 424 || s > 5396,
  monza: (s) => s < 348 || s > 5698,
};
// where cushions stand before a wall that lies far from the road. a circuit without a row has them at all of these walls.
const soft = {
  // on the outside of the first corner, of the seventh and of the seventeenth, and in the bend before the seventh.
  miami: (s, side) =>
    (side < 0 ? [[392, 520], [1490, 1610], [4900, 4960]] : [[1465, 1735]]).some(([from, to]) => s >= from && s < to),
  // at the end of each straight. everywhere else photographs show bare steel.
  austin: (s, side) =>
    (side < 0 ? [[1560, 1652], [4900, 4960]] : [[604, 724], [2560, 2690], [3776, 3868], [4286, 4372], [5036, 5114], [5336, 5426]])
      .some(([from, to]) => s >= from && s < to),
};

// inside a slow turn only a row of loose blocks of foam ends the way across, half as high as a rail and without a fence.
const loose = {
  // the photographs of 2026 show nothing higher than these blocks between the turns of both chicanes.
  monza: (s, side) => (side < 0 ? s >= 946 && s < 1020 : (s >= 914 && s < 950) || (s >= 2164 && s < 2212)),
};

// inside its bowl interlagos has no fence, so a driver sees the rest of the lap over the rails.
const open = { interlagos: (s, left) => (left && s > 330 && s < 3990) || (s > 1900 && s < 3230) };

// how the fence and the walls of a street circuit look: the colour of the posts, how many metres from one to the next,
// how long a block of the tyres has one colour, and how much rubber and dirt the concrete wears.
const fences = { montreal: { post: 0xa7afb2, arm: 0x9da6aa, every: 2, block: 2, wall: 0xc6c5bf, wear: 0.35 }, miami: { post: 0xa9aca6, arm: 0xa2a59f, every: 2, block: 6, wall: 0xd0cec6, wear: 0.4 } };
const plain = { post: 0x47505a, arm: 0x404b58, every: 3, block: 6, wall: 0xb7b6b0, wear: 1 };

export async function barriers(ctx) {
  const { track, spa, beam, quad, paint, texture, turn, decks = [], signs } = ctx;
  const striped = signs?.striped ?? (() => true);
  // concrete stands round the lap of some street circuits, and a fence on the walls of all of them.
  const concrete = track.street,
    fenced = concrete || !!ctx.street,
    look = fences[track.key] ?? plain;
  const worn = (map, color = 0xffffff) =>
    weather(new T.MeshLambertMaterial({ color, map, side: T.DoubleSide }), texture("wear"), look.wear);
  const steel = worn(panel(864, 144, zinc));
  const net = new T.MeshBasicMaterial({
    map: panel(768, 384, wires),
    transparent: true,
    // no light work for the air between the wires.
    alphaTest: 0.01,
    side: T.DoubleSide,
    depthWrite: false,
  });
  net.forceSinglePass = true;
  const map = wallTexture(true);
  const cushions = (track.key === "interlagos" ? [0x24272b, 0x2d3135] : [spa ? 0xf8c325 : 0xf6f4f0, 0xbf231f]).map((color) => ({
    face: worn(map, color),
    lid: paint(color),
  }));
  const foam = [0xeceae4, 0xd5611c].map((color) => ({ face: worn(map, color), lid: paint(color) }));
  const base = paint(0x444a43),
    cap = paint(0x9c9fa3),
    pit = worn(wallTexture(false), look.wall);
  const p = track.points;
  const up = new T.Vector3(0, 1, 0);
  for (let i = 0; i < p.length; i++) {
    if (i % 32 === 0) await turn();
    const a = p[i],
      b = p[(i + 1) % p.length],
      s = i * track.step;
    // a tunnel has walls of its own.
    if (ctx.tunnel && s >= ctx.tunnel[0] && s < ctx.tunnel[1]) continue;
    for (const sign of [-1, 1]) {
      const left = sign < 0;
      const edge = left ? a.left : a.right,
        next = left ? b.left : b.right;
      const q = onRoad(a, sign * edge.wall),
        r = onRoad(b, sign * next.wall);
      const lift = (origin, y) => origin.clone().addScaledVector(up, y);
      const high =
        fenced ||
        s < 460 ||
        s > track.length - 250 ||
        edge.wall > 15 ||
        nets[track.key]?.(s, sign);
      const pits = sign === track.pits && (s > track.length - 90 || (walls[track.key]?.(s) ?? s < 300));
      const far = !pits && (edge.gravel > 0.5 || edge.wall > 15) && (soft[track.key]?.(s, sign) ?? true),
        low = loose[track.key]?.(s, sign),
        cushion = low ? foam[Math.floor(s / 2) % 2] : far && cushions[striped(s, sign) ? Math.floor(s / look.block) % 2 : 0];
      const top = low ? 0.62 : cushion ? 1.12 : pits || concrete ? 1.17 : 0.9;
      const u = lift(q, top),
        v = lift(r, top);
      // continue the face down below the cut in the coarser terrain. on a bridge there is none.
      const deep = decks.some(([from, to]) => s >= from && s < to) ? -0.4 : -4;
      quad(base, lift(q, deep), lift(r, deep), r, q);
      const finish = cushion ? cushion.face : pits || concrete ? pit : steel;
      const length = finish === steel ? 5.4 : 6;
      quad(finish, q, r, v, u, s / length, 0, track.step / length, 1);
      quad(
        cushion ? cushion.lid : cap,
        u,
        v,
        onRoad(b, sign * (next.wall + 0.51), top),
        onRoad(a, sign * (edge.wall + 0.51), top),
      );
      if (low) continue;
      if (high && !open[track.key]?.(s, left)) {
        const foot = onRoad(a, sign * (edge.wall + 0.48), top);
        const end = onRoad(b, sign * (next.wall + 0.48), top);
        const height = pits ? 1.72 : 2.98;
        quad(net, foot, end, lift(end, height), lift(foot, height), s / 6, 0, track.step / 6, 1, 410);
        if (i % look.every === 0) {
          beam(foot, lift(foot, height + 0.07), 0.105, look.post, false, 390);
          if (!pits)
            beam(
              lift(foot, height),
              onRoad(a, sign * edge.wall, top + height + 0.67),
              0.08,
              look.arm,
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
