// one connection to the same relay as play the 6ix. the server supplies each track's
// driver id. every voice goes straight into the mix, independent of the camera and cars.
const samples = new Float32Array(512);
function input(audio, track, output) {
  const stream = new MediaStream([track]);
  const source = audio.createMediaStreamSource(stream);
  const meter = audio.createAnalyser();
  meter.fftSize = samples.length;
  source.connect(meter);
  let element, gain, until = 0;
  if (output) {
    // chrome needs a playing element for a remote stream to feed web audio.
    element = new Audio();
    element.muted = true;
    element.srcObject = stream;
    element.play().catch(() => {});
    gain = audio.createGain();
    source.connect(gain).connect(output);
  }
  return {
    mute(value) {
      gain.gain.value = value ? 0 : 1;
    },
    talking() {
      if (!track.enabled || track.muted || track.readyState !== "live" || gain?.gain.value === 0) return false;
      meter.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const value of samples) sum += value * value;
      if (sum / samples.length > 0.00012) until = performance.now() + 260;
      return performance.now() < until;
    },
    close() {
      if (element) element.srcObject = null;
      source.disconnect();
      gain?.disconnect();
    },
  };
}

function recording(active) {
  try {
    if (navigator.audioSession) navigator.audioSession.type = active ? "play-and-record" : "playback";
  } catch {}
}

const gathered = pc => new Promise(resolve => {
  setTimeout(resolve, 1000);
  pc.addEventListener("icecandidate", ({ candidate }) => {
    if (!candidate || candidate.type === "srflx") resolve();
  });
});

// use opus discontinuous transmission during quiet stretches, as in city voice.
function quiet(sdp) {
  const type = /^a=rtpmap:(\d+) opus/im.exec(sdp)?.[1];
  return type ? sdp.replace(RegExp("^(a=fmtp:" + type + " [^\\r\\n]*)", "m"), "$1;usedtx=1") : sdp;
}

