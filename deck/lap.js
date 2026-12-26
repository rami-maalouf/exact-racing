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

// finds the point of a line that lies nearest to a place, by its number. it asks for whole stretches first and looks only
// into those that can hold a nearer one.
export function nearest(points) {
  const stretches = [];
  for (let first = 0; first < points.length; first += 16) {
    const part = points.slice(first, first + 16),
      { x, z } = part[part.length >> 1];
    stretches.push({ first, end: first + part.length, x, z, reach: Math.max(...part.map((p) => Math.hypot(p.x - x, p.z - z))) });
  }
  let last = stretches[0];
  return (x, z) => {
    let best = 0,
      least = Infinity;
    const look = (stretch) => {
      for (let i = stretch.first; i < stretch.end; i++) {
        const away = (points[i].x - x) ** 2 + (points[i].z - z) ** 2;
        if (away < least) [best, least, last] = [i, away, stretch];
      }
    };
    // the next place is often close to the one before it.
    look(last);
    for (const stretch of stretches) {
      const gap = Math.sqrt((stretch.x - x) ** 2 + (stretch.z - z) ** 2) - stretch.reach;
      if (gap < 0 || gap * gap < least) look(stretch);
    }
    return best;
  };
}

export function position(track, s, offset = 0) {
  const p = track.at(s);
  p.x += Math.cos(p.h) * offset;
  p.z += Math.sin(p.h) * offset;
  p.y += p.bank * offset;
  return p;
}
