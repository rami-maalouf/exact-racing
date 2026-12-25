import * as T from "../../three.js";

// a bare bowl: the ground follows the nearest road, until the survey of the land takes its place.
export const load = async () => {};

export async function build(ctx) {
  const { track, turn } = ctx,
    step = 12,
    room = 700;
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
      pos.push(x, sum / all - (close < 60 ** 2 ? 3 : 0.4), z);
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
  ctx.mesh(land, ctx.paint(0x6c7a3e));
  // the verge beside the road takes its tone from a picture of the land: here one tone of grass.
  const tone = new T.DataTexture(new Uint8Array([112, 124, 66, 255]), 1, 1);
  tone.colorSpace = T.SRGBColorSpace;
  tone.wrapS = tone.wrapT = T.RepeatWrapping;
  tone.needsUpdate = true;
  ctx.land = { near: [0, 0, 1000], pictures: { near: tone } };
  ctx.signs = {
    text: "INTERLAGOS",
    start: 78,
    palette: (label) => [
      label("INTERLAGOS", "#1b2534", "#f9f8f6", 10),
      label("EXACT  RACING", "#ab1b21", "#fffaf3", 9),
      label("S   Ã   O     P   A   U   L   O", "#0d5a4a", "#fefffa", 9),
      label("V   E   L   A     SPORT", "#f5f4e1", "#192030", 9),
      label("BOA   VIAGEM", "#1c4a94", "#ffe45c", 9),
    ],
    bridges: [],
    approaches: [
      [345, 1, 100],
      [1440, 1, 150],
      [2030, -1, 100],
      [2480, 1, 50],
      [2760, -1, 100],
      [3250, 1, 100],
    ],
    walls: [
      [-300, 250, 1, 0],
      [700, 850, -1, 1],
      [1050, 1280, 1, 2],
      [1680, 1800, -1, 3],
      [3620, 3840, 1, 4],
      [3870, 3950, 1, 1],
    ],
  };
  return () => {};
}
