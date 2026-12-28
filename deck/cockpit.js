import { vehicle, vehicleId } from "./models.js";
import * as T from "./three.js";
import { fittings, finishes, lamp, black, charcoal, steel, ivory } from "./cockpit-kit.js";
import { light } from "./light.js";
import { cabinLight } from "./cabin-light.js";
import { steering } from "./wheel.js";
import { rearView, glass } from "./mirrors.js";
import { instruments } from "./instruments.js";
import { depthFor } from "./picture.js";

const clamp = T.MathUtils.clamp;

function tub(root, { box, tube }) {
  // the driver's eyes can see around the centre support at distance.
  const screen = new T.Mesh(
    new T.CylinderGeometry(19, 21, 264, 12),
    new T.MeshBasicMaterial({
      color: 0x11151f,
      transparent: true,
      opacity: 0.21,
      depthWrite: false,
    }),
  );
  screen.rotation.x = 0.39;
  screen.position.set(0, 797, -499);
  root.add(screen);
  box([0, 388, -314], [557, 164, 638], 0x17191e, 41, undefined, "carbon");
  box([0, 573, -575], [488, 214, 156], 0x242832, 41, undefined, "carbon");
  box([0, 612, -501], [499, 107, 116], charcoal, 24);
  for (const i of [-1, 1]) {
    box([i * 267, 484, -197], [94, 311, 654], charcoal, 32);
    tube(
      [
        [i * 95, 438, 49],
        [i * 108, 486, -183],
        [i * 99, 532, -310],
        [i * 84, 521, -476],
      ],
      82,
      0x222531,
    );
    tube(
      [
        [i * 79, 522, 7],
        [i * 84, 560, -163],
        [i * 83, 610, -315],
        [i * 84, 599, -441],
      ],
      8,
      0xa12c13,
    );
    tube(
      [
        [i * 243, 654, 1],
        [i * 256, 657, -245],
        [i * 232, 689, -446],
        [i * 191, 679, -574],
      ],
      43,
      0x1b1e27,
    );
    tube(
      [
        [i * 211, 684, 1],
        [i * 221, 688, -245],
        [i * 200, 711, -452],
        [i * 184, 702, -576],
      ],
      9,
      0x333a40,
      "carbon",
    );
    box([i * 179, 649, -510], [69, 64, 157], 0x302e33, 14, undefined, "carbon");
  }
}

const thread = 0xa3230f;

