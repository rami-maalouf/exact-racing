import { onRoad } from "./kit.js";

// the places of a row between two points of the track, and how far from the eye they have plants.
const EACH = 4,
  REACH = 112;

// a number between nothing and one that belongs to a place.
function dice(n) {
  const v = Math.sin(n * 12.9898) * 43758.5453;
  return v - Math.floor(v);
}

// grass where no mower comes: at the foot of the barrier, and longer behind it. it stands only around the eye, so a
// lap has some hundred plants at a time and none to load. every lap finds the same ones.
export function tufts({ track, forest, land, built }) {
  const names = Object.keys(forest.kinds),
    [grass, straw, weeds] = ["grass", "straw", "weeds"].map((name) => names.indexOf(name) + 0.5),
    dry = track.key === "spa" ? 0.7 : 0.4;

  function sow(i) {
    const rows = [];
    for (let k = 0; k < EACH; k++) {
      const p = track.at((i + k / EACH) * track.step);
      for (const sign of [-1, 1]) {
        const edge = sign < 0 ? p.left : p.right,
          place = i * EACH + k,
          any = (n) => dice(place * 16 + sign * 5 + n);
        // the mowers leave more in one place than in the next, and some places are drier.
        const left = 0.55 + 0.45 * Math.sin(place * 0.047 + sign) * Math.sin(place * 0.013),
          ripe = dry * (0.55 + 0.45 * Math.sin(place * 0.031 + sign * 2) * Math.sin(place * 0.008 + 1));
        const add = (at, y, height, kind) =>
          rows.push([at.x, y, at.z, height, kind, any(5) < 0.5 ? -1 : 1, -0.01 - 8 * any(6)]);
        const lawn = edge.gravel < 0.5 && edge.wall - edge.paved > 0.8;
        if (lawn) {
          const foot = onRoad(p, sign * (edge.wall - 0.05 - 0.3 * any(0)));
          add(foot, foot.y - 0.02, 0.08 + 0.24 * left * any(1) ** 2, any(2) < ripe ? straw : grass);
        }
        if ((lawn || edge.gravel > 0.5) && any(3) < left) {
          const back = onRoad(p, sign * (edge.wall + 0.85 + 1.3 * any(0)));
          if (built(back.x, back.z)) continue;
          const kind = any(2) < ripe ? straw : any(4) < 0.15 ? weeds : grass;
          add(back, land.ground(back.x, back.z) - 0.03, 0.3 + 0.8 * left * any(1), kind);
        }
      }
    }
    return rows;
  }

  // the plants of each point of the track that is near enough.
  const sown = track.points.map(() => null);
  return {
    room: 4096,
    fill(eye, put) {
      let n = 0;
      for (const [i, { x, z }] of track.points.entries()) {
        if (Math.hypot(x - eye.x, z - eye.z) > REACH) sown[i] = null;
        else for (const row of (sown[i] ??= sow(i))) if (n < this.room) put(row, n++);
      }
      return n;
    },
  };
}
