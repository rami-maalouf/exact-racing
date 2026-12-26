// the flags of the marshals: who waves which one, and when.
import { expect, test } from "bun:test";
import { flags } from "../deck/circuits/flags.js";
import { advisories, panels } from "../deck/circuits/marshalling.js";
import { surveyed } from "../deck/track.js";
import { wind } from "../deck/wind.js";

const track = await surveyed("spielberg");
// the posts are not in the order of the lap, and the last one waves the winner home.
const posts = [900, 300, 600, 1200, undefined];
function stage() {
  const cloths = new Set();
  const crew = flags({ track, beam() {}, quad: (cloth) => cloths.add(cloth) });
  for (const s of posts) crew.hold({ x: 0, y: 0, z: 0, h: 0 }, 0, 0, 0, s);
  const [cloth] = cloths;
  expect(cloths.size).toBe(1);
  // two seconds of a race with these cars, then what each marshal does with the flag.
  return (cars, time = 40) => {
    for (let i = 0; i < 120; i++) {
      wind.flutter.value += 1 / 60;
      crew.update({ phase: "racing", time, cars: cars.map((car) => ({ h: track.at(car.s).h, speed: 60, impact: 0, finish: 0, ...car })) });
    }
    return posts.map((_, i) => {
      const { x: colour, y: raised } = cloth.uniforms.marshals.value[i];
      return raised > 0.95 ? ["", "green", "yellow", "winner"][colour] : raised < 0.05 ? "down" : "between";
    });
  };
}

test("the last post before a stopped car waves yellow, and the first one after it green", () => {
  const race = stage();
  expect(race([{ s: 100 }, { s: 200 }])).toEqual(["down", "down", "down", "down", "down"]);
  expect(race([{ s: 100 }, { s: 700, speed: 0 }])).toEqual(["green", "down", "yellow", "down", "down"]);
  // on the second lap the same place has the same posts.
  expect(race([{ s: 100 + track.length }, { s: 700 + track.length, speed: 0 }])).toEqual(["green", "down", "yellow", "down", "down"]);
  expect(race([{ s: 100 }, { s: 800 }])).toEqual(["down", "down", "down", "down", "down"]);
});

test("the grid may stand still before the start", () => {
  expect(stage()([{ s: 100, speed: 0 }], 2)).toEqual(["down", "down", "down", "down", "down"]);
});

test("the winner sees the chequered flag before the line, and it stays for the others", () => {
  const race = stage(), home = 2 * track.length;
  expect(race([{ s: home - 900 }]).at(-1)).toBe("down");
  expect(race([{ s: home - 300 }, { s: home - 800 }]).at(-1)).toBe("winner");
  expect(race([{ s: home + 40, finish: 200 }, { s: home - 500 }]).at(-1)).toBe("winner");
});

test("the panels before a blind place repeat its yellow", () => {
  // a car that stands just after a panel, on a road that only knows its length.
  const shown = (key, length, panel) => {
    const lamps = Array(panels[key].length).fill(0), s = Math.abs(panels[key][panel]) + 5;
    advisories({ key, length, at: () => ({ h: 0 }) }, { phase: "racing", time: 40, cars: [{ s, h: 0, speed: 0, impact: 0, finish: 0 }] }, lamps);
    return lamps.flatMap((lamp, i) => (lamp === 2 ? [i] : []));
  };
  expect([2, 3, 4, 5].map((i) => shown("spa", 7004, i))).toEqual([[2], [2, 3], [2, 3, 4], [5]]);
  expect([12, 13, 14, 15].map((i) => shown("interlagos", 4309, i))).toEqual([[12], [13], [13, 14], [13, 14, 15]]);
  expect([15, 16, 17, 18].map((i) => shown("austin", 5513, i))).toEqual([[15], [16], [16, 17], [18]]);
});
