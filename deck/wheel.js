import * as T from "./three.js";
import { fittings, black, charcoal, steel, ivory } from "./cockpit-kit.js";

const red = 0xf22f0b;
const aluminium = 0x434b57;
const thread = 0xa3230f;

// grip, thumb, knuckle shells and a reinforced cuff. the wrist moves
// with the wheel while the end of the sleeve stays near the elbow.
function glove({ box, tube }, s, x) {
  box([x, 0, 20], [60, 80, 44], 0x23262c, 20, [0, s * 0.11, s * 0.1]);
  box([x + s * 4, -8, 32], [52, 70, 29], 0xa2130d, 14, [0, s * 0.12, s * 0.16]);
  for (let i = 0; i < 4; i++) {
    const y = 30 - i * 18;
    const t = 1 - Math.abs(1.4 - i) * 0.12;
    box([x + s * (18 + t * 7), y, 0], [21, 17, 55 * t], black, 8, [0, -s * 0.14, 0]);
    box([x + s * 21, y, 19], [26, 17, 24], red, 8, [0, -s * 0.38, s * 0.075]);
    box([x + s * 16, y, 31], [17, 15, 9], 0x661411, 4, [0, s * 0.3, 0]);
  }
  tube(
    [
      [x + s * 6, -39, 27],
      [x - s * 22, -23, 29],
      [x - s * 32, 5, 24],
      [x - s * 39, 19, 10],
    ],
    13,
    0x1d1e24,
  );
  box([x - s * 39, 19, 13], [23, 24, 25], 0x2b2d33, 10, [0, 0, -s * 0.22]);
  tube(
    [
      [x - s * 15, -38, 41],
      [x - s * 15, -17, 45],
      [x - s * 22, 7, 37],
      [x - s * 27, 17, 28],
    ],
    2.2,
    ivory,
  );
  box([x, -43, 39], [69, 35, 47], black, 12, [0, 0, s * 0.15]);
  box([x, -38, 51], [69, 8, 24], ivory, 4, [0, 0, s * 0.15]);
  box([x, 19, 44], [32, 5, 5], red, 1, [0, s * 0.12, s * 0.16]);
  for (let i = -1; i <= 1; i++) box([x - 4 + 7 * i, -2, 47], [4.5, 17, 2], ivory, 0, [0, 0, -0.33]);
}

// a tapered racing suit with a ribbed cuff, elbow folds and piping.
function suit(arm, finishes) {
  const s = fittings(arm, finishes);
  const section = [
    [31, -5],
    [35, 2],
    [35, 14],
    [36, 17],
    [35, 24],
    [36, 29],
    [36, 59],
    [39, 65],
    [41, 71],
    [38, 75],
    [39, 82],
    [43, 89],
    [44, 94],
    [42, 97],
    [44, 111],
    [47, 119],
    [46, 126],
    [42, 129],
    [45, 135],
    [48, 144],
    [49, 159],
    [46, 163],
    [46, 169],
    [50, 178],
    [52, 185],
    [51, 193],
    [54, 220],
  ];
  const fabric = new T.LatheGeometry(
    section.map((p) => new T.Vector2(...p)),
    20,
  );
  const vertex = fabric.attributes.position;
  for (let i = 0; i < vertex.count; i++) {
    const u = vertex.getX(i),
      h = vertex.getY(i),
      v = vertex.getZ(i);
    const crease = T.MathUtils.smoothstep(h, 55, 120);
    vertex.setXYZ(
      i,
      u * (1 + crease * 0.038 * Math.sin(h * 0.06)) + 3.6 * crease * Math.cos(h * 0.043),
      h + v * 0.25 * crease * Math.sin(h * 0.028),
      v * (0.98 + crease * 0.036 * Math.cos(h * 0.12)),
    );
  }
  fabric.computeVertexNormals();
  s.part(fabric, [0, 0, 0], 0x282c37, [Math.PI / 2, 0, 0]);
  s.knob([0, 0, 29], 36.9, 5, red, "matte");
  s.knob([0, 0, 40], 37, 2.8, ivory, "matte");
  s.knob([0, 0, 54], 36.9, 1.5, 0x4c5560, "matte");
  // the piping follows each fold on the top of the sleeve.
  const seam = [];
  for (let i = 10 * section.length + 7; i < 11 * section.length; i++) {
    seam.push([vertex.getX(i), -vertex.getZ(i), vertex.getY(i)]);
  }
  s.tube(seam, 1.67, 0x9a2117, "matte", 32);
  s.build();
}

