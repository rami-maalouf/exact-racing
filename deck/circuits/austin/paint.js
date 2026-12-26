import * as T from "../../three.js";
import { once } from "../../layers.js";

// the paint beside the road of austin, measured in the public picture of august 2024: broad bands in the
// colours of the flag with stars thrown over them, and the flag of texas outside turn 12. white lies below
// all of it. a page is a part of the lap: from s to s, then from and to in metres beside the middle of the
// road, to the left when negative. a band is its colour and rows of s, its inner and its outer edge.
const pages = [
  {
    from: 4490,
    to: 5020,
    side: -1,
    near: 7.5,
    far: 40,
    bands: [
      ["white", [4497, 5, 22], [4510, 5, 23], [4515, 5, 26], [4520, 5, 29.4], [4526, 5, 32.4], [4530, 5, 32.3], [4540, 5, 31.7], [4550, 5, 30.9], [4560, 5, 30.5], [4595, 5, 30.4], [4604, 5, 29.2], [4815, 5, 29.1], [4822, 5, 30], [4830, 5, 30.5], [4860, 5, 31.5], [4960, 5, 31.7], [4972, 5, 30.5], [4978, 5, 29.5], [4984, 5, 25], [4990, 5, 22], [5000, 5, 18], [5010, 5, 14], [5015, 5, 9]],
      ["red", [4518, 26.3, 29.3], [4530, 26, 30.3], [4540, 25.4, 29.7], [4550, 25, 29], [4560, 24.6, 28.6], [4700, 24.7, 28.9], [4800, 25, 29.2], [4840, 25.2, 29.4], [4970, 25.2, 29.4], [4978, 25, 27], [4982, 24.9, 25.3]],
      ["blue", [4503, 21, 22.4], [4510, 21, 23.2], [4520, 20.8, 24.9], [4530, 20.4, 24.5], [4540, 19.9, 24], [4550, 19.4, 23.6], [4560, 18.9, 23], [4700, 19.1, 23.3], [4800, 19.3, 23.5], [4840, 19.7, 23.8], [4984, 19.7, 23.7], [4990, 19.7, 21.8], [4994, 19.7, 20]],
      ["blue", [4498, 15.4, 19.6], [4520, 15.3, 19.2], [4530, 15, 19.1], [4540, 14.6, 18.6], [4550, 14, 17.9], [4560, 13.5, 17.6], [4700, 13.6, 17.7], [4800, 14, 18], [4840, 14.2, 18.3], [4860, 13.9, 18.1], [4999, 14.1, 18], [5008, 14, 14.4]],
    ],
    stars: [
      ["white", 542, -165.9, 3.8, -21], ["blue", 546.2, -153.7, 3.9, -24], ["red", 545.1, -140.5, 4.3, -32], ["white", 555.7, -141.4, 3.5, 22],
      ["blue", 559.3, -132.4, 1.7, -31], ["white", 534.6, -91.1, 6.9, -27], ["red", 543, -83.9, 4.7, -31], ["blue", 534.7, -74, 2.4, 16],
      ["white", 525.9, -69.4, 3.4, 35], ["red", 516.7, -60.3, 1.7, -3], ["red", 526.5, -59.8, 3.2, -5], ["white", 532.4, -63.8, 1.6, -12],
      ["white", 516.2, -51.9, 3.5, 34], ["white", 508.2, -49.7, 1.8, 10], ["red", 504.9, -45.1, 1.2, 6], ["white", 503.3, -38.2, 1.8, 13],
      ["blue", 539.9, -104.7, 5.6, -16], ["red", 548.4, -122.5, 15.2, -3],
      ["white", 269.2, -48.1, 1.8, 29], ["blue", 259.3, -50.2, 1.2, 32], ["blue", 261, -58.5, 2.1, -4], ["white", 252.6, -57.9, 3.1, 33],
      ["red", 254.9, -66, 2.1, -32], ["blue", 244.2, -66.9, 2.6, -13], ["white", 249.2, -77.1, 5, 10], ["red", 236.2, -80.8, 3.6, -30],
      ["red", 241.6, -93.6, 5.3, 0], ["white", 226.3, -94.1, 6.8, -33], ["blue", 232.7, -104.7, 1.5, 0], ["blue", 222.1, -110.4, 5.8, -2],
      ["red", 208.5, -128.1, 15.8, 10], ["red", 204.6, -146.6, 2.1, -33], ["white", 192.9, -147.3, 6.7, -34], ["red", 189.4, -160.2, 4.4, -28],
    ],
  },
  {
    from: 1180,
    to: 1540,
    side: 1,
    near: 7.5,
    far: 45,
    bands: [
      ["white", [1190, 5, 26], [1340, 5, 23.2], [1430, 5, 23.1], [1450, 5, 22.2], [1480, 5, 22.8], [1500, 5, 23.1], [1510, 5, 20.9], [1520, 5, 20.1], [1526, 5, 19.8]],
      ["red", [1190, 25.1, 47], [1260, 25.1, 47], [1290, 24, 47], [1297, 23.8, 46], [1310, 23.6, 33.4], [1320, 23.6, 31.4], [1330, 23.2, 27.4], [1340, 23.1, 24.6], [1348, 23, 23.1], [1363, 23, 23.1], [1370, 23, 24.4], [1380, 23, 27], [1390, 23, 28.6], [1400, 22.8, 29.4], [1430, 23.1, 29.6], [1450, 22.2, 28.8], [1470, 22.5, 29], [1480, 22.8, 28.4], [1490, 23, 25.8], [1498, 23, 23.1]],
      ["blue", [1185, 5, 15.7], [1290, 5, 15.8], [1300, 5, 16.2], [1340, 5, 15.8], [1400, 5, 15.4], [1420, 5, 15.9], [1450, 5, 14.9], [1462, 5, 14.9], [1480, 5, 15.5], [1526, 5, 15.8]],
    ],
    // the ground before and outside the paint: its edge runs across the bend and not along the road.
    bare: [[690, -31.2], [712, -36.5], [730.6, -41], [750.4, -46.1], [755.8, -60.3], [761, -70.5], [774, -84.5], [781.8, -90.7], [800.5, -106.5], [830, -106.5], [830, -10], [690, -10]],
    stars: [
      ["blue", 753.9, -83.1, 17.8, -4], ["blue", 742.1, -58.1, 7.1, -11], ["red", 732.8, -71.9, 5.1, -11], ["red", 726.7, -46.7, 2.8, 7],
      ["white", 736.7, -45.3, 3.4, 28], ["white", 756.7, -62.6, 4.9, 9], ["red", 766.6, -75.8, 3.3, 28], ["blue", 774.1, -78.2, 1.7, 28],
      ["white", 777.4, -89.5, 8.6, -32], ["red", 766.6, -99.7, 3.1, -5], ["white", 783.5, -101.5, 3, 28], ["red", 791.1, -107.6, 2.9, 15],
      ["blue", 777.4, -110, 4.6, -6],
    ],
  },
  {
    from: 3764,
    to: 3900,
    side: 1,
    near: 7.5,
    far: 45,
    bands: [
      ["white", [3770, 5, 25.2], [3800, 5, 25.2], [3805, 5, 23], [3810, 5, 22.2], [3820, 5, 21.9], [3830, 5, 21.2], [3840, 5, 20.4], [3850, 5, 19.4], [3860, 5, 18.3], [3870, 5, 17.2], [3880, 5, 16], [3889, 5, 14.4], [3891, 5, 9]],
      ["red", [3770, 25.2, 37.8], [3800, 25.2, 37.8], [3805, 23, 37.8], [3810, 22.2, 35], [3815, 22, 33.6], [3820, 21.9, 32.8], [3830, 21.2, 30.8], [3840, 20.4, 28.4], [3850, 19.4, 26], [3860, 18.3, 23.4], [3870, 17.2, 20.8], [3880, 16, 18], [3888, 14.6, 15]],
    ],
    field: ["blue", [467.5, -444.3], [539.1, -453.9], [548, -450], [541, -428], [524, -434.6], [513.8, -410], [506.5, -393], [472.3, -403.9]],
    bare: [[467.5, -444.3], [539.1, -453.9], [560, -457], [560, -480], [440, -480], [440, -380], [472.3, -403.9]],
    stars: [["white", 496.9, -425, 15.6, 13]],
  },
  {
    from: 1454,
    to: 1546,
    side: -1,
    near: 7.5,
    far: 36,
    bands: [["red", [1463, 12.4, 20.2], [1470, 12.4, 22.6], [1480, 12, 26], [1490, 11.8, 28.8], [1500, 11.8, 31.2], [1510, 11.6, 32.8], [1515, 12, 33.8], [1520, 13.2, 33], [1525, 15, 32.2], [1530, 19.2, 32], [1535, 20, 23.2], [1537, 21, 21.4]]],
  },
  {
    from: 4220,
    to: 4328,
    side: 1,
    near: 7.5,
    far: 27,
    bands: [["green", [4226, 5, 11], [4230, 5, 12.2], [4235, 5, 13.2], [4240, 5, 14.8], [4245, 5, 17.6], [4250, 5, 19.8], [4255, 5, 23.6], [4260, 5, 24.4], [4285, 5, 24.4], [4290, 5, 23.6], [4295, 5, 22.2], [4300, 5, 21], [4305, 5, 17.4], [4310, 5, 12.6], [4315, 5, 10], [4322, 5, 9]]],
  },
];

