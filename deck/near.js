// the cars just ahead and just behind, and the time to each of them: the time that has gone by since the car ahead was
// where the driver is now, and since the driver was where the car behind is now.
const step = 8;

export function neighbours() {
  // for each car the time at which it passed every mark of the road, and where it was last seen.
  let passed = [],
    seen = [],
    now = -1;

  function sample({ time, cars }) {
    // a race that goes back forgets what has not happened yet. on the grid nothing has happened, and a car that moves to
    // another place there has not driven past anything.
    const fresh = !time || cars.length !== seen.length;
    if (fresh || time < now) {
      passed = cars.map((_, i) => (fresh ? [] : passed[i].map((t) => (t > time ? undefined : t))));
      seen = cars.map((car) => ({ s: car.s, time }));
    }
    now = time;
    cars.forEach(({ s }, i) => {
      const last = seen[i];
      for (let mark = Math.max(0, Math.floor(last.s / step) + 1); mark * step <= s; mark++) {
        const part = (mark * step - last.s) / (s - last.s);
        passed[i][mark] = last.time + part * (time - last.time);
      }
      seen[i] = { s, time };
    });
  }

  // when a car was at this place. nothing, if it began the race in front of it.
  function when(car, s) {
    const mark = Math.floor(s / step),
      from = passed[car]?.[mark];
    if (from === undefined) return;
    // a car that is very close has not reached the next mark yet, but it is somewhere on the way there.
    const next = passed[car][mark + 1];
    const [end, time] = next === undefined ? [seen[car].s, seen[car].time] : [(mark + 1) * step, next];
    const way = end - mark * step;
    return way > 0 ? from + (time - from) * Math.min(1, (s - mark * step) / way) : from;
  }

  // positive for a car behind and negative for a car ahead.
  function to(state, car) {
    const [own, other] = [state.cars[0], state.cars[car]];
    const metres = own.s - other.s;
    if (other.finish > 0 && own.finish > 0) return { seconds: other.finish - own.finish, metres };
    const at = metres < 0 ? when(car, own.s) : when(0, other.s);
    return { seconds: at === undefined ? undefined : Math.sign(metres) * (state.time - at), metres };
  }

  return { sample, to };
}

// the cars from the first to the last. those at the finish come first, in the order of their times.
export const order = (cars) =>
  cars
    .map((_, i) => i)
    .sort((a, b) => {
      const [x, y] = [cars[a], cars[b]];
      if (x.finish > 0 && y.finish > 0) return x.finish - y.finish;
      return (y.finish > 0) - (x.finish > 0) || y.s - x.s || a - b;
    });
