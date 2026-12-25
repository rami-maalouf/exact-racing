// the stands of interlagos. the pictures of 2020 give their places, and the laser survey of 2017 the height of each row
// and roof over the middle of the road beside it (up). each one is a short straight piece, because the road bends.
const rows = (from, to, step, site) =>
  Array.from({ length: Math.round((to - from) / step) }, (_, i) => ({ ...site, s: from + (i + 0.5) * step, length: step - 0.6 }));

export const stands = [
  // the long climb: open rows on the bank, in blue and white, then the high steps of the last straight.
  ...rows(3736, 4111, 41.7, { side: 17.2, up: 0.6, first: 1.2, rows: 11, rise: 0.33, seats: "blue" }),
  ...rows(4113, 4262, 49.7, { side: 14.6, up: 0.4, first: 1.2, rows: 17, seats: "steel" }),
  // beside the grid, below high roofs.
  ...rows(-39, 62, 50.5, { side: 13, up: 0.2, first: 3.6, rows: 22, rise: 0.42, seats: "blue", roof: "silver", room: 5.8 }),
  ...rows(150, 310, 53.3, { side: 16.5, up: 0.2, first: 3.4, rows: 25, rise: 0.42, seats: "steel", roof: "silver", room: 4.2 }),
];