// the kerbs: a red strip all along, but for the start and a part of the back straight. a row of white blocks
// lies on the side of the road where cars use it, and the outer half is green where they leave a bend.
// ranges of metres after the line, first those on the left and then those on the right.
const kerbs = {
  gaps: [[[0, 358], [5412, 5514]], [[0, 388], [2781, 3540], [5512, 5514]]],
  blocks: [
    [[664, 700], [766, 862], [976, 1091], [1142, 1213], [1311, 1406], [1505, 1522], [1576, 1657], [1700, 1750], [1952, 2012], [2173, 2213], [2560, 2627], [3402, 3421], [3513, 3524], [3764, 3816], [3895, 3998], [4036, 4093], [4143, 4161], [4246, 4332], [4407, 4492], [4542, 4693], [4850, 4939], [5024, 5086], [5319, 5395]],
    [[682, 770], [822, 985], [1042, 1157], [1224, 1313], [1398, 1432], [1646, 1772], [2000, 2177], [2199, 2566], [2612, 2781], [3541, 3783], [3795, 3936], [3976, 4052], [4183, 4291], [4306, 4420], [4462, 4641], [4682, 4863], [4915, 5038], [5067, 5343], [5369, 5512]],
  ],
  green: [[[1310, 1406]], [[1224, 1313], [2000, 2177], [2199, 2336], [2612, 2781], [3795, 3936], [4306, 4420], [5067, 5190], [5369, 5512]]],
  yellow: [[[663, 671], [1356, 1360], [2593, 2598], [3787, 3796], [4299, 4305], [5349, 5360]], []],
  // the new asphalt is dark. all the other ground beside the road has faded to a pale grey.
  dark: [[[400, 640], [955, 1010], [1253, 1273], [5313, 5393]], [[598, 676], [1730, 1780], [2015, 2068], [2567, 2618], [5069, 5098], [5345, 5450]]],
};

