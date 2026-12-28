import { roomVoice } from "./voice.js";

const micIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" aria-hidden="true">
  <rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v3"/>
  <path class="slash" d="M3 3l18 18"/></svg>`;
const instructions = {
  off: "Talk to everyone in voice chat, anywhere on the circuit. Voice isn’t recorded or saved in replays.",
  asking: "Allow microphone access in your browser, or cancel to listen instead.",
  joining: "Connecting to room voice…",
  open: "Your mic is live. Everyone in voice chat can hear you.",
  closed: "Your mic is muted. You can still hear the room.",
  listening: "You’re listening. Other drivers can’t hear you.",
};

export function voicePanel(root, icon, sound, send, pause) {
  const panel = document.createElement("dialog");
  panel.id = "voice-chat";
  panel.className = "pit";
  panel.setAttribute("aria-labelledby", "voice-title");
  panel.innerHTML = `
    <div class="pit-head">
      <div><div class="eyebrow">Multiplayer</div><h2 id="voice-title">Voice chat</h2></div>
      <button class="round" aria-label="Close voice chat settings">${icon("close")}</button>
    </div>
    <p role="status"></p>
    <div class="voice-actions">
      <button class="primary">${micIcon}<span></span></button>
      <button class="listen">Listen only</button>
      <button class="hang-up">Leave voice</button>
    </div>
    <small class="shortcut">Tap <kbd>.</kbd> to toggle your mic. When muted, hold it to talk.</small>
    <h3></h3><div class="speakers"></div>
    <small class="mute-note">Muting a driver stops audio both ways.</small>`;
  root.append(panel);
  const $ = s => panel.querySelector(s);
  const list = $(".speakers");
  const controls = [];
  const rows = new Map(), recent = new Map(), reports = new Map();
  let me, members = [], state = "off", message = "", talking = [];
  const voice = roomVoice({ send, sound, render, speaking });

  function settings() {
    if (panel.open) return;
    if (!root.querySelector("#hud").hidden && root.querySelector("#pause").hidden) pause();
    panel.showModal();
  }

  // the compact button on track is a switch once the driver has joined.
  function control(parent, before, hud = false) {
    const button = document.createElement("button");
    button.className = hud ? "round voice-control" : "voice-control";
    button.hidden = true;
    button.innerHTML = micIcon + (hud ? "" : "<span></span>");
    button.onclick = () => {
      if (hud && voice.mic !== null && state === "on") {
        voice.toggle();
        button.blur();
      } else settings();
    };
    parent.insertBefore(button, before);
    controls.push(button);
    return button;
  }
  const header = root.querySelector("#multiplayer .pit-head");
  control(header, header.lastElementChild);
  control(root.querySelector("#pause .tuning"), null);
  const results = root.querySelector("#finish .sheet");
  control(results, results.querySelector("#classification"));
  const buttons = root.querySelector("#hud .buttons");
  const hud = control(buttons, buttons.firstElementChild, true);
  const call = document.createElement("div");
  call.className = "radio-call";
  call.hidden = true;
  buttons.append(call);
  $(".round").onclick = () => panel.close();
  $(".primary").onclick = () => {
    message = "";
    if (state === "on" && voice.mic !== null) voice.toggle();
    else voice.join();
  };
  $(".listen").onclick = () => { message = ""; voice.join(true); };
  $(".hang-up").onclick = () => { message = ""; voice.leave(); };

  function report(id) {
    if (!send({ report: id })) return;
    reports.set(id, "Sending…");
    render();
    setTimeout(() => {
      if (reports.get(id) !== "Sending…") return;
      reports.set(id, "Retry report");
      render();
    }, 5000);
  }

  function driver(id) {
    const row = document.createElement("div");
    row.innerHTML = '<div><strong></strong><small></small></div><button></button><button></button>';
    const [, mute, flag] = row.children;
    mute.onclick = () => voice.mute(id);
    flag.onclick = () => report(id);
    list.append(row);
    rows.set(id, row);
    return row;
  }

  function speaking(ids, force = false) {
    if (!force && talking.length === ids.length && talking.every((key, i) => key === ids[i])) return;
    talking = ids;
    const others = members.filter(m => m.id !== me && ids.includes(m.id));
    call.hidden = !others.length;
    call.textContent = others.length ? others[0].name + (others.length > 1 ? " +" + (others.length - 1) : "") : "";
    hud.classList.toggle("talking", ids.includes(me));
    for (const [id, row] of rows) row.classList.toggle("talking", ids.includes(id));
  }

  function render(next = state, note) {
    state = next;
    if (note) message = note;
    const on = state === "on", pending = state === "asking" || state === "joining";
    const mode = !on ? state : voice.mic === null ? "listening" : voice.mic ? "open" : "closed";
    const action = mode === "open" ? "Mute mic" : mode === "closed" ? "Unmute mic" : "Join with mic";
    for (const button of controls) {
      button.hidden = !me;
      button.dataset.voice = mode;
      button.title = button.ariaLabel = button === hud && on && voice.mic !== null ? action + " (.)"
        : on ? "Voice chat, " + (mode === "open" ? "mic on" : mode === "closed" ? "mic muted" : "listening") : "Voice chat";
      const label = button.querySelector("span");
      if (label) label.textContent = mode === "open" ? "Mic on" : mode === "closed" ? "Muted"
        : mode === "listening" ? "Listening" : pending ? "Joining…" : "Voice chat";
      button.toggleAttribute("data-active", !on && members.length > 0);
    }
    panel.dataset.voice = mode;
    $("p").textContent = (pending ? "" : message) || instructions[mode];
    $(".primary").hidden = pending;
    $(".primary span").textContent = mode === "listening" ? "Use microphone" : action;
    $(".listen").hidden = state !== "off";
    $(".hang-up").hidden = state === "off";
    $(".hang-up").textContent = pending ? "Cancel" : "Leave voice";
    $(".shortcut").hidden = !on || voice.mic === null;
    $("h3").textContent = members.length ? "In voice chat · " + members.length : "Nobody in voice chat yet";
    const current = new Map(members.map(m => [m.id, m]));
    for (const [id, person] of recent) if (!current.has(id)) current.set(id, person);
    for (const [id, row] of rows) if (!current.has(id)) {
      row.remove();
      rows.delete(id);
    }
    $(".mute-note").hidden = ![...current.keys()].some(id => id !== me);
    for (const [id, { name, open, gone }] of current) {
      const row = rows.get(id) || driver(id);
      const [info, mute, flag] = row.children;
      const blocked = voice.muted(id);
      info.firstChild.textContent = name + (id === me ? " · You" : "");
      info.lastChild.textContent = gone ? "Left voice" : blocked ? "Muted by you" :
        open === null ? "Listening" : open ? "Mic on" : "Mic muted";
      mute.hidden = id === me;
      mute.textContent = blocked ? "Unmute" : "Mute";
      mute.ariaLabel = mute.textContent + " " + name;
      flag.hidden = !blocked || !voice.met(id);
      flag.textContent = reports.get(id) || "Report";
      flag.ariaLabel = flag.textContent + " " + name;
      flag.disabled = ["Reported", "Sending…"].includes(flag.textContent);
    }
    speaking(talking, true);
  }

  return {
    packet(data) {
      if (data.welcome) me = data.welcome;
      if (data.members) {
        for (const member of members) {
          if (!voice.met(member.id) || data.members.some(m => m.id === member.id)) continue;
          const last = { ...member, gone: true };
          recent.set(member.id, last);
          setTimeout(() => {
            if (recent.get(member.id) !== last) return;
            recent.delete(member.id);
            render();
          }, 120000);
        }
        members = data.members;
      }
      if (data.reported) reports.set(data.reported, "Reported");
      voice.packet(data);
      if (data.members || data.reported) render();
    },
    close: () => panel.close(),
    disconnect(final) {
      panel.close();
      me = null;
      members = [];
      recent.clear();
      reports.clear();
      message = "";
      voice.disconnect(final);
      render();
    },
  };
}
