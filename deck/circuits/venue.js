import { kit } from "./kit.js";
import { daylight } from "../coast.js";
import { landscape } from "./landscape.js";
import { asphalt, barriers } from "./road.js";
import { grandstands } from "./grandstands.js";
import { paddock } from "./paddock.js";
import { signals } from "./signals.js";
import { landmarks } from "./landmarks.js";
import { support } from "./support.js";
import { banks } from "./banks.js";

export function buildGrandPrix(scene, track, texture) {
  const ctx = kit(scene, track, texture);
  scene.userData.projection = { shade: ctx.shade, atlas: ctx.atlas };
  let screens, flags;
  daylight(scene, ctx.texture, ctx.spa ? 0.00104 : 0.00094);
  landscape(ctx, (ground, trees) => {
    const crowd = grandstands(ctx);
    paddock(ctx);
    landmarks(ctx, ground);
    screens = support(ctx, ground);
    flags = banks(ctx, crowd, ground, trees);
  });
  asphalt(ctx);
  barriers(ctx);
  const update = signals(ctx);
  ctx.finish();
  return (time, camera, state) => {
    ctx.cull(camera);
    update(state);
    screens(state);
    flags(time);
  };
}
