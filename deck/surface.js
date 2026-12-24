import * as T from "./three.js";
import { sun } from "./light.js";
import { shutter } from "./shutter.js";

// the way that the eye travels over the ground, in metres per second.
export const ground = { rush: { value: new T.Vector2() }, shutter };

const dice = `
  vec4 dice(vec2 c) {
    vec4 p=fract(c.xyxy*vec4(.1031,.103,.0973,.1099));
    p+=dot(p,p.wzxy+33.33);
    return fract((p.xxyz+p.yzzw)*p.zywx);
  }`;

// broken stones of about 11 millimetres, rolled into tar, on 2.56 m. red is their
// height and green their tone. the highest stone wins. each row lies half a stone
// beside the last one, so no grid shows. tar and sand fill the gaps.
const bed = `
  ${dice}
  varying vec2 at;
  void main() {
    const float cells=224.;
    vec2 p=at*cells;
    vec4 sand=dice(mod(floor(p*4.),4.*cells)+13.);
    vec2 best=vec2(.1*sand.x,.16+.3*sand.y*sand.y);
    float row=floor(p.y);
    for(int i=0;i<9;i++) {
      float y=row+float(i/3)-1.,shift=.5*mod(y,2.);
      vec2 c=vec2(floor(p.x-shift)+float(i%3)-1.,y);
      vec4 r=dice(mod(c,cells)),k=dice(mod(c,cells)+131.);
      vec2 to=p-c-vec2(shift,0.)-.5-(r.xy-.5)*.9,turn=vec2(cos(r.w*3.14),sin(r.w*3.14));
      to=vec2(dot(to,turn),dot(to,vec2(-turn.y,turn.x))*(1.+.5*k.w));
      // six sides, a flat top that leans, and a bevel between them.
      float side=max(abs(to.x),max(abs(dot(to,vec2(.5,.87))),abs(dot(to,vec2(-.5,.87)))));
      float height=min((1.-side/(.3+.36*r.z*r.z))*2.2,.55+.45*k.x)+dot(to,k.zw-.5)*.6;
      float tone=.2+.17*k.y+.2*smoothstep(.76,1.,k.y)+.45*step(.988,k.z);
      if(height>best.x) best=vec2(height,tone);
    }
    gl_FragColor=vec4(best,0.,1.);
  }`;

// the same stones in the light of this hour. red and green lean the surface, blue
// is its tone and alpha the sun that gets past the neighbours. a stone stands up
// to 5 mm above the tar and one texel is 2.5 mm wide.
const stones = `
  varying vec2 at;
  uniform sampler2D bed;
  uniform vec3 sun;
  float high(vec2 step) { return textureLod(bed,at+step/1024.,0.).r; }
  void main() {
    vec2 here=textureLod(bed,at,0.).rg;
    vec2 tilt=vec2(high(vec2(1.,0.))-high(vec2(-1.,0.)),high(vec2(0.,1.))-high(vec2(0.,-1.)));
    float lit=1.,steep=length(sun.xz);
    for(float i=1.;i<7.;i++) lit=min(lit,1.-smoothstep(0.,.25,high(sun.xz/steep*i)-here.r-sun.y/steep*i*.5));
    float open=clamp(1.-2.2*(textureLod(bed,at,2.5).r-here.r),.05,1.25);
    gl_FragColor=vec4(clamp(tilt,-1.,1.)*.5+.5,here.g*open*1.82,lit);
  }`;

// the marks of many races on 10.24 m by 82 m around the racing line. red is the
// rubber of single tyres, green the crumbs beside them, blue the tone of the
// tarmac, which changes much faster across the road than along it. a locked car
// slides straight on while the road bends away: alpha holds its two black lines,
// which leave the others in a soft curve and end inside of the picture.
const wear = `
  ${dice}
  varying vec2 at;
  // soft lumps between zero and one that repeat after n cells.
  float lumps(vec2 p,vec2 n) {
    vec2 c=floor(p),f=p-c;
    f*=f*(3.-2.*f);
    return mix(mix(dice(mod(c,n)+n).x,dice(mod(c+vec2(1.,0.),n)+n).x,f.x),
               mix(dice(mod(c+vec2(0.,1.),n)+n).x,dice(mod(c+1.,n)+n).x,f.x),f.y);
  }
  void main() {
    vec2 p=vec2(at.x-.5,at.y)*vec2(10.24,82.);
    float rubber=0.;
    for(int i=0;i<56;i++) {
      vec4 r=dice(vec2(i,3.)),k=dice(vec2(i,9.));
      float along=mod(p.y-r.x*82.,82.),length=9.+66.*r.y*r.y;
      float middle=p.x-(k.x+k.y-1.)*2.9-(r.w-.5)*.03*along;
      float tyre=abs(abs(middle)-.8)/(.1+.05*k.w);
      float ribs=.1+.9*lumps(vec2(middle*31.,along*.16+k.z*40.),vec2(997.));
      rubber+=(1.-smoothstep(.72,1.,tyre))*ribs*smoothstep(0.,4.,along)*(1.-smoothstep(length*.55,length,along))*(.12+.9*pow(r.z,5.));
    }
    vec4 crumb=dice(floor(at*vec2(512.,1024.))+7.);
    float loose=step(.965,crumb.x)*smoothstep(1.7,2.6,abs(p.x))*crumb.y;
    // from the lanes of the paver down to the fine lines that show at speed.
    float tone=.2*lumps(at*vec2(12.,5.),vec2(12.,5.))+.25*lumps(at*vec2(40.,9.),vec2(40.,9.))
      +.15*lumps(at*vec2(128.,16.),vec2(128.,16.))+.2*lumps(at*vec2(400.,20.),vec2(400.,20.))
      +.2*lumps(at*vec2(24.,170.),vec2(24.,170.));
    float skid=0.;
    for(int i=0;i<5;i++) {
      vec4 r=dice(vec2(i,21.)),k=dice(vec2(i,27.));
      float length=30.+30.*r.x,t=(p.y-r.y*(82.-length))/length;
      float middle=abs(mod(p.x-3.*(r.z-.5)-24.*(r.w-.5)*t*t+5.12,10.24)-5.12);
      float wheel=1.-smoothstep(.09+.05*k.y,.11+.05*k.y,abs(middle-.78));
      skid=max(skid,wheel*k.x*smoothstep(0.,.08,t)*(1.-smoothstep(.6,.98,t)));
    }
    gl_FragColor=vec4(1.-exp(-rubber),loose,tone,skid);
  }`;

