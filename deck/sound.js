// a firing pulse, its harmonics and filtered air, all following the simulated car.
export function powerUnit() {
  let audio, master, tone, motor, air, filter;
  function start() {
    if (audio) return audio.resume();
    if (!window.AudioContext) return;
    audio = new AudioContext();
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
    noise.start();
  }
  function update(state, enabled) {
    if (!audio) return;
    const c = state.cars[0],
      t = audio.currentTime;
    const audible = enabled && !state.paused && ["grid", "racing"].includes(state.phase);
    master.gain.setTargetAtTime(audible ? 0.29 : 0, t, 0.05);
    if (!audible) return;
    tone.frequency.setTargetAtTime((c.rpm / 60) * (state.formula ? 1.5 : 1), t, 0.022);
    motor.gain.setTargetAtTime(0.14 + 0.22 * c.throttle, t, 0.035);
    air.gain.setTargetAtTime(c.speed * 0.004, t, 0.1);
    filter.frequency.setTargetAtTime(560 + c.rpm * 0.108 + 500 * c.throttle, t, 0.035);
  }
  return { start, update };
}
