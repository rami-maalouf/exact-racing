import * as T from "../../three.js";
import { light } from "../../light.js";
import { water, waves } from "../../aurelia/sea.js";

export const SEA = 0.25;

// the open sea, and the port behind its two moles. there the water is calm and green, and the town stands in it.
export async function sea(ctx) {
  const time = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: { ...light, waves: await waves(ctx.turn), time },
    vertexShader: `
      varying vec3 world;
      void main() {
        world = (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
      }`,
    fragmentShader: `
      #include <light>
      varying vec3 world;
      ${water}
      void main() {
        vec3 way = cameraPosition - world, v = normalize(way);
        // the line between the ends of the two moles, and the line of the long mole.
        vec2 p = world.xz;
        float port = (1. - smoothstep(-30., 30., dot(p - vec2(705., -190.), vec2(.8, .6)))) * step(-280., p.y);
        vec4 w = swell(p, port * .5);
        w *= mix(vec4(1.), vec4(.75, .75, .56, .56), port);
        float sigma = sqrt(dot(w.zw, vec2(.5)));
        vec3 n = leaning(w, v, sigma);
        float mirror = mirrored(v, n, sigma);
        vec3 r = reflect(-v, n);
        r.y = abs(r.y);
        vec3 sky = skyLight(r, .12 + sigma);
        // the houses go up the hill behind the port, so a low ray ends on a pale wall.
        float town = port * (1. - smoothstep(.1, .42, r.y)) * smoothstep(-.5, .1, dot(normalize(r.xz), vec2(-.8, -.25)));
        sky = mix(sky, vec3(.4, .36, .3) * (ambient(vec3(.5, .5, .5)) + .25 * sunlight), town * .75);
        vec3 body = mix(vec3(.006, .034, .055), vec3(.012, .058, .062), port)
          * (ambient(vec3(0., 1., 0.)) * 1.5 + sunlight * .5);
        vec3 colour = mix(body, sky, mirror);
        vec3 h = normalize(v + sun);
        vec2 need = -h.xz / h.y - w.xy, spread = w.zw + .0011;
        float share = exp(-.5 * dot(need * need, 1. / spread)) / (6.2832 * sqrt(spread.x * spread.y));
        float up = h.y * h.y;
        float glint = share * (.02 + .98 * pow(1. - max(dot(v, h), 0.), 5.)) * 3.1416 / (4. * (v.y + .4 * sigma) * up * up);
        colour += sunlight * min(glint, 10.);
        gl_FragColor = vec4(air(colour, world), 1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(new T.CircleGeometry(15500, 48), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(300, SEA, 0);
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  mesh.name = "sea";
  ctx.scene.add(mesh);
  return time;
}
