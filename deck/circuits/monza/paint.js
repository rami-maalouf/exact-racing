import * as T from "../../three.js";

// the paint beside the road, read from the picture of 2024 and from photographs of that year: green behind the kerbs of
// the slow turns with an orange bar on it, a green band outside the last turn, and behind that band fields of blue and
// red. the names that stand on them stay away. a field runs from one place of the lap to another, on the left (-1) or on
// the right, and lies between two distances from the middle of the road. two more numbers: what they are at its end.
const green = 0,
  orange = 1,
  blue = 2,
  crimson = 3;
const fields = [
  [919, 934, 1, 5.6, 6.6, green, 5.6, 13],
  [934, 949, 1, 5.6, 13, green, 5.6, 7],
  [925, 943, 1, 8.1, 9, orange],
  [957, 974, -1, 5.6, 8, green, 5.6, 15],
  [974, 992, -1, 5.6, 15, green, 5.6, 7],
  [964, 986, -1, 8.5, 9.4, orange],
  [2136, 2150, -1, 4.6, 6, green, 4.6, 11],
  [2150, 2166, -1, 4.6, 11, green, 4.6, 7],
  [2144, 2161, -1, 7.1, 8, orange],
  [2179, 2190, 1, 4.6, 8, green, 4.6, 13],
  [2190, 2205, 1, 4.6, 13, green, 4.6, 6],
  [2184, 2200, 1, 7.1, 8, orange],
  [3938, 3982, -1, 4.6, 8, green],
  [4104, 4124, 1, 4.6, 8.4, green],
  [2862, 2910, 1, 4.6, 8, green],
  [5112, 5260, 1, 5.4, 8, green],
  [5128, 5150, -1, 5.6, 8, green, 5.6, 9.4],
  [5150, 5440, -1, 5.6, 9.4, green],
  [5440, 5470, -1, 5.6, 9.4, green, 5.6, 6.4],
  [5151, 5176, -1, 11, 18, crimson, 11, 34],
  [5176, 5207, -1, 11, 34, crimson, 11, 26],
  [5214, 5276, -1, 9.4, 15.5, blue],
];

const WIDE = 4096;

export function painting(track) {
  // two rows for each side: from and to of the green and of the orange, then of the blue and of the red.
  const cells = new Float32Array(WIDE * 4 * 4).fill(0);
  for (const [from, to, side, inner, outer, kind, lastInner = inner, lastOuter = outer] of fields)
    for (let i = Math.floor((from / track.length) * WIDE); i < (to / track.length) * WIDE; i++) {
      const t = Math.min(1, Math.max(0, (((i + 0.5) / WIDE) * track.length - from) / (to - from))),
        row = (side < 0 ? 0 : 1) + (kind > 1 ? 2 : 0),
        at = 4 * (row * WIDE + i) + 2 * (kind % 2);
      cells[at] = inner + (lastInner - inner) * t;
      cells[at + 1] = outer + (lastOuter - outer) * t;
    }
  const map = new T.DataTexture(Uint16Array.from(cells, T.DataUtils.toHalfFloat), WIDE, 4, T.RGBAFormat, T.HalfFloatType);
  map.wrapS = T.RepeatWrapping;
  map.minFilter = map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return {
    uniforms: { fields: { value: map } },
    head: `
      uniform sampler2D fields;
      const vec3 fieldGreen=vec3(.018,.27,.12),fieldRed=vec3(.5,.02,.018);
      vec4 fieldAt(float s,float row) { return texture2D(fields,vec2(s/lap,(row+.5)*.25)); }`,
    // blocks of two and a half metres: red, white, green, white.
    kerb: `
            slab=mix(white,fieldRed,clamp(.5-(abs(mod(s,10.)-1.25)-1.25)/far,0.,1.));
            slab=mix(slab,fieldGreen*1.1,clamp(.5-(abs(mod(s,10.)-6.25)-1.25)/far,0.,1.));
            slab=mix(concrete,slab,step(.5,finish.y));`,
    // the wide places are older and paler than the road, and what is narrow is the foot of the white line.
    ground: `
            {
              float width=verge.x-strip.z-kerb;
              runoff=width>.6?vec3(.21,.205,.192)*rock.z*(.65+.35*used.b):colour;
              // both escape roads of the slow turns got the new black tarmac.
              if(s>2140.&&s<2320.||s>4110.&&s<4360.||s>340.&&s<660.||s>1076.&&s<1140.||s>5550.) runoff*=.52;
              float side=d<0.?0.:1.,worn=.86+.14*rock.z;
              vec4 near=fieldAt(s,side),wash=fieldAt(s,side+2.);
              runoff=mix(runoff,vec3(.02,.12,.4)*worn,beyond(x-wash.r)*beyond(wash.g-x)*step(.1,wash.g));
              runoff=mix(runoff,fieldRed*worn,beyond(x-wash.b)*beyond(wash.a-x)*step(.1,wash.a));
              // white and dark arcs run through the red.
              float arc=abs(fract((x*.9+.004*(s-5178.)*(s-5178.))/9.)-.5);
              runoff=mix(runoff,mix(white,black,step(.5,fract((x+s*.2)/18.)))*worn,clamp((.09-arc)/max(wide*.1,.004)+.5,0.,1.)*step(.1,wash.a)*beyond(x-wash.b-.6)*beyond(wash.a-.6-x));
              runoff=mix(runoff,fieldGreen*worn,beyond(x-near.r)*beyond(near.g-x)*step(.1,near.g));
              runoff=mix(runoff,vec3(.72,.2,.02)*worn,beyond(x-near.b)*beyond(near.a-x)*step(.1,near.a));
            }`,
  };
}
