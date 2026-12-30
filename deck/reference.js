import { readFrame } from "./chassis.js";
import { estimatedGhost, ghostFrames, playback, recorder } from "./recording.js";
import { vehicleId } from "./models.js";
import { fetchRoad } from "./roads.js";
import { physics } from "./session.js";
import { soloGame } from "./solo.js";
import { circuit, surveyed } from "./track.js";

const cache = new Map();
// wait for the next picture, so long work never holds one back. a hidden tab
// draws nothing and continues with a timer.
export const nextFrame = () =>
  new Promise((resolve) => (document.hidden ? setTimeout(resolve) : requestAnimationFrame(() => resolve())));

// the reference driver runs alone for telemetry, or from the saved grid for a ghost.
export function drive(module, road, key, model, event) {
  const track = circuit(key);
  const game = soloGame(module, { aids: "standard", rivals: event?.rivals });
  const capture = recorder();
  const cars = event?.drivers ?? 4;
  const grid = { cars, place: event?.start ?? cars };
  game.launch(road, { model, trial: event?.trial ?? true, laps: event?.laps, grid }, true);
  let state;
  return {
    // returns the finished recording, or nothing while there is more to run.
    run(milliseconds) {
      const until = performance.now() + milliseconds;
      do {
        // three ticks at a time matches the 20 hz of a recorded race.
        game.advance(3 / 60 + 1e-9, [0, 0]);
        state = { ...readFrame(game.frame), auto: false, assisted: false };
        if ((state.phase === "grid" && state.time) || state.time > 600 * state.laps) throw Error("Reference unavailable");
        // only the driver's line is needed, even when there are other cars on the grid.
        state.cars.length = 1;
        state.trial = true;
        capture.sample(state);
        if (state.phase === "finished") {
          const { run, frames } = capture.finish(state, track);
          return playback({ ...run, reference: true }, frames);
        }
      } while (performance.now() < until);
    },
  };
}

// use the reference driver's braking and acceleration between known crossings.
// the oldest saves have just one anchor after the lights, at the finish.
export function fitGhost(run, track, source) {
  const samples = [];
  let from = 0, elapsed = 0;
  const times = run.sectors ?? [run.time];
  for (const [i, sector] of times.entries()) {
    const finish = i === times.length - 1;
    const distance = finish ? (run.laps ?? 2) * track.length
      : Math.floor(i / 3) * track.length + (track.sectors[i % 3] ?? track.length);
    const to = finish ? source.run.time : source.timeAt(distance);
    const end = finish ? run.time : elapsed + sector;
    if (!(to > from && end > elapsed)) throw Error("Invalid sector timing");
    const rate = (to - from) / (end - elapsed);
    const count = Math.ceil((to - from) * 20);
    for (let j = i ? 1 : 0; j <= count; j++) {
      const time = elapsed + (end - elapsed) * j / count;
      const car = source.at(from + (to - from) * j / count, true).cars[0];
      if (j === count) car.s = distance;
      car.speed *= rate;
      car.lateral *= rate;
      car.yaw *= rate;
      samples.push({ time, car });
    }
    from = to;
    elapsed = end;
  }
  return ghostFrames(samples);
}

export async function estimate(run, book, active = () => true) {
  const saved = await book.readGhost(run);
  if (saved) return estimatedGhost(run, saved);
  const track = await surveyed(run.circuit);
  const lap = drive(await physics(), await fetchRoad(track.key), track.key, vehicleId(run), run);
  while (active()) {
    const source = lap.run(10);
    if (source) return estimatedGhost(run, fitGhost(run, track, source));
    await nextFrame();
  }
  return null;
}

export function reference(key, model) {
  const id = key + ":" + model;
  if (!cache.has(id)) {
    const result = (async () => {
      const lap = drive(await physics(), await fetchRoad(key), key, model);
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
