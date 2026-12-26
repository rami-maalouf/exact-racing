import { expect, test } from "bun:test";
import { neighbours, order } from "../deck/near.js";

const race = (time, ...places) => ({ time, cars: places.map((s) => ({ s, finish: 0 })) });

test("the gap is the time since the other car was at the same place", () => {
  const near = neighbours();
  // the driver goes 50 m/s from the start, a car 100 m ahead goes as fast, and one 40 m behind goes 40 m/s.
  let now;
  for (let i = 0; i <= 600; i++) {
    const t = i / 60;
    near.sample((now = race(t, 50 * t, 100 + 50 * t, 40 * t - 40)));
  }
  expect(near.to(now, 1).seconds).toBeCloseTo(-2, 2);
  // at 10 s it is at 360 m, where the driver was at 7.2 s.
  expect(near.to(now, 2).seconds).toBeCloseTo(2.8, 2);
});

test("two cars side by side have a time between them too", () => {
  const near = neighbours();
  let now;
  for (let i = 0; i <= 300; i++) near.sample((now = race(i / 60, (50 * i) / 60, 3 + (50 * i) / 60)));
  expect(near.to(now, 1).seconds).toBeCloseTo(-0.06, 2);
});

test("before anybody has a time at that place there are only metres", () => {
  const near = neighbours(),
    now = race(0, 0, 16);
  near.sample(now);
  expect(near.to(now, 1)).toEqual({ seconds: undefined, metres: -16 });
});

test("a car that changes its place on the grid has not driven past anything", () => {
  const near = neighbours();
  near.sample(race(0, 0, 16));
  const now = race(0, 80, 160);
  near.sample(now);
  expect(near.to(now, 1).seconds).toBeUndefined();
});

test("a race that goes back forgets the later times", () => {
  const near = neighbours();
  for (let t = 0; t <= 5; t += 0.05) near.sample(race(t, 50 * t, 100 + 50 * t));
  const back = race(1, 50, 150);
  near.sample(back);
  expect(near.to(back, 1).seconds).toBeUndefined();
  let now;
  for (let t = 1.05; t <= 6; t += 0.05) near.sample((now = race(t, 50 * t, 100 + 50 * t)));
  expect(near.to(now, 1).seconds).toBeCloseTo(-2, 2);
});

test("cars at the finish stand in the order of their times", () => {
  const cars = [
    { s: 900, finish: 61 },
    { s: 900, finish: 60 },
    { s: 700, finish: 0 },
    { s: 800, finish: 0 },
  ];
  expect(order(cars)).toEqual([1, 0, 3, 2]);
  const near = neighbours(),
    now = { time: 61, cars };
  near.sample(now);
  expect(near.to(now, 1).seconds).toBe(-1);
});
