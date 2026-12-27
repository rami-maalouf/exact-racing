import * as T from "./three.js";

// the rest of the assembly and its ghost use indexed geometry.
function bevel(w, h, d, radius) {
  const box = new T.RoundedBoxGeometry(w, h, d, 1, radius);
  return box.setIndex(Array.from({ length: box.attributes.position.count }, (_, i) => i));
}

const steel = 0x8596a6, chrome = 0xc5cfd8, rubber = 0x19212b, amber = 0xf7931d;

export function liftTrim(add) {
  const enamel = 0x136eb8;
  // the original tines end in two free-standing bars. tie the slides to
  // the axle carrier below the cab and fit the hydraulic rams behind them.
  add(bevel(0.536, 0.047, 0.065, 0.009), rubber, 0, 0.155, 0.354);
  for (const side of [-1, 1]) {
    const x = side * 0.211;
    add(bevel(0.082, 0.318, 0.057, 0.011), enamel, x, 0.316, 0.34);
    add(new T.CylinderGeometry(0.017, 0.017, 0.164, 12), steel, x, 0.249, 0.376);
    add(new T.CylinderGeometry(0.01, 0.01, 0.122, 12), chrome, x, 0.39, 0.376);
    for (const y of [0.193, 0.438]) {
      add(bevel(0.093, 0.036, 0.04, 0.006), rubber, x, y, 0.382);
      add(new T.CylinderGeometry(0.009, 0.009, 0.009, 12).rotateX(Math.PI / 2), chrome, x, y, 0.405);
    }
    add(bevel(0.053, 0.013, 0.31, 0.005), steel, side * 0.249, 0.206, 0.55);
    add(bevel(0.016, 0.021, 0.076, 0.008), chrome, side * 0.223, 0.485, -0.028);
    add(bevel(0.025, 0.027, 0.294, 0.009), rubber, side * 0.216, 0.121, -0.278);
  }
  // the rear pane leans with the existing tapered cab.
  add(bevel(0.364, 0.325, 0.028, 0.013).rotateX(0.135), rubber, 0, 0.786, -0.143);
  add(bevel(0.334, 0.296, 0.022, 0.01).rotateX(0.135), 0x304d63, 0, 0.786, -0.152);
  add(bevel(0.477, 0.052, 0.506, 0.022), 0x387cc6, 0, 1.017, 0.125);
  add(new T.CylinderGeometry(0.042, 0.047, 0.017, 20), rubber, 0, 1.049, -0.042);
  add(new T.CylinderGeometry(0.03, 0.036, 0.051, 20), amber, 0, 1.079, -0.042);
  add(bevel(0.444, 0.047, 0.058, 0.012), rubber, 0, 0.114, -0.689);
}

export function camperTrim(add) {
  // the cab sits just left of the centreline of the wider coach.
  const centre = -0.039;
  add(bevel(1.718, 0.17, 0.17, 0.047), chrome, centre, 0.71, 3.021);
  add(bevel(1.681, 0.062, 0.035, 0.013), rubber, centre, 0.705, 3.1);
  add(bevel(1.01, 0.275, 0.056, 0.025), chrome, centre, 1.273, 3.038);
  add(bevel(0.957, 0.235, 0.036, 0.015), rubber, centre, 1.273, 3.062);
  for (let i = -2; i <= 2; i++) {
    add(new T.BoxGeometry(0.931, 0.017, 0.023), steel, centre, 1.273 + i * 0.044, 3.086);
  }
  for (const side of [-1, 1]) {
    const lamp = centre + side * 0.636;
    add(bevel(0.261, 0.249, 0.07, 0.031), rubber, lamp, 1.273, 3.045);
    add(bevel(0.232, 0.22, 0.06, 0.027), chrome, lamp, 1.273, 3.061);
    add(bevel(0.197, 0.183, 0.05, 0.023), 0xcde0e7, lamp, 1.273, 3.08);
    add(bevel(0.19, 0.062, 0.056, 0.02), amber, lamp, 1.081, 3.049);
    add(bevel(0.046, 0.048, 0.18, 0.019), steel, centre + side * 0.817, 1.636, 0.874);
    const wall = side * 0.981;
    add(new T.BoxGeometry(0.028, 0.742, 0.031), rubber, wall, 2.327, -1.082);
    add(bevel(0.051, 0.05, 1.393, 0.017), steel, wall, 1.941, -1.215);
    add(bevel(0.062, 0.062, 1.28, 0.022), chrome, wall, 2.733, -1.115);
    add(bevel(0.061, 0.028, 1.198, 0.011), rubber, wall, 2.706, -1.115);
    add(bevel(0.069, 0.077, 0.159, 0.025), amber, wall, 1.15, -2.649);
    add(bevel(0.047, 0.086, 0.935, 0.02), rubber, centre + side * 0.812, 0.582, 1.004);
    add(new T.BoxGeometry(0.034, 0.575, 0.024), rubber, side * 0.451, 2.336, -3.054);
  }
  for (const x of [-0.811, -0.22, 0, 0.22, 0.811]) {
    add(bevel(0.122, 0.073, 0.074, 0.032), amber, x, 2.821, 2.424);
    add(bevel(0.117, 0.072, 0.061, 0.028), 0xb32e1e, x, 2.811, -3.049);
  }
}
