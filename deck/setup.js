import { aids, aidIndex } from "./chassis.js";
import { levels, usualLevel } from "./levels.js";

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
    rivals: usualLevel,
    aids: "standard",
    manual: false,
    live: false,
    blur: calm() ? "off" : "low",
    // gear changes since the page opened, up minus down. the simulation acts
    // on the difference, so a dropped frame can never lose a shift.
    lever: 0,
    // a paired phone has no shift buttons, so its gearbox stays automatic.
    remote: false,
    get gears() {
      return setup.manual && !setup.remote;
    },
    against(rivals) {
      setup.rivals = rivals;
      save();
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
    cycleBlur() {
      const names = Object.keys(exposures);
      setup.blur = names[(names.indexOf(setup.blur) + 1) % names.length];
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
    const { rivals, aids, manual, live, blur } = setup;
    try {
      storage.setItem(store, JSON.stringify({ rivals, aids, manual, live, blur }));
    } catch {}
  }
  try {
    const saved = JSON.parse(storage.getItem(store));
    if (levels.some(({ id }) => id === saved?.rivals)) setup.rivals = saved.rivals;
    if (aids.some(({ id }) => id === saved?.aids)) setup.aids = saved.aids;
    setup.manual = saved?.manual === true;
    setup.live = saved?.live === true;
    if (saved?.blur in exposures) setup.blur = saved.blur;
  } catch {}
  return setup;
}