function cabin({ box, tube, knob, seam }) {
  // the forward cage follows the inside of the glass at the cowl,
  // middle of the a-pillar and upper windscreen rail.
  for (const i of [-1, 1]) {
    tube(
      [
        [i * 781, 801, -915],
        [i * 749, 914, -776],
        [i * 692, 1016, -529],
        [i * 636, 1096, -291],
        [i * 585, 1142, -100],
      ],
      30,
      0x565b61,
      "satin",
    );
    // foam where a helmet can hit the cage, held by straps.
    const foam = [[i * 722, 968, -650], [i * 692, 1016, -529], [i * 636, 1096, -291], [i * 585, 1142, -100]];
    tube(foam, 36, 0x1e1f22);
    for (const t of [0.06, 0.36, 0.66]) {
      const path = new T.CatmullRomCurve3(foam.map((p) => new T.Vector3(...p)));
      tube([0, 0.012, 0.024].map((step) => path.getPoint(t + step).toArray()), 37.5, 0x08090b, "matte", 2);
    }
    tube(
      [
        [i * 782, 789, -869],
        [i * 749, 895, -764],
        [i * 690, 1011, -496],
        [i * 631, 1094, -263],
      ],
      16,
      0x13161b,
    );
    tube(
      [
        [i * 719, 776, -886],
        [i * 688, 894, -694],
        [i * 619, 1015, -424],
        [i * 567, 1100, -141],
        [i * 566, 1102, 89],
      ],
      19,
      0x555b63,
      "satin",
    );
    box([i * 766, 547, -295], [147, 539, 775], 0x26272c, 29);
    // the lower door is a plate of carbon with a strap to pull it shut.
    box([i * 694, 668, -300], [10, 190, 640], 0x2c3036, 4, undefined, "carbon");
    seam([[i * 700, 808, -650], [i * 700, 808, -300], [i * 700, 808, 60]], [i * 2.4, -2.4, 0], thread);
    tube([[i * 688, 742, -470], [i * 672, 716, -420], [i * 668, 706, -350], [i * 672, 716, -280], [i * 688, 742, -230]], 8, 0x8e1d10);
    tube(
      [
        [i * 693, 796, 88],
        [i * 693, 796, -665],
      ],
      2.2,
      0xbf260a,
    );
  }
  tube(
    [
      [-583, 1132, -134],
      [0, 1176, -238],
      [583, 1132, -134],
    ],
    27,
    0x3b3d42,
  );
  for (const x of [-430, -215, 0, 215, 430]) {
    const at = (x) => [x, 1176 - 44 * (x / 583) ** 2, -238 + 104 * (x / 583) ** 2];
    tube([at(x - 11), at(x), at(x + 11)], 28.5, 0x0d0e10, "matte", 2);
  }
  box([0, 685, -771], [1520, 286, 502], 0x191e27, 54);
  box([0, 740, -652], [1452, 163, 257], 0x303237, 18);
  // the side of the passenger is a plate of carbon, held by four screws.
  box([428, 748, -520], [556, 104, 12], 0x666c74, 9, undefined, "carbon");
  for (const x of [164, 692]) for (const y of [708, 788]) knob([x, y, -513], 4.5, 3, steel, "satin", 6);
  seam([[-716, 817, -530], [0, 817, -530], [716, 817, -530]], [0, 3.6, -3.6], thread);
  // warm air for the windscreen comes out of a long slot.
  box([0, 829, -838], [1180, 3, 46], black, 1);
  for (let x = -580; x <= 580; x += 20) box([x, 831, -838], [3, 4, 42], 0x33363b, 0);
  box([-350, 835, -702], [394, 257, 209], charcoal, 30);
  box([-350, 898, -628], [341, 154, 82], 0x333840, 19, [-0.18, 0, 0], "carbon");
  box([-350, 898, -588], [307, 108, 37], black, 14, [-0.18, 0, 0]);
  box([-350, 963, -626], [354, 16, 190], charcoal, 7, [-0.06, 0, 0]);
  box([-350, 960, -530], [306, 5, 8], steel, 2, undefined, "satin");
  for (const x of [-620, -49, 69]) {
    box([x, 759, -519], [103, 91, 21], 0x474a50, 10, undefined, "satin");
    box([x, 759, -506], [94, 82, 9], black, 4);
    for (let i = -3; i <= 3; i++) box([x, 759 + i * 10, -499], [88, 3, 20], 0x2e3036, 0, [-0.17, 0, 0]);
    box([x, 754, -484], [19, 7, 8], steel, 2, undefined, "satin");
  }
  for (let i = -1; i <= 1; i++) box([235 + 15 * i, 760, -511], [9, 35, 5], ivory, 0, [0, 0, -0.31]);
  box([0, 588, -530], [295, 287, 54], charcoal, 12);
  box([0, 676, -495], [244, 50, 28], 0x424550, 8, undefined, "carbon");
  for (let i = -2; i <= 2; i++) {
    const x = i * 44;
    knob([x, 674, -481], 14, 19, steel);
    knob([x, 674, -470], 12, 17, [0x2a7ddf, charcoal, 0xcc1e0c, charcoal, 0xe8b21c][i + 2], "matte");
    // what the switch does, in white paint, and a small lamp beside it.
    box([x, 655, -480.5], [15, 2.4, 1], ivory, 0);
    knob([x + 21, 686, -480.5], 2.6, 2, lamp(i % 2 ? 0x21c95f : 0xffa51c), "matte", 8);
  }
}

function model(materials, formula, reflection, pane) {
  const root = new T.Scene();
  root.name = formula ? "Formula seat" : "GT seat";
  const sun = new T.DirectionalLight(0xffffff, 3);
  const sky = new T.HemisphereLight(0xffffff, 0x7f7069, 1.65);
  root.add(sun, sky);
  const dash = fittings(root, materials);
  if (formula) tub(root, dash);
  else {
    cabin(dash);
    root.add(pane);
  }
  const mirrors = glass(root, dash, reflection, formula);
  dash.build();
  const { wheel, turn } = steering(root, materials, formula);
  const update = instruments(formula ? wheel : root, formula);
  // the parts that light goes through have a layer of their own, because they are drawn after the world.
  const clear = [];
  root.traverse((part) => part.material?.transparent && clear.push(part));
  for (const part of clear) part.layers.set(1);
  for (const lamp of [sun, sky]) lamp.layers.enable(1);
  return { root, wheel, turn, update, sun, sky, mirrors, clear };
}

