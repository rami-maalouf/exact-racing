import { kit } from "./kit.js";
import { asphalt, barriers } from "./road.js";
import { signals } from "./signals.js";
import { flags } from "./flags.js";

// what stands around the road. a circuit that is not here lies in the countryside, like spa and the ring.
// load() asks for its files, and build() puts them up and returns what each frame needs.
const places = {
  vegas: () => import("./vegas/scenery.js"),
  monaco: () => import("./monaco/scenery.js"),
  silverstone: () => import("./silverstone/scenery.js"),
  suzuka: () => import("./suzuka/scenery.js"),
  interlagos: () => import("./interlagos/scenery.js"),
  austin: () => import("./austin/scenery.js"),
  montreal: () => import("./montreal/scenery.js"),
  monza: () => import("./monza/scenery.js"),
  miami: () => import("./miami/scenery.js"),
};
const countryside = () => import("./countryside.js");

// a builder waits for its turn between two blocks, so that the page never stops.
export async function buildGrandPrix(scene, track, texture, turn = async () => {}) {
  const parts = Promise.all([
    import(`../survey/apex/${track.key}.js`),
    (places[track.key] ?? countryside)().then(async (place) => [place, await place.load(track, turn)]),
  ]);
  parts.catch(() => {});
  const ctx = { ...kit(scene, track, texture), turn };
  ctx.flags = flags(ctx);
  const [{ lines }, [place, files]] = await parts;
  scene.userData.projection = { shade: ctx.shade, atlas: ctx.atlas, tunnel: place.tunnel };
  Object.assign(ctx, { lines, street: place.street, tunnel: place.tunnel });
  await turn();
  const around = await place.build(ctx, files);
  await turn();
  const roll = asphalt(ctx);
  await turn();
  await barriers(ctx);
  await turn();
  const update = (place.signals ?? signals)(ctx);
  await turn();
  await ctx.finish(turn);
  return (time, camera, state) => {
    ctx.cull(camera);
    around(time, camera, state);
    roll(state);
    update(state);
    ctx.flags.update(state);
  };
}
