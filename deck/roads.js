// the simulation reads the road of a circuit from a file. each circuit has its own, so a visitor loads only the road that
// they drive. tools/track.mjs writes and packs them.
const files = new Map();
const here = new Map();

// the server of the rooms reads its roads with this, too.
export async function unpack(answer) {
  if (!answer.ok) throw Error("Road unavailable");
  const plain = answer.body.pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(plain).arrayBuffer());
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

// the world of the page takes only text: three bytes in four letters.
export function text(file) {
  let letters = "";
  for (let i = 0; i < file.length; i += 24576) letters += btoa(String.fromCharCode(...file.subarray(i, i + 24576)));
  return letters;
}
