import { readFrame } from "./chassis.js";
import { playback, recorder } from "./recording.js";
import { fetchRoad } from "./roads.js";
import { physics } from "./session.js";
import { soloGame } from "./solo.js";
import { circuit } from "./track.js";

const cache = new Map();
const pause = () => new Promise((resolve) => setTimeout(resolve));

// the same rust drivers that race against the player, alone on a clear track.
// their lap carries every channel, so nothing in a comparison is ever empty.
export function drive(module, road, key, model) {
  const track = circuit(key);
  const game = soloGame(module);
  const capture = recorder();
  game.launch(road, { model, trial: true }, true);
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
      const lap = drive(await physics(), await fetchRoad(key), key, model);
      for (;;) {
        const done = lap.run(10);
        if (done) return done;
        await pause();
      }
    })();
    result.catch(() => cache.delete(id));
    cache.set(id, result);
  }
  return cache.get(id);
}
