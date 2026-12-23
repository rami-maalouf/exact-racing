import { readFrame } from "./chassis.js";
import { playback, recorder } from "./recording.js";
import { physics } from "./session.js";
import { soloGame } from "./solo.js";
import { circuit } from "./track.js";

const cache = new Map();
// wait for the next picture, so long work never holds one back. a hidden tab
// draws nothing and continues with a timer.
export const nextFrame = () =>
  new Promise((resolve) => (document.hidden ? setTimeout(resolve) : requestAnimationFrame(() => resolve())));

// the same rust drivers that race against the player, alone on a clear track.
// their lap carries every channel, so nothing in a comparison is ever empty.
export function drive(module, key, model) {
  const track = circuit(key);
  const game = soloGame(module);
  const capture = recorder();
  game.launch(key, { model, trial: true }, true);
  let state;
  return {
    // returns the finished recording, or nothing while there is more to run.
    run(milliseconds) {
      const until = performance.now() + milliseconds;
      do {
        // three ticks at a time matches the 20 hz of a recorded race.
        game.advance(3 / 60 + 1e-9, [0, 0]);
        state = { ...readFrame(game.frame), auto: false, assisted: false };
        if (state.phase === "grid" && state.time) throw Error("Reference unavailable");
        capture.sample(state);
        if (state.phase === "finished") {
          const { run, frames } = capture.finish(state, track);
          return playback({ ...run, reference: true }, frames);
        }
      } while (performance.now() < until);
    },
  };
}

export function reference(key, model) {
  const id = key + ":" + model;
  if (!cache.has(id)) {
    const result = (async () => {
      const lap = drive(await physics(), key, model);
      for (;;) {
        await nextFrame();
        const done = lap.run(8);
        if (done) return done;
      }
    })();
    result.catch(() => cache.delete(id));
    cache.set(id, result);
  }
  return cache.get(id);
}
