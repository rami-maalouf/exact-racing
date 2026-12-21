// the finish-line surveys and the buildings use the same frame, in metres.
// each model is centred where the front of the upper tier meets the terrace.
export const sites = {
  spa: {
    name: "raidillon",
    x: 481.08,
    z: 213.68,
    y: 411,
    h: (164 * Math.PI) / 180,
    width: 31,
    length: 126,
    mid: 0,
    roof: 23,
  },
  spielberg: {
    name: "wing",
    x: -128.18,
    z: 54.8,
    y: 677.55,
    h: (-105 * Math.PI) / 180,
    width: 25,
    length: 418,
    mid: -41.8,
    roof: 16.3,
  },
};

// some ground samples predate excavation. lower the terrain only below
// the terraces, keeping the full rise behind the retaining wall at spa.
export function gradeStand(track, grid) {
  const site = sites[track.key];
  const { cols, rows, stride, h } = grid;
  const cs = Math.cos(site.h),
    sn = Math.sin(site.h);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const x = grid.x + stride * i - site.x,
        z = grid.z + stride * j - site.z;
      const along = sn * x - cs * z,
        side = cs * x + sn * z;
      if (Math.abs(along - site.mid) > site.length * 0.5 + stride * 0.68 || side > 6 || side < -site.width)
        continue;
      const clearance =
        track.key === "spa"
          ? Math.max(-2.3, Math.min(2.6, along * 0.104 + 2.87)) - 0.31 * side
          : 1.57 - 0.27 * side;
      const k = j * cols + i;
      h[k] = Math.min(h[k], site.y + clearance);
    }
}
