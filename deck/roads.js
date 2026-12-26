// the simulation and the picture read the road of a circuit from the same file. each circuit has its own, so a visitor loads
// only the road that they drive. tools/track.mjs writes and packs them.
const files = new Map();
const here = new Map();

// neighbours in a road are almost the same. so a file travels as the steps from number to number, first all lowest bytes, then
// all second ones, and so on. that packs a third smaller.
export function split(road) {
  const numbers = new Int32Array(new Uint8Array(road).buffer),
    n = numbers.length,
    bytes = new Uint8Array(4 * n);
  for (let i = 0; i < n; i++) {
    const step = numbers[i] - (i && numbers[i - 1]);
    for (let k = 0; k < 4; k++) bytes[k * n + i] = step >> (8 * k);
  }
  return bytes;
}
function join(bytes) {
  const n = bytes.length / 4,
    numbers = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const step = bytes[i] | (bytes[n + i] << 8) | (bytes[2 * n + i] << 16) | (bytes[3 * n + i] << 24);
    numbers[i] = step + (i && numbers[i - 1]);
  }
  return new Uint8Array(numbers.buffer);
}

// the server of the rooms reads its roads with this, too.
export async function unpack(answer) {
  if (!answer.ok) throw Error("Road unavailable");
  const plain = answer.body.pipeThrough(new DecompressionStream("gzip"));
  return join(new Uint8Array(await new Response(plain).arrayBuffer()));
}

// what the picture takes from a file: every station of the road, and the lines of the drivers as distances from its middle.
// tools/track.mjs writes the columns in this order, and logic/src/course.rs reads them for the simulation.
export function stations(file) {
  const numbers = new Float32Array(file.buffer, file.byteOffset + 16),
    [count, many] = numbers;
  const columns = Array.from({ length: 21 + many }, (_, k) => numbers.slice(9 + k * count, 9 + (k + 1) * count));
  const [x, z, h, bend, y, grade, sag, bank, half] = columns;
  const verge = (from) => {
    const [wall, kerb, rise, paved, gravel, strip] = columns.slice(from);
    return (i) => ({ wall: wall[i], kerb: kerb[i], rise: rise[i], paved: paved[i], gravel: gravel[i], strip: strip[i] });
  };
  const left = verge(9),
    right = verge(15);
  return {
    points: Array.from({ length: count }, (_, i) => ({
      x: x[i],
      z: z[i],
      h: h[i],
      bend: bend[i],
      y: y[i],
      grade: grade[i],
      sag: sag[i],
      bank: bank[i],
      half: half[i],
      left: left(i),
      right: right(i),
    })),
    lines: columns.slice(21),
  };
}

export function fetchRoad(key) {
  if (!files.has(key)) {
    const file = fetch(new URL(`./roads/${key}.road`, import.meta.url), { signal: AbortSignal.timeout(20000) })
      .then(unpack)
      .then((road) => {
        here.set(key, road);
        return road;
      });
    file.catch(() => files.delete(key));
    files.set(key, file);
  }
  return files.get(key);
}

export const loaded = (key) => here.has(key);

// the road of a circuit that is already loaded.
export function road(key) {
  if (!here.has(key)) throw Error("The road is not here yet");
  return here.get(key);
}

// a file begins with the name of its circuit, in sixteen bytes.
export const nameOf = (file) => String.fromCharCode(...file.subarray(0, 16)).replace(/\0+$/, "");

// gives a road to the grid module. it answers with the number of the circuit in this module.
export function lay(sim, file) {
  // the module makes the room first, because its memory may move when it grows.
  const place = sim.road(file.length);
  new Uint8Array(sim.memory.buffer, place, file.length).set(file);
  return sim.lay();
}

// the world of the page takes only text: three bytes in four letters. so much text at once would stop the picture, so a road
// comes in parts. this one is a part of the file, and each of them holds whole bytes.
export const parts = 4;
export function text(file, part) {
  const long = 3 * Math.ceil(file.length / 3 / parts),
    end = Math.min(file.length, (part + 1) * long);
  let letters = "";
  for (let i = part * long; i < end; i += 24576) letters += btoa(String.fromCharCode(...file.subarray(i, Math.min(end, i + 24576))));
  return letters;
}
