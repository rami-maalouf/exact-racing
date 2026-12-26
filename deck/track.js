import { cards } from "./cards.js";
import { lap } from "./lap.js";
import { fetchRoad, stations } from "./roads.js";

export { position } from "./lap.js";

// the page knows every circuit by a card: its name, its length and its outline, for the menu, the history and the records. the
// road is a file, and it arrives when somebody chooses the circuit.
export const circuits = cards.map((card) => lap({ ...card }));
export const circuit = (key) => circuits.find((t) => t.key === key) ?? circuits[0];
export async function surveyed(key) {
  const track = circuit(key),
    file = await fetchRoad(track.key);
  if (!track.points) Object.assign(track, stations(file));
  return track;
}

// the shorter way along the lap from one point to another. a car that is lapped is near, whatever its distance says.
export const gap = (track, from, to) => ((to - from + 1.5 * track.length) % track.length) - 0.5 * track.length;
