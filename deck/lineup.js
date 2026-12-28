// a solo race and a private room use the same size grid.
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
  // in multiplayer each driver gets their own livery.
  { paint: 0x0ba89e, mark: "#57e4db" },
  { paint: 0xe7eaef, mark: "#e7eaef" },
  { paint: 0x93ba1f, mark: "#c8ee68" },
  { paint: 0xb942c8, mark: "#ed8dff" },
  { paint: 0x7c91a7, mark: "#bacbde" },
  { paint: 0xec343d, mark: "#ff757a" },
  { paint: 0x395aa1, mark: "#92bbff" },
  { paint: 0x21b678, mark: "#8dffca" },
  { paint: 0xc9582a, mark: "#ff9470" },
  { paint: 0x604ab5, mark: "#a798ff" },
];
const own = "#ff542a";
export const colors = [own, ...teams.map(team => team.mark)];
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

// opening-round pairs. the first ten constructors fill the twenty-car grid.
export const constructors = [
  ["Ferrari", "HP", "Shell", "#df1025", "#fffafa", "#14151b", 16, 44, "#ff4545", "#fbef19"],
  ["McLaren", "Mastercard", "Google", "#ff7800", "#17191b", "#ffac21", 1, 81, "#dbff00", "#ff502a"],
  ["Mercedes", "PETRONAS", "INEOS", "#a2afb4", "#0a1016", "#00e1c4", 63, 12, "#319aff", "#42fcba"],
  ["Red Bull", "ORACLE", "Mobil 1", "#12278a", "#e61935", "#ffcc09", 3, 6, "#fff4db", "#397fff"],
  ["Williams", "Atlassian", "Barclays", "#123bb3", "#091635", "#46cbff", 23, 55, "#ff7284", "#ffbb18"],
  ["Aston Martin", "aramco", "Honda", "#006457", "#092825", "#cbfa18", 14, 18, "#47adff", "#c5ff39"],
  ["Alpine", "BWT", "MSC", "#1154d1", "#ff91cf", "#f6f7ff", 10, 43, "#fc71ae", "#7bdeff"],
  ["Audi", "Revolut", "bp", "#b6babe", "#15151a", "#ff3016", 27, 5, "#ebff21", "#1de272"],
  ["Haas", "TOYOTA", "GR", "#fafafa", "#262731", "#ef1632", 31, 87, "#fb3137", "#fff33a"],
  ["Racing Bulls", "VISA", "Cash App", "#f7faff", "#2440bd", "#ffcb15", 30, 41, "#ff5997", "#58e6ff"],
  ["Cadillac", "TWG", "Telcel", "#eeeeec", "#151518", "#999a9c", 11, 77, "#ffdc27", "#45beff"],
].map(([name, partner, nose, base, panel, stripe, a, b, first, second], row) =>
  ({ name, row, partner, nose, base, panel, stripe, numbers: [a, b], helmets: [first, second] }));

let selected = constructors.find(c => c.name === new URLSearchParams(globalThis.location?.search).get("team")) ?? constructors[0];
export function selectTeam(team) {
  selected = team;
}
export function constructorAt(index, online = false) {
  // room slots are shared across clients, local garage choices are not.
  if (online) return constructors[index];
  if (!index) return selected;
  return constructors[index] === selected ? constructors[0] : constructors[index];
}
