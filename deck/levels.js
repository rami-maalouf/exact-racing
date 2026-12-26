// how well the rivals of a race drive. logic/src/level.rs says what each of them does, in the same order.
export const levels = [
  { id: "rookie", label: "Rookie", hint: "Careful, some mistakes" },
  { id: "club", label: "Club", hint: "Quicker, fewer mistakes" },
  { id: "pro", label: "Pro", hint: "Fast and clean" },
  { id: "elite", label: "Elite", hint: "On the limit" },
];
// who comes for the first time meets these.
export const usualLevel = "club";
export const levelIndex = (id) => {
  const i = levels.findIndex((level) => level.id === id);
  return i < 0 ? levelIndex(usualLevel) : i;
};
export const level = (id) => levels[levelIndex(id)];

// a win calls for better rivals, and a place in the last quarter for easier ones. everybody else has found the right ones.
export function nextLevel({ place, rivals, cars }) {
  const step = place === 1 ? 1 : place > 0.75 * cars.length ? -1 : 0;
  return step ? levels[levelIndex(rivals) + step] : undefined;
}
