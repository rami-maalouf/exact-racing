// a world that has just started can miss a word, and nobody tells the page. so the grid is compared with what the driver
// asked for, and the lights leave time to begin again with the right car, the right rivals and the right field.
const agrees = (s, { model, rivals, grid, laps }) =>
  s.model === model && s.laps === laps && s.rivals === rivals && (s.trial || !grid || s.cars.length + "," + s.place === grid);

// say gives a value to the simulation, and send presses one of its buttons. the check runs once for each picture.
export function gridCheck(say, send) {
  let wrong = 0,
    tries = 0,
    steps = [];
  return (s, asked) => {
    if (s.phase === "menu") {
      // the garage gives its values again by itself.
      wrong = tries = 0;
      steps = [];
      return;
    }
    // a new start would end the pause.
    if (s.paused) return;
    if (steps.length) return steps.shift()();
    if (s.phase !== "grid" || agrees(s, asked)) {
      wrong = tries = 0;
      return;
    }
    // the first pictures can still show the race before. two tries are enough: a car that the world does not know must not
    // hold up the race.
    if (tries === 2 || ++wrong < 20) return;
    wrong = -40;
    tries++;
    const words = [["selected-car", asked.model], ["selected-rivals", asked.rivals]];
    if (asked.laps) words.push(["selected-laps", String(asked.laps)]);
    if (asked.grid) words.push(["selected-grid", asked.grid]);
    // only a word that differs from the last one arrives, so each of them is empty for a moment.
    steps = [
      ...words.map(([name]) => () => say(name, "")),
      ...Array.from({ length: 6 }, () => () => {}),
      ...words.map(([name, value]) => () => say(name, value)),
      () => send("restart"),
    ];
  };
}
