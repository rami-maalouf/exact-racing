import * as T from "../three.js";
import { anchor, local } from "./kit.js";

// 2026 event maps, projected onto distance from the control line. the sign
// indicates which side of the track the panel hangs over. negative is left.
export const panels = {
  spa: [
    246, -658, -978, -1236, -1722, -2298, -2662, -2894, -3198, 3662, 4006, -4380, 4752, -4874, -5124, -5514,
    -5786, 6246, -6552, 6890, 6998,
  ],
  spielberg: [
    -326, -554, -802, 1128, -1290, -1476, 1818, -2096, -2338, 2556, 2892, 3248, -3466, -3666, -3956, 4280,
  ],
  vegas: [
    17, 256, 514, -774, -1179, -1469, 1783, 1926, 2032, 2219, -2519, -2725, -2896, 3168, 3573, 3967, 4422, 5097, 5383,
    5705, 5978,
  ],
  // the map of the event shows 19 of them. where each one hangs is an estimate: before the corner that it warns of.
  monaco: [
    -96, 262, -420, 610, -742, 866, -1040, 1196, -1300, -1392, 1500, -1690, 1880, -2040, 2230, -2470, 2640, -2830, 2985,
  ],
  silverstone: [
    -300, -800, 1020, 1200, 1530, 1800, -2170, -2480, -2900, -3560, 3960, -4160, 4420, -4860, 5330, -5680, -5881,
  ],
  suzuka: [
    -47, -328, -685, -900, 1100, -1253, 1384, -1558, 1760, 1878, 1993, 2172, -2330, -2480, -2609, 2770, 2931,
    -3172, -3301, -3568, 3839, 4018, 4219, 4463, 4754, 5038, 5191, -5398, -5624,
  ],
  // read from the map by tools/interlagos/fia.mjs.
  interlagos: [
    -92, -278, -553, 883, -1292, 1629, -1980, -2180, -2377, 2501, -2722, 3004, 3275, 3608, 3744, 4089,
  ],
  austin: [
    5, 335, 534, 733, -1100, -1478, 1668, 1886, 2089, 2469, 2740, -2934, -3207, 3651, 3888, -4180, -4483, -4614,
    4989, 5279,
  ],
  montreal: [
    -4, -401, -605, 822, -1047, 1193, -1410, -1651, -1922, 2155, 2553, -2844, 3219, -3754, 4026,
  ],
  monza: [
    -2, -422, -784, 1088, -1350, -1582, 1964, -2372, -2818, 3054, 3430, -3540, 3796, 4426, -4972, -5346, -5498,
  ],
  miami: [
    -6, -352, -504, -704, -920, -1086, 1420, 1670, -1864, -2144, 2562, 3038, 3186, 3362, 3464, 3572, -3990, 4462, 4878,
    5032, -5172,
  ],
};

// what the race directors ask for before a blind place: a panel repeats the yellow of the next one, as places in the
// lists above. at spa panel 01 stands just before the control line, so 06 has place 4. at interlagos 01 has place 0.
const echoes = { spa: [[3, 4], [2, 3]], vegas: [[7, 8], [10, 11], [12, 13], [17, 18]], suzuka: [[8, 9], [12, 13], [15, 16], [25, 26]], interlagos: [[14, 15], [13, 14]], austin: [[16, 17]] };

// local information only. the screen before a stopped or crashing car shows
// yellow. the next one shows clear unless there is another incident ahead.
export function advisories(track, state, lamps, sites = panels[track.key]) {
  lamps.fill(0);
  if (state.phase !== "racing") return;
  for (const car of state.cars) {
    if (car.finish) continue;
    const stopped = state.time > 7 && Math.abs(car.speed) < 4;
    const backwards = car.speed * Math.cos(car.h - track.at(car.s).h) < -3;
    if (!stopped && !backwards && car.impact < 1.5) continue;
    const at = ((car.s % track.length) + track.length) % track.length;
    const next = sites.findIndex((s) => Math.abs(s) > at);
    const green = next < 0 ? 0 : next;
    const yellow = (green + sites.length - 1) % sites.length;
    lamps[yellow] = 2;
    if (lamps[green] === 0) lamps[green] = 1;
  }
  if (sites !== panels[track.key]) return;
  for (const [panel, next] of echoes[track.key] ?? []) if (lamps[next] === 2) lamps[panel] = 2;
}

export function lightPanels(ctx) {
  const { track, block, quad } = ctx;
  const sites = panels[track.key],
    lamps = new Float32Array(sites.length);
  // share the same face across a whole circuit, including the dot matrix.
  const display = new T.ShaderMaterial({
    uniforms: { lamps: { value: lamps } },
    vertexShader: `
      varying vec2 coord;
      varying float signal;
      uniform float lamps[${sites.length}];
      void main(){
        signal=lamps[int(floor(uv.x))];
        coord=vec2(fract(uv.x),uv.y);
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 coord;
      varying float signal;
      void main(){
        vec2 p=coord*vec2(36.,24.);
        float lit=1.-smoothstep(.28,.46,distance(fract(p),vec2(.5)));
        float led=mix(.3+.7*lit,.84,smoothstep(.3,.95,length(fwidth(p))));
        vec3 color=signal>1.5 ? vec3(1.,.76,.006) : signal>.5 ? vec3(.022,.98,.19) : vec3(.019,.025,.03);
        gl_FragColor=vec4(color*led,1.);
        #include <colorspace_fragment>
      }`,
  });
  sites.forEach((site, i) => {
    const side = Math.sign(site),
      p = track.at(Math.abs(site));
    const wall = anchor(p, side * (side < 0 ? p.left.wall : p.right.wall));
    block(wall, side * 0.61, 0, 0.12, 0.17, 4.54, 0.2, 0x56626c);
    block(wall, -side * 0.27, 0, 4.38, 2.12, 0.12, 0.16, 0x727f85);
    block(wall, -side * 0.57, 0, 3.16, 1.78, 1.24, 0.26, 0x1c2023);
    block(wall, -side * 0.57, -0.16, 4.34, 1.84, 0.08, 0.42, 0x303641);
    const corner = (x, y) => local(wall, x - side * 0.57, 3.24 + y, -0.134);
    quad(
      display,
      corner(-0.81, 0),
      corner(0.81, 0),
      corner(0.81, 1.08),
      corner(-0.81, 1.08),
      i + 0.001,
      0,
      0.998,
      1,
      460,
    );
  });
  return (state) => advisories(track, state, lamps);
}
