import * as T from "./three.js";
import { sun } from "./coast.js";

// size the receiver for the maximum reach of the sun at roof height.
// its displaced centre follows the sun, so only a small area is shaded.
const receiver = new T.PlaneGeometry(5.2, 7.6).rotateX(-Math.PI / 2);

export function vehicleShadow(formula, { wheels, body }) {
  const { widths } = body.userData;
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    defines: formula ? { OPEN_WHEEL: 1 } : {},
    uniforms: {
      sun: { value: sun },
      tyres: {
        value: wheels.map(({ position: p }) => new T.Vector3(p.x, p.z, widths[p.z < 0 ? 0 : 1] / 2)),
      },
    },
    vertexShader: `
      uniform vec3 sun;
      varying vec2 ground;
      varying vec2 slope;
      varying vec2 across;
      varying float strength;

      void main() {
        // rotate the fixed world light into the car's moving frame.
        slope = -vec2(dot(sun,modelMatrix[0].xyz),dot(sun,modelMatrix[2].xyz))/max(.12,dot(sun,modelMatrix[1].xyz));
        across = normalize(vec2(-slope.y,slope.x));
        ground = position.xz + slope*.57;
        // stay under the contact patch in low, close views. build up
        // clearance on the more distant cars for crests and banking.
        float lift = mix(.007,.069,smoothstep(6.,23.,length(modelViewMatrix[3].xyz)));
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
      uniform vec3 tyres[4];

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
          contact = .73*ambient(ground,vec2(.91,2.03),.41,.33);
          contact = max(contact,.36*ambient(ground,vec2(1.,2.1),.47,.59));
          // sill, wheel arches, cabin and high-mounted rear aerofoil.
          occlusion = projectHull(vec2(0.,0.),vec2(1.03,2.12),.105,.61,.39);
          occlusion = max(occlusion,projectHull(vec2(0.,-.24),vec2(.85,1.41),.52,.9,.44));
          occlusion = max(occlusion,projectHull(vec2(0.,-.38),vec2(.69,.84),.83,1.23,.36));
          occlusion = max(occlusion,projectHull(vec2(0.,-1.91),vec2(.95,.11),1.12,1.18,.035));
          for(int i=-1;i<=1;i+=2) {
            occlusion = max(occlusion,projectHull(vec2(float(i)*.51,-1.846),vec2(.033,.07),.59,1.15,.03));
          }
        #endif

        // the projected wheel is a sheared ellipse extended across the tread.
        float span = sqrt(1.+slope.y*slope.y);
        float shear = slope.x*slope.y/(span*span);
        float sideScale = span/max(.12,abs(slope.x));
        for(int i=0;i<4;i++) {
          vec3 wheel=tyres[i];
          vec2 p = ground-wheel.xy;
          contact = max(contact,.92*ambient(p,vec2(wheel.z,.165),.06,.096));
          contact = max(contact,.45*ambient(p,vec2(wheel.z,.29),.14,.24));
          vec2 tread = p - slope*.352;
          float side = max(0.,abs(tread.x-tread.y*shear)-wheel.z);
          float rim = length(vec2(side*sideScale,tread.y/span));
          occlusion = max(occlusion,1.-smoothstep(.298,.400,rim));
        }
        float cover = (1.-(1.-contact)*(1.-.415*occlusion))*strength;
        gl_FragColor = vec4(.0025,.004,.009,cover);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new T.Mesh(receiver, material);
  mesh.renderOrder = -1;
  return mesh;
}