export function driverSeat(renderer) {
  // the first visit creates one mirror target and a steering assembly for
  // that class. a second driver, a replay or a track change reuses them.
  const materials = finishes();
  const shine = cabinLight(Object.values(materials));
  const reflection = rearView(renderer);
  const seats = new Map();
  let current, player;
  const local = new T.Quaternion(),
    frame = new T.Matrix4(),
    seat = new T.Matrix4(),
    beam = new T.Vector3();
  const view = new T.PerspectiveCamera(70, 1, 28, 2200);
  const eye = view.position;
  const hidden = [];
  function prepare(formula) {
    if (!seats.has(formula)) seats.set(formula, model(materials, formula, reflection.target.texture, shine.pane));
    return seats.get(formula).root;
  }
  function sit(camera, car, state, options, now, head, still) {
    const { formula, cars } = state;
    const c = cars[0];
    current = seats.get(formula);
    // the picture follows what turns in the seat.
    view.userData.wheel = current.wheel;
    player = car;
    const { turn, update } = current;
    // a still camera stays with the road while the body of the car moves on its springs.
    const body = still ? car.root : car.rig.body;
    const id = vehicleId(state);
    turn(c.wheel ?? 0);
    update(c, now, vehicle(id).rpm);
    eye.set(formula ? 0 : -350, formula ? 852 : 1044, formula ? 111 : 27);
    eye.x += head.right * 1000;
    eye.y += head.up * 1000;
    eye.z -= head.ahead * 1000;
    // the detailed interior has its own fixed coordinates. translate its eye
    // into the seating position inside each exterior for the road view.
    const forward = formula ? 0.21 : 0;
    const raise = formula ? -0.064 : ["g63", "larry-rv", "tow-mater", "fillmore", "sarge"].includes(id) ? 0.57 : id === "m3" ? 0.116 : 0;
    camera.userData.head = eye.y * 0.001 + raise;
    view.rotation.set(0, 0, 0);
    view.rotateY(-(options.pan || 0) * 1.13 - head.yaw);
    view.rotateX((formula ? -0.115 : -0.127) - (options.tilt || 0) * 0.23 + head.pitch);
    view.rotateZ(head.lean);
    camera.position.set(-eye.x, eye.y, -eye.z).multiplyScalar(0.001);
    camera.position.y += raise;
    camera.position.z += forward;
    body.localToWorld(camera.position);
    body.getWorldQuaternion(camera.quaternion);
    camera.rotateY(Math.PI);
    local.copy(camera.quaternion).invert();
    seat.makeScale(-0.001, 0.001, -0.001).setPosition(0, raise, forward).premultiply(body.matrixWorld);
    shine.sit(formula ? "formula" : "gt", seat, beam.copy(light.sun.value).applyQuaternion(local));
    camera.quaternion.multiply(view.quaternion);

    camera.fov = head.wide + clamp(
      T.MathUtils.radToDeg(2 * Math.atan((formula ? 1.378 : 1.21) / camera.aspect)),
      formula ? 65 : 56,
      formula ? 96 : 90,
    );
  }
  function draw(renderer, scene, camera, now, scale) {
    const { root, sun, sky, mirrors, clear } = current;
    sun.position.copy(light.sun.value).applyQuaternion(local);
    sun.color.setRGB(...light.sunlight.value);
    sky.color.setRGB(...light.skyAbove.value).multiplyScalar(2.4);
    root.environment = scene.environment;
    root.environmentIntensity = 0.36;
    view.fov = camera.fov;
    view.aspect = camera.aspect;
    view.updateProjectionMatrix();
    // the picture shifts both cameras by the same part of a pixel.
    for (const i of [8, 9]) view.projectionMatrix.elements[i] = camera.projectionMatrix.elements[i];
    // the two cameras share one eye position and lens. a depth range of its
    // own keeps the outside model's solid deck from covering the driver's hands.
    const inside = (layer) => {
      depthFor(renderer, "seat");
      light.lightFrame.value.setFromMatrix4(frame.makeRotationFromQuaternion(local).transpose());
      view.layers.set(layer);
      renderer.render(root, view);
      light.lightFrame.value.identity();
    };
    const auto = renderer.autoClear,
      count = renderer.info.autoReset;
    if (count) renderer.info.reset();
    renderer.info.autoReset = false;
    try {
      reflection.render(renderer, scene, player, now, scale < 0.85 ? 100 : 60, view, mirrors);
      for (const part of player.interior) {
        if (!part.visible) continue;
        hidden.push(part);
        part.visible = false;
      }
      // the cabin goes first. then the graphics chip does not paint the part of the world that it hides.
      inside(0);
      renderer.autoClear = false;
      depthFor(renderer, "world");
      renderer.render(scene, camera);
      if (clear.some(({ visible }) => visible)) inside(1);
    } finally {
      depthFor(renderer);
      light.lightFrame.value.identity();
      for (const part of hidden) part.visible = true;
      hidden.length = 0;
      renderer.autoClear = auto;
      renderer.info.autoReset = count;
    }
  }
  return { prepare, sit, draw, view };
}
