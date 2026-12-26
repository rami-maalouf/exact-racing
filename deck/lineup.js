// who stands on the grid of a race against the simulation. a room of the multiplayer has a grid of its own.
export const fewest = 2;
export const most = 20;

// two cars of one team have one colour. the driver's own team keeps the colour of the chosen car, and these are the
// others: the paint of the cars, and a brighter tone that a small mark on a dark map can show.
export const teams = [
  { paint: 0x009cd2, mark: "#40d5fd" },
  { paint: 0xfac21e, mark: "#ffdc4a" },
  { paint: 0x7938ee, mark: "#bf8aff" },
  { paint: 0x12a150, mark: "#5fe08d" },
  { paint: 0xe85d9b, mark: "#ff94c6" },
  { paint: 0x1f3fae, mark: "#7f9dff" },
  { paint: 0xb98a4b, mark: "#e4b983" },
  { paint: 0x8c1f3a, mark: "#dd6484" },
  { paint: 0xf07a12, mark: "#ffa75c" },
];
const own = "#ff542a";
// the cars of a race stand in the order of their teams, and the driver comes first.
export const teamOf = (car) => car >> 1;
export const markOf = (car) => teams[teamOf(car) - 1]?.mark ?? own;

// the place where the driver starts. nothing stands for the last one, however many cars there are.
export const placeOn = (cars, start) => (start ? Math.min(start, cars) : cars);

// which car stands on each place of the grid, from the front. the other car of the driver's team shares their row, and
// behind an odd number of cars the last driver joins the one ahead. the simulation lines them up in the same way.
export function standing(cars, place) {
  const own = place - 1, mate = (own ^ 1) < cars ? own ^ 1 : own - 1;
  let next = 2;
  return Array.from({ length: cars }, (_, row) => (row === own ? 0 : row === mate ? 1 : next++));
}
