import { aidIndex } from "./chassis.js";
import { levelIndex } from "./levels.js";
import { vehicleId, vehicle } from "./models.js";
import { hz } from "./grid.js";
import { most } from "./lineup.js";
import { lay } from "./roads.js";
import { driverInput } from "./session.js";

// webgl draws the track on every browser. if the host cannot launch its
// webgpu world, drive that same rust game directly at its fixed tick rate.
export function soloGame(module, setup = { aids: "standard", gears: false, lever: 0 }) {
  const sim = new WebAssembly.Instance(module).exports;
  const decode = new TextDecoder();
  const input = driverInput();
  let grid = { cars: most, place: most };
  let venue, modelIndex, laps, trial, playing, automatic;
  let paused, reverse, recovery, rewind, elapsed, frame;

  function publish(ticks = 0, steer = 0, pedal = 0) {
    const size = sim.solo_step(ticks, steer, pedal, reverse, automatic, paused, recovery, rewind,
      aidIndex(setup.aids), setup.gears, setup.lever);
    frame = decode.decode(new Uint8Array(sim.memory.buffer, sim.solo_frame(), size));
  }

  function reset(active) {
    input.release();
    elapsed = 0;
    paused = reverse = recovery = rewind = false;
    playing = active;
    sim.solo_grid(venue, modelIndex, grid.cars, grid.place, levelIndex(setup.rivals), trial, playing, laps);
    publish();
  }

  function launch(road, options, demo = false) {
    venue = lay(sim, road);
    modelIndex = vehicle(vehicleId(options)).index;
    trial = options.trial;
    laps = options.laps ?? 2;
    grid = options.grid ?? grid;
    automatic = demo;
    reset(true);
  }

  function action(id) {
    if (id === "menu") {
      automatic = false;
      trial = false;
      return reset(false);
    }
    if (id === "restart") return reset(true);
    if (id === "pause") paused = !paused;
    if (id === "reverse") reverse = !reverse;
    if (id === "recover") {
      recovery = !recovery;
      reverse = false;
    }
    if (id === "rewind") {
      rewind = !rewind;
      reverse = false;
    }
    if (id === "auto") automatic = false;
    publish();
  }

  function advance(dt, held) {
    if (!playing || paused) return;
    elapsed += dt * hz;
    const ticks = Math.floor(elapsed);
    if (!ticks) return;
    elapsed -= ticks;
    publish(ticks, ...input.read(held));
  }

  // the coast is always in the module, as number 0.
  venue = 0;
  modelIndex = 0;
  action("menu");
  return { launch, action, advance, input, get frame() { return frame; } };
}