export function roomVoice({ send, sound, render, speaking }) {
  const people = new Map(), met = new Set();
  const storage = "race-voice-muted";
  let muted = [];
  try {
    const saved = JSON.parse(localStorage.getItem(storage));
    if (Array.isArray(saved)) muted = saved.filter(id => /^[a-f0-9]{32}$/.test(id)).slice(-200);
  } catch {}
  let state = "off", open = false, turn = 0, attempts = 0, request = 0;
  let id, returning, audio, game, mix, mic, own, silence, pc, receive, deadline, retry, broken, steady, meters, held;
  const busy = "Voice chat couldn’t connect. Try again in a moment.";
  const show = message => render(state, message);
  const enabled = () => open && !document.hidden;
  const tell = () => {
    if (mic) mic.enabled = enabled() && !!id && state === "on";
    if (state === "on") send({ turn, open: mic ? mic.enabled : null });
    show();
  };

  function measure() {
    const talking = [];
    for (const [key, person] of people) if (person.talking()) talking.push(key);
    game.setTargetAtTime(talking.length ? 0.42 : 1, audio.currentTime, talking.length ? 0.08 : 0.45);
    if (own?.talking()) talking.push(id);
    speaking(talking);
  }

  function drop(key) {
    people.get(key)?.close();
    people.delete(key);
  }

  function hangUp() {
    if (mic) mic.enabled = false;
    for (const timer of [deadline, retry, broken, steady]) clearTimeout(timer);
    const old = pc;
    pc = receive = null;
    old?.close();
    for (const key of people.keys()) drop(key);
    game?.setTargetAtTime(1, audio.currentTime, 0.15);
    speaking([]);
  }

  function leave(message) {
    request++;
    if (id && state !== "off") send({ off: true });
    state = "off";
    open = false;
    held = null;
    attempts = 0;
    clearInterval(meters);
    hangUp();
    mic?.stop();
    silence?.stop();
    own?.close();
    mix?.disconnect();
    mic = own = silence = mix = null;
    recording(false);
    show(message);
  }

  function again(here) {
    if (here !== pc || !id || state === "off") return;
    if (++attempts > 5) return leave(busy);
    hangUp();
    state = "joining";
    show();
    retry = setTimeout(connect, 300 * 2 ** attempts);
  }

  async function connect() {
    hangUp();
    state = "joining";
    show();
    let here;
    try {
      here = pc = new RTCPeerConnection({
        iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }], bundlePolicy: "max-bundle",
      });
      const mine = ++turn;
      const lines = new Map();
      here.addTransceiver(mic ?? silence, { direction: "sendonly", sendEncodings: [{ maxBitrate: 24000 }] });
      here.ontrack = ({ track, transceiver }) => {
        if (pc !== here) return;
        const key = lines.get(transceiver.mid);
        if (!key) return;
        drop(key);
        const person = input(audio, track, mix);
        person.mute(muted.includes(key));
        people.set(key, person);
        met.add(key);
        show();
      };
      here.onconnectionstatechange = () => {
        if (pc !== here) return;
        clearTimeout(broken);
        if (["disconnected", "failed"].includes(here.connectionState)) broken = setTimeout(() => again(here), 3000);
        if (here.connectionState !== "connected" || state === "on") return;
        clearTimeout(deadline);
        steady = setTimeout(() => { attempts = 0; }, 15000);
        state = "on";
        tell();
      };
      receive = async ({ answer, offer, hears }) => {
        if (answer) return here.setRemoteDescription({ type: "answer", sdp: quiet(answer) });
        if (!offer) return;
        for (const [mid, key] of Object.entries(hears)) lines.set(mid, key);
        await here.setRemoteDescription({ type: "offer", sdp: offer });
        await here.setLocalDescription();
        if (here === pc && !send({ answer: here.localDescription.sdp, turn: mine })) again(here);
      };
      deadline = setTimeout(() => again(here), 12000);
      await Promise.all([gathered(here), here.setLocalDescription()]);
      if (here === pc && !send({ offer: here.localDescription.sdp, mutes: muted, turn: mine })) again(here);
    } catch {
      if (!here) leave(busy);
      else again(here);
    }
  }

  async function join(listen = false) {
    if (!id || (state !== "off" && !(state === "on" && !mic))) return;
    const mine = ++request;
    try {
      ({ audio, game } = sound());
      if (!mix) {
        mix = audio.createDynamicsCompressor();
        mix.threshold.value = -12;
        mix.connect(audio.destination);
        silence = audio.createMediaStreamDestination().stream.getAudioTracks()[0];
        meters = setInterval(measure, 90);
      }
      if (!listen) {
        state = "asking";
        show();
        recording(true);
        let track;
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          });
          track = stream.getAudioTracks()[0];
        } catch {}
        if (mine !== request) return track?.stop();
        if (!track) {
          recording(false);
          const reason = "Microphone unavailable. You can still listen.";
          if (pc?.connectionState === "connected") {
            state = "on";
            return show(reason);
          }
          show(reason);
        } else {
          mic = track;
          open = true;
          mic.enabled = false;
          own = input(audio, mic);
          mic.onended = () => {
            if (track !== mic) return;
            own.close();
            mic = own = null;
            open = false;
            recording(false);
            tell();
          };
        }
      }
      if (id) connect();
      else leave();
    } catch {
      if (mine === request) leave(busy);
    }
  }

  function toggle() {
    if (!mic || state !== "on") return;
    open = !open;
    tell();
  }

  window.addEventListener("keydown", event => {
    if (event.code !== "Period" || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
        !mic || state !== "on" || event.target.closest?.("input, textarea, select, [contenteditable]")) return;
    event.preventDefault();
    if (!open) held = performance.now();
    toggle();
  });
  function release(event) {
    if (event.type === "keyup" && event.code !== "Period") return;
    if (held != null && (event.type === "blur" || performance.now() - held > 350)) {
      open = false;
      tell();
    }
    held = null;
  }
  window.addEventListener("keyup", release);
  window.addEventListener("blur", release);
  document.addEventListener("visibilitychange", () => { if (mic) tell(); });
  window.addEventListener("pagehide", () => { if (id) leave(); });

  return {
    join, toggle, leave,
    get mic() { return mic ? mic.enabled : null; },
    met: key => met.has(key),
    muted: key => muted.includes(key),
    mute(key) {
      const value = !muted.includes(key);
      muted = value ? [...muted.slice(-199), key] : muted.filter(k => k !== key);
      try { localStorage.setItem(storage, JSON.stringify(muted)); } catch {}
      people.get(key)?.mute(value);
      if (state !== "off") send({ mutes: muted });
      show();
    },
    packet(data) {
      if (data.welcome) {
        if (returning && returning !== data.welcome) leave();
        returning = null;
        id = data.welcome;
        if (state === "joining" || state === "on") connect();
      }
      if (data.turn !== undefined && data.turn !== turn) return;
      if (data.off) return leave(data.paused ? "Voice paused after reports from other drivers. Try again in a week." : busy);
      const here = pc;
      if (!here) return;
      if (data.lost) return again(here);
      for (const key of data.gone ?? []) drop(key);
      if (data.offer || data.answer) receive(data).catch(() => again(here));
    },
    disconnect(final) {
      if (final || state === "asking") {
        returning = null;
        leave();
      } else if (state !== "off") {
        returning ??= id;
        state = "joining";
        hangUp();
        // if a reconnected room no longer offers voice, release the microphone too.
        deadline = setTimeout(() => leave(), 15000);
      }
      id = null;
      if (final) met.clear();
    },
  };
}
