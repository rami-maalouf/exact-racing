import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { playCounter } from "../deck/activity.js";

beforeEach(() => {
  jest.useFakeTimers();
  globalThis.document = { hidden: false };
});
afterEach(() => {
  jest.useRealTimers();
  delete globalThis.document;
});

function drive(...states) {
  const sent = [],
    counter = playCounter((words) => sent.push(words));
  for (const [phase, more] of states) counter.follow({ phase, ...more }, more?.mode ?? "solo", "spa");
  return sent;
}

test("only the time on screen counts, in fixed steps up to an hour", () => {
  const sent = [],
    counter = playCounter((words) => sent.push(words));
  expect(counter.running).toBeFalse();
  counter.start();
  expect(counter.running).toBeTrue();
  expect(sent).toEqual(["0"]);
  jest.advanceTimersByTime(59_000);
  expect(sent).toEqual(["0"]);
  jest.advanceTimersByTime(1000);
  expect(sent).toEqual(["0", "1"]);
  document.hidden = true;
  jest.advanceTimersByTime(3600_000);
  expect(sent).toEqual(["0", "1"]);
  document.hidden = false;
  jest.advanceTimersByTime(60_000);
  expect(sent).toEqual(["0", "1", "2"]);
  jest.advanceTimersByTime(5 * 3600_000);
  expect(sent).toEqual(["0", "1", "2", "5", "10", "20", "30", "60"]);
});

test("a race counts at the green light and once at its end", () => {
  const states = [["menu"], ["grid"], ["grid"], ["racing"], ["racing", { paused: true }], ["racing"], ["finished"], ["finished"]];
  expect(drive(...states)).toEqual(["first solo spa", "start solo spa", "finish solo spa"]);
  expect(drive(...states, ["grid"], ["racing"], ["finished", { retired: true }])).toEqual([
    "first solo spa", "start solo spa", "finish solo spa", "start solo spa", "retire solo spa",
  ]);
});

test("a new start is a restart, and a race that somebody leaves has no end", () => {
  expect(drive(["grid"], ["racing"], ["grid"], ["racing"], ["menu"], ["grid"], ["menu"])).toEqual([
    "first solo spa", "start solo spa", "restart solo spa", "start solo spa",
  ]);
});

test("a rewind continues the same race, also when it goes back to the grid", () => {
  const back = { rewinding: true };
  expect(drive(["grid"], ["racing"], ["racing", back], ["racing"], ["finished"])).toEqual([
    "first solo spa", "start solo spa", "finish solo spa",
  ]);
  expect(drive(["grid"], ["racing"], ["racing", back], ["grid", back], ["grid"], ["racing"], ["grid"])).toEqual([
    "first solo spa", "start solo spa", "restart solo spa",
  ]);
});

test("a demonstration is nobody's race until somebody takes the wheel", () => {
  const auto = { auto: true };
  expect(drive(["grid", auto], ["racing", auto], ["finished", auto])).toEqual([]);
  expect(drive(["grid", auto], ["racing", auto], ["racing"], ["finished"])).toEqual([
    "first solo spa", "start solo spa", "finish solo spa",
  ]);
});

test("the first race of a visit counts once, whatever kind the next one is", () => {
  expect(drive(["racing", { mode: "trial" }], ["menu"], ["racing", { mode: "public" }])).toEqual([
    "first trial spa", "start trial spa", "start public spa",
  ]);
});
