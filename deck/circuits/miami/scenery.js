import * as T from "../../three.js";
import { crowd, loadCrowd } from "../../crowd.js";
import { audience } from "../people.js";

// a road round a stadium: flat land, walls on both sides and painted asphalt.
export const load = () => loadCrowd();

// the first ground: it follows the height of the nearest road.
function plain({ mesh, track }) {
  const ground = new T.PlaneGeometry(4800, 4800, 96, 96).rotateX(-Math.PI / 2).translate(track.at(0).x, 0, track.at(0).z);
  const { position } = ground.attributes, near = track.points.filter((_, i) => i % 8 === 0);
  for (let i = 0; i < position.count; i++) {
    let best = Infinity, y = 0;
    for (const p of near) {
      const far = Math.hypot(p.x - position.getX(i), p.z - position.getZ(i));
      if (far < best) [best, y] = [far, p.y];
    }
    position.setY(i, Math.min(y, 1.4) - 0.6);
  }
  ground.computeVertexNormals();
  mesh(ground, new T.MeshLambertMaterial({ color: 0x5d6b3c }));
}

export async function build(ctx, bodies) {
  const { scene, turn } = ctx;
  plain(ctx);
  await turn();
  ctx.signs = {
    text: "MIAMI",
    start: 148,
    palette: (label) => [
      label("MIAMI", "#0a8f96", "#fdfcf8", 10),
      label("EXACT  RACING", "#ab1b21", "#fffaf3", 9),
      label("F   L   O   R   I   D   A", "#e2571e", "#fffdf6", 9),
      label("V   E   L   A     SPORT", "#f5f4e1", "#192030", 9),
      label("G A R D E N S", "#1c3f94", "#fefffa", 9),
    ],
    bridges: [],
    approaches: [[405, -1, 150], [1590, 1, 150], [3147, 1, 150], [3472, 1, 100], [4918, 1, 200]],
    panels: [],
  };
  const people = audience(ctx, bodies);
  const watch = await crowd(scene, bodies, people.rows.splice(0), turn, people.tops);
  return (time, camera) => watch(time, camera.position);
}