// the paint and the cabin of the cars take their grain from the same stones.
export const grit = { value: null };

// the graphics card draws both pictures itself, so that nobody has to download
// them. the stones throw their shadows along the sun of the circuit.
export async function layGround(paint, textures) {
  const picture = () =>
    new T.WebGLRenderTarget(1024, 1024, {
      wrapS: T.RepeatWrapping,
      wrapT: T.RepeatWrapping,
      minFilter: T.LinearMipmapLinearFilter,
      generateMipmaps: true,
      depthBuffer: false,
      anisotropy: 4,
    });
  // the road takes its two pictures at once. they are filled a moment later.
  for (const name of ["stones:1", "wear:1"]) if (!textures.has(name)) textures.set(name, picture().texture);
  grit.value = textures.get("stones:1");
  const draw = async (fragmentShader, target, uniforms = {}, after) => {
    const material = new T.ShaderMaterial({
      uniforms,
      depthTest: false,
      blending: T.NoBlending,
      vertexShader: `
      varying vec2 at;
      void main() { at=uv; gl_Position=vec4(position,1.); }`,
      fragmentShader,
    });
    await paint(material, target, after);
    material.dispose();
  };
  const rough = picture();
  await Promise.all([
    draw(stones, textures.get("stones:1").renderTarget, { bed: { value: rough.texture }, sun: { value: sun } }, draw(bed, rough)),
    draw(wear, textures.get("wear:1").renderTarget),
  ]);
  rough.dispose();
}

T.ShaderChunk.ground = `
  uniform sampler2D stones, wear;
  uniform vec2 rush;
  uniform float shutter;

  // the share of a pixel of width w that a stripe covers. r is half the stripe.
  float stripe(float d, float r, float w) {
    float ws = max(w, 1e-5);
    return clamp((r + .5 * ws - abs(d)) / min(ws, 2. * r), 0., 1.) * min(1., 2. * r / ws);
  }

  // stretch a pixel on the ground along the way of the eye while the shutter is open.
  // single stones melt away at speed, and that keeps the road calm.
  void streak(inout vec2 dx, inout vec2 dy) {
    vec2 way = rush * shutter;
    float x = dot(dx, way), y = dot(dy, way);
    if (abs(x) > abs(y)) dx += way * sign(x);
    else dy += way * sign(y);
  }

  // one pixel of stones: how far they lean, their tone, and the sun that gets past
  // their neighbours. the picture is this many metres wide, so gravel can be larger.
  vec4 stone(vec2 at, vec2 dx, vec2 dy, float size) {
    vec4 t = textureGrad(stones, at / size, dx / size, dy / size);
    return vec4(t.xy * 2. - 1., t.z * 2., t.w);
  }
  // relief that is too small to see in a pixel of this size turns into roughness.
  float unseen(vec2 dx, vec2 dy, float size) {
    float small = max(dot(dx, dx), dot(dy, dy)) / (size * size * .00001);
    return .1 * small / (1. + small);
  }

  // rough ground is brighter with the sun behind you, because its stones hide
  // their own shadows. it shines when the sun stands ahead. rough is the square
  // of the width of that shine, and only the tops of the stones take part in it.
  // open holds the share of the sun and of the open sky that get there.
  vec3 groundLight(vec3 colour, vec3 normal, float rough, float top, float lit, vec3 world, vec2 open) {
    vec3 view = normalize(cameraPosition - world), middle = normalize(view + sun);
    float nl = max(0., dot(normal, sun)), nv = max(.01, dot(normal, view)), nh = dot(normal, middle);
    float facing = dot(sun, view) - nl * nv;
    facing /= facing > 0. ? max(nl, nv) : 1.;
    vec3 beam = sunlight * nl * lit * open.x;
    float spread = nh * nh * (rough - 1.) + 1.;
    float edge = .04 + .96 * pow(1. - max(0., dot(view, middle)), 5.);
    float glint = edge * .36 * rough / (spread * spread)
      / (nl * sqrt(nv * nv * (1. - rough) + rough) + nv * sqrt(nl * nl * (1. - rough) + rough));
    vec4 q = sqrt(sqrt(rough)) * vec4(-1., -.0275, -.572, .022) + vec4(1., .0425, 1.04, -.04);
    float thin = min(q.x * q.x, exp2(-9.28 * nv)) * q.x + q.y;
    float sheen = .998 * thin + .04 * q.z + q.w;
    return colour * (ambient(normal) * open.y + beam * (1. + .3 * facing)) + top * (beam * glint + skyAbove * (sheen * open.y));
  }
  vec3 groundLight(vec3 colour, vec3 normal, float rough, float top, float lit, vec3 world, float seen) {
    return groundLight(colour, normal, rough, top, lit, world, vec2(seen, 1.));
  }
  vec3 groundLight(vec3 colour, vec3 normal, float rough, float top, float lit, vec3 world) {
    return groundLight(colour, normal, rough, top, lit, world, reach(world));
  }`;
