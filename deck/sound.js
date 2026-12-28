// the voice of the game. each picture leaves one row of numbers (sound/score.js), and the
// audio thread turns the rows into sound (sound/mix.js). so a busy picture never makes
// the sound stutter, and the sound costs the picture nearly nothing.

const file = (name) => new URL("./sound/" + name, import.meta.url).href;

export function powerUnit() {
  let audio, game, voice, write, silence, last = 0, heard = false;

  // all of it comes with the first tap, so the start of the game does not wait for it.
  async function build() {
    const [{ score }, { size }] = await Promise.all([import("./sound/score.js"), import("./sound/row.js")]);
    write = score();
    silence = new Float32Array(size);
    let node;
    if (audio.audioWorklet) {
      try {
        await audio.audioWorklet.addModule(file("worklet.js"));
        node = new AudioWorkletNode(audio, "exact-racing", { numberOfInputs: 0, outputChannelCount: [2] });
        voice = (row) => node.port.postMessage(row);
        voice.load = (tape, rate) => node.port.postMessage({ tape, rate }, [tape.buffer]);
      } catch {}
    }
    if (!node) {
      // a page without https or with a blocked worklet has no audio thread. there the page itself plays the sound.
      const { Mix } = await import("./sound/mix.js");
      const mix = new Mix(audio.sampleRate);
      node = audio.createScriptProcessor(2048, 1, 2);
      node.onaudioprocess = ({ outputBuffer }) => {
        const left = outputBuffer.getChannelData(0), right = outputBuffer.getChannelData(1);
        for (let i = 0; i < left.length; i += 128) mix.play(left.subarray(i, i + 128), right.subarray(i, i + 128));
      };
      voice = (row) => mix.hear(row);
      voice.load = (tape, rate) => mix.crowd.load(tape, rate);
    }
    node.connect(game);
    try {
      const response = await fetch(file("crowd.mp3"));
      if (response.ok) {
        const reader = new OfflineAudioContext(1, 1, 24000);
        const tape = await reader.decodeAudioData(await response.arrayBuffer());
        voice.load(tape.getChannelData(0).slice(), tape.sampleRate);
      }
    } catch {}
  }

  // a browser gives sound only after a tap or a key, so this runs inside one.
  function start() {
    if (!window.AudioContext) return;
    if (!audio) {
      // to open the speakers stops the page for 140 ms in chromium. a silent context starts at once and gets them later.
      const ctx = (audio = new AudioContext({ sinkId: { type: "none" } }));
      game = ctx.createGain();
      game.connect(ctx.destination);
      ctx.setSinkId?.("").catch(() => {});
      build().catch((error) => {
        console.warn("The race has no sound.", error);
        if (audio === ctx) {
          audio = undefined;
          voice = undefined;
          ctx.close?.().catch(() => {});
        }
      });
    }
    audio.resume?.().catch(() => {});
  }

  // the cars were drawn a moment ago, and each carries the ride that the eye saw.
  function update(on, state, options, track, now) {
    if (!voice) return;
    const audible = on && !state.paused && !state.rewinding && ["grid", "racing"].includes(state.phase) && !!state.cars[0]?.ride;
    if (audible) voice(write(state, options, track, Math.min(0.1, (now - last) / 1000)));
    else if (heard) voice(silence);
    heard = audible;
    last = now;
  }
  // room voice has its own volume path. only the cars recede when a driver speaks.
  function voices() {
    start();
    return { audio, game: game.gain };
  }
  return { start, update, voices };
}
