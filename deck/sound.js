import { wheels } from "./chassis.js";

// a firing pulse, its harmonics and filtered air, all following the simulated car.
export function powerUnit() {
  let audio, master, tone, motor, air, filter, tyres, rumble, skid, crash, chassis;
  let lastHits = 0;
  function start() {
    if (audio) return audio.resume();
    if (!window.AudioContext) return;
    // to open the speakers stops the page for 140 ms in chromium. a silent context starts at once and gets them later.
    audio = new AudioContext({ sinkId: { type: "none" } });
    audio.setSinkId?.("").catch(() => {});
    master = audio.createGain();
    master.gain.value = 0;
    master.connect(audio.destination);
    tone = audio.createOscillator();
    const harmonics = [0, 1, 0.57, 0.31, 0.25, 0.18, 0.22, 0.12, 0.11, 0.09, 0.07, 0.06, 0.03];
    tone.setPeriodicWave(
      audio.createPeriodicWave(new Float32Array(harmonics.length), Float32Array.from(harmonics)),
    );
    motor = audio.createGain();
    filter = audio.createBiquadFilter();
    filter.Q.value = 0.42;
    tone.connect(filter).connect(motor).connect(master);
    tone.start();
    const noise = audio.createBufferSource(),
      samples = audio.sampleRate * 2;
    noise.buffer = audio.createBuffer(1, samples, audio.sampleRate);
    const channel = noise.buffer.getChannelData(0);
    for (let i = 0; i < samples; i++) channel[i] = Math.random() * 2 - 1;
    air = audio.createGain();
    const wind = audio.createBiquadFilter();
    wind.frequency.value = 940;
    noise.loop = true;
    noise.connect(wind).connect(air).connect(master);
    function band(frequency, q) {
      const band = audio.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.value = frequency;
      band.Q.value = q;
      const gain = audio.createGain();
      gain.gain.value = 0;
      noise.connect(band).connect(gain).connect(master);
      return { band, gain: gain.gain };
    }
    tyres = band(760, 1.4);
    skid = band(1550, 9);
    rumble = band(88, 1.15);
    crash = band(1010, 0.65);
    chassis = band(104, 1.1);
    noise.start();
  }
  function update(state, enabled) {
    if (!audio) return;
    const c = state.cars[0],
      t = audio.currentTime;
    const audible = enabled && !state.paused && ["grid", "racing"].includes(state.phase);
    master.gain.setTargetAtTime(audible ? 0.29 : 0, t, 0.05);
    const hit = c.hits > lastHits;
    lastHits = c.hits;
    if (!audible) return;
    const speed = Math.hypot(c.speed, c.lateral);
    const motion = Math.min(1, speed / 25);
    // a locked or spinning tyre is heard before the whole car slides.
    const slide = Math.max(0, ...wheels.map((wheel) => Math.abs(c["slide" + wheel] ?? 0) - 1.3)) * 0.4;
    const scrub = Math.min(1, Math.max(0, c.slip - 0.67, slide)) * motion;
    tyres.gain.setTargetAtTime(motion * 0.09 + scrub * 0.28, t, 0.04);
    skid.band.frequency.setTargetAtTime(1300 + scrub * 182 + speed * 3, t, 0.05);
    skid.gain.setTargetAtTime(scrub * 0.74, t, 0.035);
    rumble.band.frequency.setTargetAtTime(64 + speed * 1.15, t, 0.025);
    rumble.gain.setTargetAtTime(motion * (c.gravel * 1.8 + c.kerb * 2.4), t, 0.016);
    if (hit) {
      const impulse = Math.min(1, 0.14 + c.impact / 14);
      for (const [param, scale, release] of [
        [crash.gain, 1.8, 0.047],
        [chassis.gain, 4.4, 0.096],
      ]) {
        param.cancelScheduledValues(t);
        param.setValueAtTime(impulse * scale, t);
        param.exponentialRampToValueAtTime(0.001, t + 4 * release);
      }
    }
    tone.frequency.setTargetAtTime((c.rpm / 60) * (state.formula ? 1.5 : state.model === "g63" ? 2 : 1), t, 0.022);
    motor.gain.setTargetAtTime(0.14 + 0.22 * c.throttle, t, 0.035);
    air.gain.setTargetAtTime(speed * 0.004, t, 0.1);
    filter.frequency.setTargetAtTime(560 + c.rpm * 0.108 + 500 * c.throttle, t, 0.035);
  }
  return { start, update };
}
