const turned = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const side = (a, b, t) => ({
  wall: a.wall + (b.wall - a.wall) * t,
  kerb: a.kerb + (b.kerb - a.kerb) * t,
  rise: a.rise + (b.rise - a.rise) * t,
  paved: a.paved + (b.paved - a.paved) * t,
  gravel: t < 0.5 ? a.gravel : b.gravel,
  strip: a.strip + (b.strip - a.strip) * t,
});

// adds the road at any distance to a circuit that has points: its middle, and the verges on both sides. everything is in metres,
// and side offsets count from the middle.
export function lap(track) {
  const { length, step } = track;
  track.at = (s) => {
    const { points } = track;
    if (!points) throw Error("The road is not here yet");
    const index = (((s % length) + length) % length) / step,
      i = Math.floor(index),
      t = index - i;
    const a = points[i % points.length],
      b = points[(i + 1) % points.length];
    return {
      x: a.x + (b.x - a.x) * t,
      z: a.z + (b.z - a.z) * t,
      y: a.y + (b.y - a.y) * t,
      h: a.h + turned(b.h - a.h) * t,
      bend: a.bend + (b.bend - a.bend) * t,
      half: a.half + (b.half - a.half) * t,
      grade: a.grade + (b.grade - a.grade) * t,
      bank: a.bank + (b.bank - a.bank) * t,
      sag: a.sag + (b.sag - a.sag) * t,
      left: side(a.left, b.left, t),
      right: side(a.right, b.right, t),
    };
  };
  return track;
}

export function position(track, s, offset = 0) {
  const p = track.at(s);
  p.x += Math.cos(p.h) * offset;
  p.z += Math.sin(p.h) * offset;
  p.y += p.bank * offset;
  return p;
}
