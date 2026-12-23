// the audio thread of the game. see sound.js.
import { Mix } from "./mix.js";

class Voice extends AudioWorkletProcessor {
  constructor() {
    super();
    this.mix = new Mix(sampleRate);
    this.port.onmessage = ({ data }) => {
      if (data.tape) this.mix.crowd.load(data.tape, data.rate);
      else this.mix.hear(data);
    };
  }
  process(_, [out]) {
    this.mix.play(out[0], out[1]);
    return true;
  }
}
registerProcessor("exact-racing", Voice);
