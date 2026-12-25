// two roads may cross when one of them runs on a bridge. a bridge that leaves less than these
// metres between the two roads has no room for a car and its own deck.
const HEADROOM = 4.5;

// test the actual outer boundaries. an otherwise valid normal offset can
// reach across a hairpin into a different stretch of road.
export function checkBarriers({ points, key }) {
  const segments = [];
  for (const side of [-1, 1]) {
    const edge = points.map((p) => {
      const d = side * (side < 0 ? p.left : p.right).wall;
      return { x: p.x + d * Math.cos(p.h), z: p.z + d * Math.sin(p.h), y: p.y + d * p.bank };
    });
    edge.forEach((a, i) => {
      const b = edge[(i + 1) % edge.length];
      segments.push({ a, b, lo: Math.min(a.x, b.x), hi: Math.max(a.x, b.x), i });
    });
  }
  const cross = (a, b, c) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
  segments.sort((a, b) => a.lo - b.lo);
  for (const [i, s] of segments.entries()) {
    for (let j = i + 1; j < segments.length && segments[j].lo < s.hi; j++) {
      const { a, b } = s,
        { a: c, b: d } = segments[j];
      if (
        cross(a, b, c) * cross(a, b, d) < 0 &&
        cross(c, d, a) * cross(c, d, b) < 0 &&
        Math.abs(a.y - c.y) < HEADROOM
      ) {
        throw Error(`${key} barriers cross at stations ${s.i} and ${segments[j].i}`);
      }
    }
  }
}
