// one row of numbers for each picture: all that the ear must know. the picture writes it
// (score.js) and the audio thread plays it (mix.js). so a tooth of a kerb sounds at the
// moment when the wheel climbs it.
const index = (names, from) => Object.fromEntries(names.map((name, i) => [name, from + i]));
const car = [
  // seconds since the last row, one while the game is heard, and a count of jumps in time.
  "dt", "live", "cut",
  // the engine, the place of the ear and one while the driver looks back.
  "model", "view", "back",
  "rpm", "throttle", "gear", "slip", "speed", "tow", "scrape", "rub",
  // how many g a hollow of the road adds to the weight, or a crest takes away.
  "dip",
  // the pedal, and how much the electronics work against wheels that lock.
  "brake", "abs",
  // fire in the pipes: its size, and its age at the end of the frame.
  "bang", "bangAgo",
  // a new blow against the body: metres per second, and where: right and forward.
  "knock", "knockX", "knockZ",
  // metres to the walls, how well they throw the sound back, and what stands around.
  "wallL", "wallR", "hardL", "hardR", "post", "roof", "wood", "stone",
  "crowdL", "crowdR", "cheer",
  // the helicopter of the television, for each ear.
  "rotorL", "rotorR",
  // hertz of the cuts that drain the road, or zero.
  "cuts",
];
// one tyre: share of its grip in use, weight, what it stands on, teeth of the kerb that it
// has passed, and one blow with its age at the end of the frame in seconds.
const tyre = ["use", "load", "kerb", "deep", "gravel", "grass", "teeth", "blow", "ago"];
// another car: metres to the right, ahead and above the ear, and which way it points.
const rival = ["right", "ahead", "up", "turn", "rpm", "throttle", "gear", "speed", "use", "loose", "bang", "bangAgo"];

export const own = index(car, 0);
export const tyres = [0, 1, 2, 3].map((i) => index(tyre, car.length + i * tyre.length));
const rest = car.length + 4 * tyre.length;
export const rivals = [0, 1, 2].map((i) => index(rival, rest + i * rival.length));
export const size = rest + 3 * rival.length;
export const models = [
  "gt3", "touring", "m3", "g63", "vector", "formula",
  "mcqueen", "jackson-storm", "cruz-ramirez", "snot-rod", "dj", "shu-todoroki",
  "bobby-swift", "tow-mater", "doc-hudson", "sally", "sarge", "fillmore",
  "guido", "larry-rv", "leak-less-52", "rpm-64",
];
export const views = ["chase", "nose", "cockpit"];
