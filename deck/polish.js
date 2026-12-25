// a mirrored line runs straight over the panels of a real car. the corners of our panels lean some degrees to all sides,
// so the line trembles. here each corner takes the mean lean of the surface within some centimetres around it. what looks
// another way, as the far side of an edge or the inside of a panel, does not count, so an edge stays sharp.
export async function polish({ attributes: { position, normal }, index }, turn, reach = 0.03) {
  const at = position.array, lean = normal.array, corners = index.array, count = position.count;
  // a corner speaks for a third of each of its triangles.
  const area = new Float32Array(count);
  for (let t = 0; t < corners.length; t += 3) {
    const a = 3 * corners[t], b = 3 * corners[t + 1], c = 3 * corners[t + 2];
    const ux = at[b] - at[a], uy = at[b + 1] - at[a + 1], uz = at[b + 2] - at[a + 2];
    const vx = at[c] - at[a], vy = at[c + 1] - at[a + 1], vz = at[c + 2] - at[a + 2];
    const size = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    for (let k = t; k < t + 3; k++) area[corners[k]] += size;
  }
  await turn();
  const cell = (v) => Math.floor(v / reach) + 512, cells = new Map();
  for (let i = 0; i < count; i++) {
    const key = (cell(at[3 * i]) * 1024 + cell(at[3 * i + 1])) * 1024 + cell(at[3 * i + 2]);
    if (cells.has(key)) cells.get(key).push(3 * i);
    else cells.set(key, [3 * i]);
  }
  const result = new Float32Array(lean.length);
  let done = 0;
  for (const [key, here] of cells) {
    if (done++ % 64 === 0) await turn();
    const around = [];
    for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) around.push(...(cells.get(key + (x * 1024 + y) * 1024 + z) ?? []));
    for (const i of here) {
      let sx = 0, sy = 0, sz = 0;
      for (const o of around) {
        const x = at[o] - at[i], y = at[o + 1] - at[i + 1], z = at[o + 2] - at[i + 2], near = 1 - (x * x + y * y + z * z) / (reach * reach);
        if (near <= 0) continue;
        // all of it up to four degrees apart, and nothing from twelve degrees on.
        const same = (lean[i] * lean[o] + lean[i + 1] * lean[o + 1] + lean[i + 2] * lean[o + 2] - 0.978) / 0.0196;
        if (same <= 0) continue;
        const share = area[o / 3] * near * near * Math.min(1, same);
        sx += share * lean[o];
        sy += share * lean[o + 1];
        sz += share * lean[o + 2];
      }
      const size = Math.hypot(sx, sy, sz) || 1;
      result[i] = sx / size;
      result[i + 1] = sy / size;
      result[i + 2] = sz / size;
    }
  }
  lean.set(result);
  normal.needsUpdate = true;
}
