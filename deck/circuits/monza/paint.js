import * as T from "../../three.js";

// the paint beside the road, read from the picture of 2024 and from photographs of that year: green behind the kerbs of
// the slow turns with an orange bar on it and a bed of gravel in it, a green band outside the last turn, and behind that band fields of blue and
// red. the names that stand on them stay away. a field runs from one place of the lap to another, on the left (-1) or on
// the right, and lies between two distances from the middle of the road. two more numbers: what they are at its end.
const green = 0,
  orange = 1,
  blue = 2,
  crimson = 3,
  stones = 4,
  line = 5;
const fields = [
  [919, 934, 1, 5.3, 8, green, 6.6, 11],
  [934, 951, 1, 6.6, 11, green, 7, 9],
  [923, 934, 1, 6.6, 7.5, orange, 7.9, 8.8],
  [934, 945, 1, 7.9, 8.8, orange, 8.1, 9],
  [936, 960, -1, 6.9, 8.5, green, 6.8, 12.6],
  [960, 992, -1, 6.8, 12.6, green, 5.4, 7],
  [948, 962, -1, 9.4, 11.6, stones],
  [960, 975, -1, 8.1, 9, orange, 7.8, 8.7],
  [975, 988, -1, 7.8, 8.7, orange, 6.8, 7.7],
  [2136, 2150, -1, 4.6, 6, green, 4.6, 10.5],
  [2150, 2166, -1, 4.6, 10.5, green, 4.6, 7],
  [2144, 2161, -1, 5.8, 6.7, orange],
  [2179, 2186, 1, 4.7, 5, green, 4.7, 8.5],
  [2186, 2270, 1, 4.7, 8.5, green, 4.7, 6.6],
  [2184, 2200, 1, 5.9, 6.8, orange],
  [2180, 2222, 1, 8.5, 11.5, stones, 7.6, 10],
  [2190, 2285, 1, 12.5, 22, blue, 10, 20],
  [2190, 2285, 1, 22, 23.1, line, 20, 21.1],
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
  // three rows for each side: from and to of the green and of the orange, of the blue and of the red, of gravel and of a second green.
  const cells = new Float32Array(WIDE * 4 * 6).fill(0);
  for (const [from, to, side, inner, outer, kind, lastInner = inner, lastOuter = outer] of fields)
    for (let i = Math.floor((from / track.length) * WIDE); i < (to / track.length) * WIDE; i++) {
      const t = Math.min(1, Math.max(0, (((i + 0.5) / WIDE) * track.length - from) / (to - from))),
        row = (side < 0 ? 0 : 1) + 2 * (kind >> 1),
        at = 4 * (row * WIDE + i) + 2 * (kind % 2);
      cells[at] = inner + (lastInner - inner) * t;
      cells[at + 1] = outer + (lastOuter - outer) * t;
    }
  const map = new T.DataTexture(Uint16Array.from(cells, T.DataUtils.toHalfFloat), WIDE, 6, T.RGBAFormat, T.HalfFloatType);
  map.wrapS = T.RepeatWrapping;
  map.minFilter = map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return {
    uniforms: { fields: { value: map } },
    head: `
      uniform sampler2D fields;
      const vec3 fieldGreen=vec3(.018,.27,.12),fieldRed=vec3(.5,.02,.018);
      vec4 fieldAt(float s,float row) { return texture2D(fields,vec2(s/lap,(row+.5)/6.)); }`,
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
              vec4 near=fieldAt(s,side),wash=fieldAt(s,side+2.),bed=fieldAt(s,side+4.);
              runoff=mix(runoff,vec3(.02,.12,.4)*worn,beyond(x-wash.r)*beyond(wash.g-x)*step(.1,wash.g));
              runoff=mix(runoff,fieldRed*worn,beyond(x-wash.b)*beyond(wash.a-x)*step(.1,wash.a));
              // white and dark arcs run through the red.
              float arc=abs(fract((x*.9+.004*(s-5178.)*(s-5178.))/9.)-.5);
              runoff=mix(runoff,mix(white,black,step(.5,fract((x+s*.2)/18.)))*worn,clamp((.09-arc)/max(wide*.1,.004)+.5,0.,1.)*step(.1,wash.a)*beyond(x-wash.b-.6)*beyond(wash.a-.6-x));
              runoff=mix(runoff,fieldGreen*worn,beyond(x-near.r)*beyond(near.g-x)*step(.1,near.g));
              runoff=mix(runoff,fieldGreen*worn,beyond(x-bed.b)*beyond(bed.a-x)*step(.1,bed.a));
              runoff=mix(runoff,vec3(.40,.35,.28)*(.55+.45*rock.z),beyond(x-bed.r)*beyond(bed.g-x)*step(.1,bed.g));
              runoff=mix(runoff,vec3(.72,.2,.02)*worn,beyond(x-near.b)*beyond(near.a-x)*step(.1,near.a));
            }`,
  };
}
