// the stands of interlagos. the pictures of 2020 give their places, and the laser survey of 2017 the height of each row
// and roof over the middle of the road beside it (up). each one is a short straight piece, because the road bends.
const rows = (from, to, step, site) =>
  Array.from({ length: Math.round((to - from) / step) }, (_, i) => ({ ...site, s: from + (i + 0.5) * step, length: step - 0.6 }));

export const stands = [
  // the long climb: open rows on the bank, in blue and white, then the high steps of the last straight.
  ...rows(3736, 4111, 41.7, { side: 17.2, up: 0.6, first: 1.2, rows: 11, rise: 0.33, seats: "blue" }),
  ...rows(4113, 4262, 49.7, { side: 14.6, up: 0.4, first: 1.2, rows: 17, seats: "steel" }),
  // this one stands on the bank below the pit entry and looks away from it, down to laranjinha.
  { x: 22.8, z: -54.1, y: 769.9, turn: 345, first: 0.6, rows: 15, rise: 0.37, length: 29.8, seats: "steel" },
  // the long stand beside the back straight has 29,000 seats since 2025, in two tiers on the bank. a photograph of that
  // year shows its place and its form, so the numbers are estimates.
  ...rows(1072, 1392, 40, { side: 19, up: 2.2, first: 1.4, rows: 14, rise: 0.34, seats: "blue" }),
  ...rows(1072, 1392, 40, { side: 32.8, up: 4, first: 4.4, rows: 20, rise: 0.34, seats: "blue" }),
  // beside the grid: the rows below the storeys of tribune.js, then two stands with roofs of their own.
  { s: 11.5, side: 13, up: 0, first: 4.1, rows: 14, rise: 0.45, length: 100.4, seats: "blue" },
  ...rows(80, 142, 31, { side: 14, up: 0, first: 2.4, rows: 22, rise: 0.36, seats: "blue", roof: "silver", room: 3.9 }),
  ...rows(150, 310, 53.3, { side: 16.5, up: 0.2, first: 3.4, rows: 25, rise: 0.42, seats: "blue", roof: "silver", room: 4.2 }),
];
