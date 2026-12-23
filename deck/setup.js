import { aids, aidIndex } from "./chassis.js";

const store = "exact-racing:setup";

// what a driver chooses once and keeps between visits. multiplayer ignores
// all of it, so every car on a shared grid behaves the same.
export function driverSetup(storage = globalThis.localStorage) {
  const setup = {
    aids: "standard",
    manual: false,
    live: false,
    // gear changes since the page opened, up minus down. the simulation acts
    // on the difference, so a dropped frame can never lose a shift.
    lever: 0,
    // a paired phone has no shift buttons, so its gearbox stays automatic.
    remote: false,
    get gears() {
      return setup.manual && !setup.remote;
    },
    cycleAids() {
      setup.aids = aids[(aidIndex(setup.aids) + 1) % aids.length].id;
      save();
    },
    toggleGears() {
      setup.manual = !setup.manual;
      save();
    },
    toggleLive() {
      setup.live = !setup.live;
      save();
    },
    shift(step) {
      if (setup.gears) setup.lever += step;
    },
    // the hidden field that carries analogue input into the simulation.
    packet([x, y]) {
      return ["web:" + x.toFixed(4), y.toFixed(4), aidIndex(setup.aids), +setup.gears, setup.lever].join(",");
    },
  };
  function save() {
    const { aids, manual, live } = setup;
    try {
      storage.setItem(store, JSON.stringify({ aids, manual, live }));
    } catch {}
  }
  try {
    const saved = JSON.parse(storage.getItem(store));
    if (aids.some(({ id }) => id === saved?.aids)) setup.aids = saved.aids;
    setup.manual = saved?.manual === true;
    setup.live = saved?.live === true;
  } catch {}
  return setup;
}
