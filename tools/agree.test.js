import { expect, test } from "bun:test";
import { gridCheck } from "../deck/agree.js";

const asked = { model: "formula", rivals: "elite", laps: 3, grid: "5,3" };

// a small world: it takes each word except the ones that it knows nothing about, and begins again at a restart.
function world(first, known = () => true) {
  const values = {},
    s = { phase: "grid", paused: false, trial: false, laps: 3, model: "formula", rivals: "elite", cars: Array(5).fill(0), place: 3, ...first };
  const log = [];
  const say = (name, value) => {
    log.push(name + "=" + value);
    values[name] = value;
  };
  const send = (id) => {
    log.push(id);
    s.paused = false;
    if (known(values["selected-car"])) s.model = values["selected-car"];
    s.laps = Number(values["selected-laps"]);
    s.rivals = values["selected-rivals"];
    const [cars, place] = values["selected-grid"].split(",").map(Number);
    Object.assign(s, { cars: Array(cars).fill(0), place });
  };
  const check = gridCheck(say, send);
  return { s, log, run: (frames, want = asked) => { for (let i = 0; i < frames; i++) check(s, want); } };
}
const restarts = ({ log }) => log.filter((word) => word === "restart").length;

test("a grid that is right stays as it is", () => {
  const w = world();
  w.run(300);
  expect(w.log).toEqual([]);
});

for (const [name, first] of Object.entries({
  distance: { laps: 2, trial: true },
  car: { model: "gt3" },
  rivals: { rivals: "pro" },
  field: { cars: Array(20).fill(0), place: 20 },
  place: { place: 5 },
}))
  test("a race with the wrong " + name + " begins again once with the right one", () => {
    const w = world(first);
    w.run(300);
    expect(restarts(w)).toBe(1);
    expect([w.s.model, w.s.rivals, w.s.cars.length, w.s.place]).toEqual(["formula", "elite", 5, 3]);
  });

test("a time trial has one car, whatever the grid says", () => {
  const w = world({ trial: true, cars: [0], place: 1 });
  w.run(300);
  expect(w.log).toEqual([]);
});

test("a car that the world does not know begins again twice, and then the race goes on", () => {
  const w = world({ model: "gt3" }, () => false);
  w.run(1000);
  expect(restarts(w)).toBe(2);
});

test("a pause in the middle of it stays a pause, and it goes on afterwards", () => {
  const w = world({ model: "gt3" });
  w.run(25);
  expect(w.log.length).toBeGreaterThan(0);
  w.s.paused = true;
  const before = w.log.length;
  w.run(100);
  expect([w.s.paused, w.log.length]).toEqual([true, before]);
  w.s.paused = false;
  w.run(40);
  expect([w.s.model, restarts(w)]).toEqual(["formula", 1]);
});

test("the way back to the garage ends it", () => {
  const w = world({ model: "gt3" });
  w.run(25);
  w.s.phase = "menu";
  w.run(1);
  Object.assign(w.s, { phase: "grid", model: "touring" });
  const before = w.log.length;
  w.run(100, { ...asked, model: "touring" });
  expect(w.log.length).toBe(before);
});