const ALONG = 0.25,
  ASIDE = 0.2,
  WIDTH = 2136,
  GAP = 8;
const channel = { blue: 1, red: 2, green: 3 };

// the distance to the edge of a star with five tips, positive inside.
function starry(dx, dz, r, turn) {
  const fifth = Math.PI / 5;
  let a = (Math.atan2(dz, dx) - turn + fifth) % (2 * fifth);
  a = Math.abs((a < 0 ? a + 2 * fifth : a) - fifth);
  const q = Math.hypot(dx, dz),
    x = 0.382 * r * Math.cos(fifth) - r,
    y = 0.382 * r * Math.sin(fifth);
  return (q * Math.sin(a) * x - (q * Math.cos(a) - r) * y) / Math.hypot(x, y);
}

// the distances to the edge of a field with straight sides, for a row of places that starts at x, z and goes along rx, rz.
// they are positive inside, and one is as far as anybody asks. so a side only matters where the row comes near it, and
// between two sides the whole row is inside or outside.
function fenced(points, x, z, rx, rz, near, deep) {
  deep.fill(1);
  const crossed = [];
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const ax = points[j][0] - x,
      az = points[j][1] - z,
      ux = points[i][0] - points[j][0],
      uz = points[i][1] - points[j][1];
    // both ends of the side: how far to the left of the row, and how far along it.
    const from = ax * rz - az * rx,
      over = ux * rz - uz * rx,
      along = ax * rx + az * rz,
      ahead = ux * rx + uz * rz;
    if (Math.min(from, from + over) > 1 || Math.max(from, from + over) < -1) continue;
    if (from > 0 !== from + over > 0) crossed.push(along - (ahead * from) / over);
    const ends = [0, 1].map((end) => Math.min(1, Math.max(0, over ? ((end ? 1 : -1) * Math.sign(over) - from) / over : end)) * ahead + along);
    const first = Math.max(0, Math.ceil((Math.min(...ends) - 1 - near) / ASIDE - 0.5)),
      last = Math.min(deep.length - 1, Math.floor((Math.max(...ends) + 1 - near) / ASIDE - 0.5));
    for (let k = first; k <= last; k++) {
      const d = near + (k + 0.5) * ASIDE,
        px = rx * d - ax,
        pz = rz * d - az,
        t = Math.min(1, Math.max(0, (px * ux + pz * uz) / (ux * ux + uz * uz)));
      deep[k] = Math.min(deep[k], Math.hypot(px - ux * t, pz - uz * t));
    }
  }
  crossed.sort((a, b) => a - b);
  let n = 0;
  for (let k = 0; k < deep.length; k++) {
    while (n < crossed.length && crossed[n] < near + (k + 0.5) * ASIDE) n++;
    if (n % 2 === 0) deep[k] = -deep[k];
  }
}

