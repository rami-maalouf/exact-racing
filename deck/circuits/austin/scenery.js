import * as T from "../../three.js";

// the ground follows the nearest roads, until the survey of the land takes its place.
export const load = async () => {};

export async function build(ctx) {
  const { track, turn } = ctx,
    step = 12,
    room = 900;
  const xs = track.points.map((p) => p.x),
    zs = track.points.map((p) => p.z);
  const x0 = Math.min(...xs) - room,
    z0 = Math.min(...zs) - room;
  const wide = Math.ceil((Math.max(...xs) + room - x0) / step),
    deep = Math.ceil((Math.max(...zs) + room - z0) / step);
  const near = track.points.filter((_, i) => i % 6 === 0);
  const pos = [],
    idx = [];
  for (let j = 0; j <= deep; j++) {
    if (j % 8 === 0) await turn();
    for (let i = 0; i <= wide; i++) {
      const x = x0 + i * step,
        z = z0 + j * step;
      let sum = 0,
        all = 0,
        close = Infinity;
      for (const p of near) {
        const r2 = (p.x - x) ** 2 + (p.z - z) ** 2,
          w = 1 / (r2 * r2 + 1);
        sum += w * p.y;
        all += w;
        close = Math.min(close, r2);
      }
      pos.push(x, sum / all - (close < 45 ** 2 ? 1.6 : 0.4), z);
      if (i && j) {
        const k = j * (wide + 1) + i;
        idx.push(k - wide - 2, k - 1, k, k - wide - 2, k, k - wide - 1);
      }
    }
  }
  const land = new T.BufferGeometry();
  land.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  land.setIndex(idx);
  land.computeVertexNormals();
  ctx.mesh(land, ctx.paint(0x8f8a55));
  // the verge beside the road takes its tone from a picture of the land: here one tone of dry grass.
  const tone = new T.DataTexture(new Uint8Array([150, 143, 92, 255]), 1, 1);
  tone.colorSpace = T.SRGBColorSpace;
  tone.wrapS = tone.wrapT = T.RepeatWrapping;
  tone.needsUpdate = true;
  ctx.land = { near: [0, 0, 1000], pictures: { near: tone } };
  ctx.signs = {
    text: "AUSTIN",
    start: 297,
    palette: (label) => [
      label("AUSTIN", "#1b2534", "#f9f8f6", 10),
      label("EXACT  RACING", "#ab1b21", "#fffaf3", 9),
      label("T   E   X   A   S", "#12305c", "#fefffa", 9),
      label("V   E   L   A     SPORT", "#f5f4e1", "#192030", 9),
      label("H I L L   C O U N T R Y", "#7a3b16", "#faf6df", 9),
    ],
    bridges: [],
    approaches: [
      [640, 1, 150],
      [2570, 1, 150],
      [3770, 1, 200],
      [4280, 1, 100],
      [5030, 1, 100],
      [5330, 1, 100],
    ],
    panels: [],
  };
  return () => {};
}