function formulaWheel(p) {
  const { box, knob, tube } = p;
  box([0, -1, 0], [231, 147, 32], 0x373b42, 14, undefined, "carbon");
  box([0, 11, 13], [161, 87, 16], black, 7);
  for (const side of [-1, 1]) {
    const x = side * 134;
    for (const sector of [-1, 1]) {
      const y = sector * 57;
      box([side * 111, y, 0], [59, 32, 26], charcoal, 8, [0, 0, side * sector * -0.2], "carbon");
    }
    tube(
      [
        [x - side * 17, -56, 0],
        [x, -47, 0],
        [x + side * 4, 0, 0],
        [x, 46, 0],
        [x - side * 18, 56, 0],
      ],
      16,
      black,
    );
    for (let j = 0; j < 4; j++) {
      const y = 52 - j * 29;
      const offset = side * (j === 0 || j === 3 ? 92 : 96);
      knob([offset, y, 17], 11.4, 6, aluminium);
      knob(
        [offset, y, 22],
        8,
        7,
        (side === 1 ? [0xff340f, 0xffd515, 0x51f7ad, ivory] : [0x2abbff, ivory, 0xff340f, 0xffd515])[j],
        "matte",
      );
    }
    for (const y of [-62, 61]) knob([side * 76, y, 16], 3.1, 3, steel, "satin", 6);
    glove(p, side, side * 139);
  }
  for (const i of [-1, 0, 1]) {
    const x = 46 * i,
      y = -48;
    const colour = [0x119ace, 0xff4018, 0xffbc15][i + 1];
    knob([x, y, 17], 17, 4, colour, "matte");
    knob([x, y, 21], 13.5, 10, 0x232329);
    knob([x, y, 26], 10.5, 3, charcoal, "matte", 10);
    for (let j = -4; j <= 4; j++) {
      const a = 0.61 * j;
      box([x + 19 * Math.sin(a), y + 19 * Math.cos(a), 17], [1.8, 3, 1.6], ivory, 0, [0, 0, -a]);
    }
    box([x, y, 28], [5, 19, 5], ivory, 1, [0, 0, i * 1.12]);
  }
}

const buttons = {
  "-1": [0x2a7ddf, 0x1c9c52, 0xe8b21c, 0xd9d8d3, 0x7b45c9, charcoal],
  1: [red, 0xe87318, 0x17b3b8, 0xd9d8d3, 0xd64a8f, charcoal],
};

