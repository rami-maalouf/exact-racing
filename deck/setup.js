import { aids, aidIndex } from "./chassis.js";
import { fewest, most, placeOn } from "./lineup.js";
import { levels, usualLevel } from "./levels.js";

export const maxLaps = 10;
const store = "exact-racing:setup";
// how long the eye takes in light for one picture, in seconds. a film camera takes half of
// the time between two pictures.
export const exposures = { off: 0, low: 1 / 120, full: 1 / 50 };
// a small screen in the hand needs no blur, and who asks for less motion gets none.
const calm = () => !globalThis.matchMedia || matchMedia("(pointer: coarse), (prefers-reduced-motion: reduce)").matches;

// what a driver chooses once and keeps between visits. multiplayer ignores
// all of it, so every car on a shared grid behaves the same.
export function driverSetup(storage = globalThis.localStorage) {
  const setup = {
    // how many cars race, and the place where the driver starts. 0 stands for the last one.
    laps: 2,
    drivers: most,
    start: 0,
    rivals: usualLevel,
    aids: "standard",
    live: false,
    // after a crash the driver may take the race back, with a note and one key.
    rewind: true,
    blur: calm() ? "off" : "low",
    addLaps(step) {
      setup.laps = Math.max(1, Math.min(maxLaps, setup.laps + step));
      save();
    },
    addCars(step) {
      setup.drivers = Math.max(fewest, Math.min(most, setup.drivers + step));
      if (setup.start >= setup.drivers) setup.start = 0;
      save();
    },
    moveStart(step) {
      const place = Math.max(1, placeOn(setup.drivers, setup.start) + step);
      setup.start = place < setup.drivers ? place : 0;
      save();
    },
    against(rivals) {
      setup.rivals = rivals;
      save();
    },
    chooseAids(id) {
      setup.aids = id;
      save();
    },
    cycleAids() {
      setup.chooseAids(aids[(aidIndex(setup.aids) + 1) % aids.length].id);
    },
    toggleLive() {
      setup.live = !setup.live;
      save();
    },
    toggleRewind() {
      setup.rewind = !setup.rewind;
      save();
    },
    cycleBlur() {
      const names = Object.keys(exposures);
      setup.blur = names[(names.indexOf(setup.blur) + 1) % names.length];
      save();
    },
    // the hidden field that carries analogue input into the simulation.
    packet([x, y]) {
      return ["web:" + x.toFixed(4), y.toFixed(4), aidIndex(setup.aids)].join(",");
    },
  };
  function save() {
    const { laps, drivers, start, rivals, aids, live, rewind, blur } = setup;
    try {
      storage.setItem(store, JSON.stringify({ laps, drivers, start, rivals, aids, live, rewind, blur }));
    } catch {}
  }
  try {
    const saved = JSON.parse(storage.getItem(store));
    if (Number.isInteger(saved?.laps) && saved.laps >= 1 && saved.laps <= maxLaps) setup.laps = saved.laps;
    if (Number.isInteger(saved?.drivers) && saved.drivers >= fewest && saved.drivers <= most) setup.drivers = saved.drivers;
    if (Number.isInteger(saved?.start) && saved.start > 0 && saved.start < setup.drivers) setup.start = saved.start;
    if (levels.some(({ id }) => id === saved?.rivals)) setup.rivals = saved.rivals;
    if (aids.some(({ id }) => id === saved?.aids)) setup.aids = saved.aids;
    setup.live = saved?.live === true;
    setup.rewind = saved?.rewind !== false;
    if (saved?.blur in exposures) setup.blur = saved.blur;
  } catch {}
  return setup;
}
