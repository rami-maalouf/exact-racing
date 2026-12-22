import { aidIndex } from "./chassis.js";
import { vehicleId, vehicle } from "./models.js";
import { courses, hz } from "./grid.js";
import { driverInput } from "./session.js";

// webgl draws the track on every browser. if the host cannot launch its
// webgpu world, drive that same rust game directly at its fixed tick rate.
export function soloGame(module) {
  const sim = new WebAssembly.Instance(module).exports;
  const decode = new TextDecoder();
  const input = driverInput();
  let venue, modelIndex, trial, playing, automatic;
  let paused, reverse, recovery, elapsed, frame;
  const setup = { aids: "standard", manual: false, lever: 0 };

  function publish(ticks = 0, steer = 0, pedal = 0) {
    const size = sim.solo_step(ticks, steer, pedal, reverse, automatic, paused, recovery,
      aidIndex(setup.aids), setup.manual, setup.lever);
    frame = decode.decode(new Uint8Array(sim.memory.buffer, sim.solo_frame(), size));
  }

  function reset(active) {
    input.release();
    elapsed = 0;
    paused = reverse = recovery = false;
    playing = active;
    sim.solo_grid(venue, modelIndex, trial, playing);
    publish();
  }

  function launch(circuit, options, demo = false) {
    venue = courses.indexOf(circuit);
    if (venue < 0) throw Error("Unknown circuit");
    modelIndex = vehicle(vehicleId(options)).index;
    trial = options.trial;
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

  venue = 0;
  modelIndex = 0;
  action("menu");
  return { launch, action, advance, input, setup, get frame() { return frame; } };
}