// each texel holds how far the edge of each colour is, from one metre outside to one metre inside. so an edge
// stays sharp close to the eye, although a texel covers 25 by 20 cm.
async function draw(track, page, data, left, top, cols, rows, turn) {
  const values = new Float32Array(cols * rows * 4).fill(-1),
    deep = new Float64Array(rows);
  const put = (at, d, own) => {
    if (d <= -1) return;
    for (let c = 1; c < 4; c++) values[at + c] = c === own ? Math.max(values[at + c], d) : Math.min(values[at + c], -d);
    values[at] = own < 0 ? Math.min(values[at], -d) : Math.max(values[at], d);
  };
  for (let i = 0; i < cols; i++) {
    if (i % 100 === 0) await turn();
    const s = page.from + (i + 0.5) * ALONG,
      p = track.at(s),
      rx = Math.cos(p.h) * page.side,
      rz = Math.sin(p.h) * page.side;
    for (const [colour, ...rows_] of page.bands) {
      const k = rows_.findIndex((r) => r[0] > s);
      const a = rows_[Math.max(0, k < 0 ? rows_.length - 1 : k - 1)],
        b = rows_[k < 0 ? rows_.length - 1 : k];
      const t = b === a ? 0 : (s - a[0]) / (b[0] - a[0]),
        inner = a[1] + (b[1] - a[1]) * t,
        outer = a[2] + (b[2] - a[2]) * t;
      const end = Math.min(s - rows_[0][0], rows_.at(-1)[0] - s);
      for (let j = Math.max(0, Math.floor((inner - 1 - page.near) / ASIDE)); j < rows; j++) {
        const d = page.near + (j + 0.5) * ASIDE;
        if (d > outer + 1) break;
        put((j * cols + i) * 4, Math.min(d - inner, outer - d, end), channel[colour] ?? 0);
      }
    }
    for (const [points, own] of [[page.field?.slice(1), channel[page.field?.[0]]], [page.bare, -1]]) {
      if (!points) continue;
      fenced(points, p.x, p.z, rx, rz, page.near, deep);
      for (let j = 0; j < rows; j++) put((j * cols + i) * 4, deep[j], own);
    }
    for (const [colour, x, z, r, turn] of page.stars ?? []) {
      // a white edge of 45 cm surrounds each star, and its tips reach out farther.
      const dx = x - p.x,
        dz = z - p.z,
        reach = r + 3,
        away = Math.abs(dx * rz - dz * rx);
      if (away > reach) continue;
      const middle = dx * rx + dz * rz,
        half = Math.sqrt(reach * reach - away * away);
      const first = Math.max(0, Math.floor((middle - half - page.near) / ASIDE)),
        last = Math.min(rows, Math.ceil((middle + half - page.near) / ASIDE));
      for (let j = first; j < last; j++) {
        const d = page.near + (j + 0.5) * ASIDE;
        const deep = starry(p.x + rx * d - x, p.z + rz * d - z, r, (turn * Math.PI) / 180);
        if (colour !== "white") put((j * cols + i) * 4, deep + 0.45, 0);
        put((j * cols + i) * 4, deep, channel[colour] ?? 0);
      }
    }
  }
  for (let j = 0; j < rows; j++) {
    if (j % 40 === 0) await turn();
    const from = 4 * j * cols,
      to = 4 * ((top + j) * WIDTH + left);
    for (let k = 0; k < 4 * cols; k++) data[to + k] = 255 * (0.5 + 0.5 * Math.max(-1, Math.min(1, values[from + k])));
  }
}