function gtWheel(p) {
  const { box, knob, tube, part } = p;
  const hoop = [];
  for (let j = 0; j < 44; j++) {
    const angle = (2 * Math.PI * j) / 44;
    hoop.push([166 * Math.cos(angle), Math.max(-120, 147 * Math.sin(angle)), 0]);
  }
  // hands have polished the suede where they hold it and where they turn it.
  const fresh = new T.Color(0x1c1d20), worn = new T.Color(0x45423d), suede = new T.Color();
  tube(hoop, 18, (x, y) => {
    const place = Math.abs(Math.atan2(y, Math.abs(x)) - 0.62);
    return suede.lerpColors(fresh, worn, Math.max(0, 1 - place / 0.34) * (0.55 + 0.45 * Math.sin(x * 0.31 + y * 0.17)));
  }, "matte", 132, true);
  // the thread that closes the suede crosses over on the inside of the rim.
  const ring = new T.CatmullRomCurve3(hoop.map((at) => new T.Vector3(...at)), true);
  for (let i = 0; i < 150; i++) {
    const { x, y } = ring.getPointAt(i / 150), along = ring.getTangentAt(i / 150);
    const r = Math.hypot(x, y), angle = Math.atan2(along.y, along.x) + (i % 2 ? 0.62 : -0.62);
    part(new T.BoxGeometry(7.4, 1.5, 1.5), [x - (11.8 * x) / r, y - (11.8 * y) / r, 14], thread, [0, 0, angle]);
  }
  for (const i of [-1, 1]) {
    tube(
      [
        [i * 143, -61, 0],
        [i * 158, -21, 0],
        [i * 157, 28, 0],
        [i * 141, 61, 0],
      ],
      21,
      black,
    );
    box([i * 92, 5, 0], [135, 52, 18], aluminium, 8, [0, 0, i * 0.04], "satin");
    box([i * 95, 2, 8], [104, 84, 16], 0x4a4f57, 10, [0, 0, i * 0.04], "carbon");
    // six buttons for each thumb. every one has its own colour, so that a driver finds it at speed.
    for (let j = 0; j < 6; j++) {
      const x = i * (69 + 31 * (j % 2)), y = 28 - 25 * (j >> 1);
      knob([x, y, 17], 10.5, 4, 0x2b2e33, "matte");
      knob([x, y, 20], 8.2, 7, buttons[i][j], "matte");
      box([x, y - 12.6, 16.5], [11, 1.8, 1], ivory, 0);
    }
    box([i * 29, -74, -3], [23, 88, 21], 0x363a41, 4, [0, 0, -i * 0.31], "carbon");
    glove(p, i, i * 161);
  }
  // two dials for the brakes and the traction, with their marks around them.
  box([0, -74, 6], [118, 44, 14], 0x4a4f57, 9, undefined, "carbon");
  for (const x of [-33, 33]) {
    knob([x, -74, 17], 14, 11, charcoal, "matte", 18);
    box([x, -67, 23], [2.6, 12, 2], ivory, 0);
    for (let j = -3; j <= 3; j++) {
      const a = 0.62 * j;
      box([x + 18.5 * Math.sin(a), -74 + 18.5 * Math.cos(a), 13.5], [1.6, 3.4, 1], j === 3 ? red : ivory, 0, [0, 0, -a]);
    }
  }
  knob([0, 0, 0], 56, 31, charcoal);
  knob([0, 0, 16], 49, 8, aluminium);
  knob([0, 0, 20], 33, 10, black, "matte");
  for (let i = -1; i <= 1; i++) box([10 * i, 0, 26], [6, 25, 2], ivory, 0, [0, 0, -0.31]);
  for (let j = 0; j < 6; j++) {
    const a = (j * Math.PI) / 3;
    knob([40 * Math.cos(a), 40 * Math.sin(a), 20], 3, 2, steel, "satin", 6);
  }
  tube(
    [
      [-7, 146.8, 0],
      [0, 147, 0],
      [7, 146.8, 0],
    ],
    19,
    red,
    "matte",
    4,
  );
}

export function steering(root, finishes, formula) {
  const column = new T.Group(),
    wheel = new T.Group();
  column.position.set(formula ? 0 : -350, formula ? 703 : 725, formula ? -330 : -359);
  column.rotation.x = formula ? -0.256 : -0.21;
  column.add(wheel);
  root.add(column);
  wheel.name = "Steering";
  const rim = fittings(wheel, finishes);
  if (formula) formulaWheel(rim);
  else gtWheel(rim);
  rim.build();
  const sleeves = [];
  const fixed = fittings(column, finishes);
  fixed.knob([0, 0, -175], 41, 287, charcoal, "matte");
  for (const side of [-1, 1]) {
    fixed.box(
      [side * (formula ? 109 : 117), 4, -48],
      [38, 130, 7],
      aluminium,
      3,
      [0, -side * 0.22, 0],
      "satin",
    );
    const arm = new T.Group();
    arm.name = side < 0 ? "Left sleeve" : "Right sleeve";
    suit(arm, finishes);
    column.add(arm);
    sleeves.push({
      arm,
      hand: new T.Vector3(side * (formula ? 139 : 161), -37, 42),
      elbow: new T.Vector3(side * (formula ? 202 : 229), -142, 268),
    });
  }
  const direction = new T.Vector3();
  const forward = new T.Vector3(0, 0, 1);
  return {
    wheel,
    turn(rack) {
      // show the physical front-wheel angle, including opposite lock.
      wheel.rotation.z = -rack * (formula ? 7.2 : 9.5);
      for (const { arm, hand, elbow } of sleeves) {
        arm.position.copy(hand).applyQuaternion(wheel.quaternion);
        direction.subVectors(elbow, arm.position);
        arm.scale.z = direction.length() / 200;
        arm.quaternion.setFromUnitVectors(forward, direction.normalize());
      }
    },
  };
}
