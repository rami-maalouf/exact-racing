import * as T from "./three.js";
import { light } from "./light.js";

// size the receiver for the maximum reach of the sun at roof height.
// its displaced centre follows the sun, so only a small area is shaded.
const receiver = new T.PlaneGeometry(2, 2, 4, 8).rotateX(-Math.PI / 2);

export function vehicleShadow({ id, halfLength = 2.12, halfWidth = 1.03 }, { wheels, body, wing }) {
  const tall = id === "g63" || id === "sarge" || id === "fillmore" || id === "larry-rv" || id === "tow-mater";
  const { widths, preview } = body.userData;
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    // the ground keeps the light of the sky, which is blue. the alpha of the
    // picture goes above one in a shadow, so that its edge stays calm.
    blending: T.CustomBlending,
    blendSrc: T.ZeroFactor,
    blendDst: T.SrcColorFactor,
    blendSrcAlpha: T.OneFactor,
    blendDstAlpha: T.OneFactor,
    defines: id === "formula" ? { OPEN_WHEEL: 1 } : tall ? { SUV: 1 } : wing?.visible ? { WING: 1 } : {},
    uniforms: {
      ...light,
      footprint: {
        value: new T.Vector3(
          halfWidth,
          halfLength,
          preview?.height ?? (tall ? 1.97 : id === "m3" ? 1.43 : id === "formula" ? 1.04 : 1.28),
        ),
      },
      roadCurve: { value: new T.Vector3() },
      tyres: {
        value: wheels.map(({ position: p }) => new T.Vector4(p.x, p.z, widths[p.z < 0 ? 0 : 1] / 2, p.y)),
      },
    },
    vertexShader: `
      #include <light>
      uniform vec3 footprint, roadCurve;
      flat varying vec3 sky;
      varying vec2 ground;
      varying vec2 slope;
      varying vec2 across;
      varying float strength;

      void main() {
        // rotate the fixed world light into the car's moving frame.
        slope = -vec2(dot(sun,modelMatrix[0].xyz),dot(sun,modelMatrix[2].xyz))/max(.12,dot(sun,modelMatrix[1].xyz));
        across = normalize(vec2(-slope.y,slope.x));
        vec2 drift = slope*(footprint.z*.5);
        ground = position.xz * (max(vec2(1.39,2.94),footprint.xy+.45) + abs(drift)) + drift;
        // the share of the light on the ground here that comes from the sky.
        vec3 soft = ambient(vec3(0.,1.,0.));
        sky = soft / (soft + sunlight * (sun.y * sunReach(modelMatrix[3].xyz)));
        // stay under the contact patch in low, close views. build up
        // clearance on the more distant cars for crests and banking.
        float run = dot(ground, roadCurve.xy);
        float lift = mix(.012,.069,smoothstep(6.,23.,length(modelViewMatrix[3].xyz)));
        lift += clamp(roadCurve.z * run * run, -.15, .15);
        vec4 eye = modelViewMatrix * vec4(ground.x,lift,ground.y,1.);
        strength = 1. - smoothstep(65.,185.,-eye.z);
        gl_Position = projectionMatrix * eye;
      }
    `,
    fragmentShader: `
      varying vec2 ground;
      varying vec2 slope;
      varying vec2 across;
      varying float strength;
      uniform vec4 tyres[4];
      uniform vec3 footprint;
      flat varying vec3 sky;

      // soft signed distance to the underside and the four tyre contact patches.
      float ambient(vec2 p, vec2 size, float corner, float softness) {
        vec2 q = abs(p) - size + corner;
        float edge = length(max(q,0.)) + min(max(q.x,q.y),0.) - corner;
        return 1.-smoothstep(-softness,softness,edge);
      }

      // the silhouette of a box swept along the light ray is bounded by the
      // projected x and z extents and the two sides parallel to the ray.
      float projectHull(vec2 centre, vec2 size, float base, float top, float radius) {
        vec2 p = ground - centre - slope * (.5*(base+top));
        vec2 sweep = abs(slope) * (.5*(top-base));
        vec2 q = abs(p) - size - sweep + radius;
        float edge = length(max(q,0.)) + min(max(q.x,q.y),0.) - radius;
        edge = max(edge, abs(dot(p,across)) - dot(size-radius,abs(across)) - radius);
        float softness = .026 + .074*top;
        return 1.-smoothstep(-softness,softness,edge);
      }

      void main() {
        float contact;
        float occlusion;
        #ifdef OPEN_WHEEL
          contact = .64*ambient(ground-vec2(0.,-.34),vec2(.86,1.18),.21,.31);
          contact = max(contact,.61*ambient(ground-vec2(0.,-1.67),vec2(.57,.46),.13,.25));
          contact = max(contact,.44*ambient(ground-vec2(0.,1.29),vec2(.19,.96),.14,.26));
          contact = max(contact,.52*ambient(ground-vec2(0.,2.34),vec2(.92,.24),.09,.18));
          // floor, sidepods, engine cover, cockpit and nose.
          occlusion = projectHull(vec2(0.,-.34),vec2(.91,1.18),.07,.16,.1);
          occlusion = max(occlusion,projectHull(vec2(0.,-.18),vec2(.85,.68),.16,.57,.24));
          occlusion = max(occlusion,projectHull(vec2(0.,-.48),vec2(.37,1.28),.14,.72,.25));
          occlusion = max(occlusion,projectHull(vec2(0.,-.36),vec2(.2,.37),.65,1.04,.15));
          occlusion = max(occlusion,projectHull(vec2(0.,1.35),vec2(.21,.97),.23,.52,.12));
          // front wing, rear wing and suspension.
          occlusion = max(occlusion,projectHull(vec2(0.,-1.77),vec2(.58,.43),.09,.18,.09));
          occlusion = max(occlusion,projectHull(vec2(0.,-1.96),vec2(.14,.08),.17,.82,.03));
          occlusion = max(occlusion,projectHull(vec2(0.,2.33),vec2(.96,.28),.08,.23,.052));
          occlusion = max(occlusion,projectHull(vec2(0.,-2.05),vec2(.56,.195),.72,.96,.042));
          occlusion = max(occlusion,projectHull(vec2(0.,-1.61),vec2(.61,.09),.22,.41,.03));
          occlusion = max(occlusion,projectHull(vec2(0.,1.6),vec2(.68,.05),.25,.38,.022));
        #else
          vec2 body = footprint.xy;
          #ifdef SUV
            // the light of the sky gets far in under a floor that is 39 cm high.
            contact = .55*ambient(ground,body-vec2(.12,.33),.41,.45);
          #else
            contact = .73*ambient(ground,body-vec2(.077,.23),.41,.33);
          #endif
          contact = max(contact,.36*ambient(ground,body-vec2(.01,.13),.47,.59));
          #ifdef SUV
            // upright cabin, high bonnet and external spare.
            occlusion = projectHull(vec2(0.,.11),body-vec2(.03,.21),.26,1.28,.16);
            occlusion = max(occlusion,projectHull(vec2(0.,-.53),body*vec2(.86,.65),1.12,footprint.z,.15));
            occlusion = max(occlusion,projectHull(vec2(0.,-2.35),vec2(.39,.16),.71,1.49,.13));
          #else
            occlusion = projectHull(vec2(0.),body-vec2(0.,.05),.105,.64,.34);
            occlusion = max(occlusion,projectHull(vec2(0.,-.24),body*vec2(.90,.72),.52,.94,.44));
            occlusion = max(occlusion,projectHull(vec2(0.,-.32),body*vec2(.76,.46),.83,footprint.z,.36));
            #ifdef WING
              occlusion = max(occlusion,projectHull(vec2(0.,-2.05),vec2(.88,.15),1.11,1.2,.035));
              for(int i=-1;i<=1;i+=2) {
                occlusion = max(occlusion,projectHull(vec2(float(i)*.51,-1.92),vec2(.033,.07),.83,1.15,.03));
              }
            #endif
          #endif
        #endif

        // the projected wheel is a sheared ellipse extended across the tread.
        float span = sqrt(1.+slope.y*slope.y);
        float shear = slope.x*slope.y/(span*span);
        float sideScale = span/max(.12,abs(slope.x));
        for(int i=0;i<4;i++) {
          vec4 wheel=tyres[i];
          float radius=wheel.w;
          vec2 p = ground-wheel.xy;
          contact = max(contact,.92*ambient(p,vec2(wheel.z,.165),.06,.096));
          contact = max(contact,.45*ambient(p,vec2(wheel.z,.29),.14,.24));
          vec2 tread = p - slope*radius;
          float side = max(0.,abs(tread.x-tread.y*shear)-wheel.z);
          float rim = length(vec2(side*sideScale,tread.y/span));
          occlusion = max(occlusion,1.-smoothstep(radius-.055,radius+.05,rim));
        }
        vec3 left = sky*pow(1.-contact,2.2) + (1.-sky)*(1.-occlusion);
        gl_FragColor = vec4(mix(vec3(1.),left,strength),(1.-left.g)*strength);
      }
    `,
  });
  const mesh = new T.Mesh(receiver, material);
  mesh.renderOrder = -1;
  return mesh;
}