export async function painting(track, turn) {
  // the pages lie in rows below each other, and the first two rows of texels hold the kerbs.
  let x = 0,
    y = GAP,
    tall = 0;
  const places = pages.map((page) => {
    const cols = Math.round((page.to - page.from) / ALONG),
      rows = Math.round((page.far - page.near) / ASIDE);
    if (x + cols > WIDTH) {
      x = 0;
      y += tall + GAP;
      tall = 0;
    }
    const place = { page, left: x, top: y, cols, rows };
    x += cols + GAP;
    tall = Math.max(tall, rows);
    return place;
  });
  const height = y + tall + GAP,
    data = new Uint8Array(WIDTH * height * 4);
  for (let i = 0; i < WIDTH; i++) {
    const s = ((i + 0.5) / WIDTH) * track.length;
    for (const side of [0, 1]) {
      const within = (name) => kerbs[name][side].some(([a, b]) => s > a && s < b);
      const range = kerbs.blocks[side].find(([a, b]) => s > a && s < b);
      data.set(
        [
          range ? 10 * Math.min(25, 1 + Math.min(s - range[0], range[1] - s)) : 0,
          within("yellow") ? 255 : within("green") ? 128 : 0,
          within("gaps") ? 0 : 255,
          within("dark") ? 0 : 255,
        ],
        (side * WIDTH + i) * 4,
      );
    }
  }
  for (const { page, left, top, cols, rows } of places) await draw(track, page, data, left, top, cols, rows, turn);
  const atlas = once(new T.DataTexture(data, WIDTH, height));
  atlas.magFilter = T.LinearFilter;
  atlas.minFilter = T.LinearMipmapLinearFilter;
  atlas.generateMipmaps = true;
  atlas.anisotropy = 8;
  atlas.needsUpdate = true;

  const f = (v) => v.toFixed(4);
  const find = places
    .map(({ page: { from, to, side, near, far }, left, top }) => {
      return `if(s>${f(from)}&&s<${f(to)}&&d*${f(side)}>${f(near)}&&d*${f(side)}<${f(far)})
          return vec3(vec2(s-${f(from)},d*${f(side)}-${f(near)})*perMetre+vec2(${(left / WIDTH).toFixed(7)},${(top / height).toFixed(7)}),1.);`;
    })
    .join("\n        ");
  return {
    uniforms: { atlas: { value: atlas } },
    head: `
      uniform sampler2D atlas;
      const vec2 perMetre=vec2(${(1 / ALONG / WIDTH).toFixed(9)},${(1 / ASIDE / height).toFixed(9)});
      const vec3 flagBlue=vec3(.03,.085,.29),flagRed=vec3(.56,.035,.03),exitGreen=vec3(.025,.33,.17);
      vec3 pageOf(float s,float d) {
        ${find}
        return vec3(0.);
      }
      vec4 kerbAt(float s,float d) { return texelFetch(atlas,ivec2(int(fract(s/lap)*${WIDTH}.),d<0.?0:1),0); }`,
    // a raised kerb of white and red blocks, and a flat strip of paint outside it.
    kerb: `
            {
              vec4 kind=kerbAt(s,d);
              float inner=clamp((.4-u)*kerb/wide+.5,0.,1.);
              vec3 coat=mix(flagRed,exitGreen,step(.4,kind.g));
              coat=mix(coat,vec3(.62,.36,.02),step(.9,kind.g));
              // both ends of a kerb are white, and between them 2.7 metres of white follow 2.25 of red.
              float chalk=clamp((1.35-abs(mod(s,4.95)-2.475))/far+.5,0.,1.);
              chalk=max(chalk,step(kind.r*25.5,6.5))*step(.01,kind.r);
              coat=mix(coat,mix(flagRed,white,chalk),inner*step(.01,kind.r));
              slab=mix(vec3(.2,.192,.172)*rock.z,coat,kind.b);
              slab*=1.-.3*across((u-.4)*kerb,.014)*kind.b;
            }`,
    ground: `
            {
              vec4 kind=kerbAt(s,d);
              runoff=mix(vec3(.075,.077,.08),vec3(.40,.385,.34),kind.a)*rock.z*(.7+.3*used.b);
              vec3 at=pageOf(s,d);
              if(at.z>0.) {
                vec4 edges=textureGrad(atlas,at.xy,px*perMetre,py*perMetre);
                // how fast the distance changes along the road and across it, and so how much of a pixel is painted.
                vec2 ex=vec2(dFdx(s),dFdx(d)),ey=vec2(dFdy(s),dFdy(d));
                vec4 vx=dFdx(edges),vy=dFdy(edges);
                float area=ex.x*ey.y-ey.x*ex.y;
                area=abs(area)<1e-9?1e-9:area;
                vec4 soft=abs(vx*ey.y-vy*ex.y)/abs(area)*far+abs(vy*ex.x-vx*ey.x)/abs(area)*wide;
                vec4 cover=clamp((edges-.5)/clamp(soft,.004,1.)+.5,0.,1.);
                float worn=.88+.12*rock.z;
                runoff=mix(runoff,white*worn,cover.r);
                runoff=mix(runoff,flagBlue*worn,cover.g);
                runoff=mix(runoff,flagRed*worn,cover.b);
                runoff=mix(runoff,exitGreen*worn,cover.a);
              }
            }`,
  };
}
