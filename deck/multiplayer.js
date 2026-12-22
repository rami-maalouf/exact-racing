import { circuit } from "./track.js";
import { ranking } from "./grid.js";
import { controls, session } from "./session.js";
import { onlineSite } from "./account.js";
import { time } from "./timing.js";

export const colors = ["#ff542a", "#40d5fd", "#ffdc4a", "#bf8aff"];
const valid = /^[A-HJ-NP-Z2-9]{7}$/;
const vehicle = formula => formula ? "Formula" : "Vector GT";
const bindings = {
  ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
  ArrowDown: "brake", KeyS: "brake", Space: "brake", ArrowUp: "gas", KeyW: "gas",
};

function table(node, slots) {
  const rows = Array.from({ length: slots }, () => {
    const row = document.createElement("div");
    row.innerHTML = "<b></b><strong></strong><small></small>";
    node.append(row);
    return row;
  });
  return (room, order, results) => {
    for (const [i, row] of rows.entries()) {
      const slot = order ? order[i]?.slot : i;
      const driver = room.roster[slot];
      row.hidden = !!order && !driver;
      if (row.hidden) continue;
      const place = order?.[i];
      const own = slot === room.slot;
      const finish = place?.finish;
      const label = !driver ? "" : finish < 0 ? "DNF" : results && driver.ready ? "Ready"
        : finish ? time(finish) : !driver.connected ? "Offline"
        : place ? (results ? "Racing" : own ? "You" : "")
        : driver.ready ? "Ready" : "Waiting";
      row.classList.toggle("own", own);
      row.classList.toggle("vacant", !driver);
      row.classList.toggle("prepared", !!driver?.ready);
      row.style.setProperty("--team", colors[slot]);
      const content = [i + 1, driver ? driver.name + (own && (!order || results) ? " · You" : "") : "Open seat", label];
      for (let j = 0; j < content.length; j++) {
        if (row.children[j].textContent !== String(content[j])) row.children[j].textContent = content[j];
      }
    }
  };
}

export function multiplayer(root, identity, icon, callbacks) {
  const dialog = document.createElement("dialog");
  dialog.id = "multiplayer";
  dialog.className = "pit";
  dialog.setAttribute("aria-labelledby", "room-title");
  dialog.innerHTML = `
    <div class="pit-head">
      <div><div class="eyebrow"></div><h2 id="room-title">Multiplayer</h2></div>
      <button class="round" data-room="close" autofocus aria-label="Leave multiplayer">${icon("close")}</button>
    </div>
    <div class="join">
      <div class="license"><div>${icon("driver")}<strong></strong></div><span></span></div>
      <p></p>
      <button class="primary" data-room="quick"><span>Quick race</span>${icon("arrow")}</button>
      <button class="outline" data-room="host">Create private room</button>
      <form>
        <label for="race-code">Have a room code?</label>
        <div class="pit-row">
          <input id="race-code" placeholder="Room code" maxlength="7" required spellcheck="false" autocapitalize="characters" autocomplete="off">
          <button class="primary" type="submit">Join</button>
        </div>
      </form>
    </div>
    <div class="lobby" hidden>
      <div class="invite pit-row"><strong></strong><button data-room="copy">Copy invite</button></div>
      <div class="roster"></div>
      <p></p>
      <button class="primary" data-room="ready"><span>Ready</span>${icon("arrow")}</button>
      <button data-room="leave">Leave room</button>
    </div>
    <div class="pit-feedback" role="status"></div>`;
  root.append(dialog);
  const $ = s => dialog.querySelector(s);
  const notice = text => { $(".pit-feedback").textContent = text; };
  const action = id => $('[data-room="' + id + '"]');
  const lobby = table($(".roster"), 4);
  const standings = table(root.querySelector("#order"), 4);
  const classification = table(root.querySelector("#classification"), 4);
  const rematch = root.querySelector('#finish [data-action="restart"]');
  const connection = root.querySelector("#connection");
  const local = !document.querySelector('meta[name="race-services"]');
  const keys = new Set();
  let track, formula, socket, wasm, room, race, order, pending, paused, reconnectBy, retry;
  let pingAt = 0, lastPacket = 0, lastTable = 0;

  function route(hash = "") {
    history.replaceState(history.state, "", location.pathname + location.search + hash);
  }

  function available(enabled) {
    for (const el of dialog.querySelectorAll(".join button,.join input")) el.disabled = !enabled;
  }

  function choose(message = "") {
    $(".eyebrow").textContent = track.name + " / " + vehicle(formula);
    $("h2").textContent = "Multiplayer";
    $(".join").hidden = false;
    $(".lobby").hidden = true;
    $(".license strong").textContent = identity?.player?.name || identity?.guest || "Local driver";
    $(".license span").textContent = identity?.player ? "#" + identity.player.number : "This device";
    $(".join p").textContent = identity
      ? "Find drivers for a two-lap race or invite friends to a private grid. Up to four drivers, no sign-up needed."
      : local ? "Open the racing site to play with friends. You can race as a guest."
      : "Multiplayer is offline. Reconnect or return to the garage to play on this device.";
    $(".join form").hidden = action("host").hidden = !identity;
    $('[data-room="quick"] span').textContent = identity ? "Quick race" : local ? "Open online game" : "Reconnect";
    available(true);
    notice(message);
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }

  function drawLobby() {
    $(".join").hidden = true;
    $(".lobby").hidden = false;
    $(".eyebrow").textContent = circuit(room.circuit).name + " / " + vehicle(room.formula);
    $("h2").textContent = room.quick ? "Quick race" : "Private room";
    $(".invite strong").textContent = room.code;
    lobby(room);
    const ready = room.roster[room.slot].ready;
    $('[data-room="ready"] span').textContent = ready ? "Cancel ready" : "Ready to race";
    $(".lobby p").textContent = room.roster.length < 2
      ? room.quick ? "Searching for drivers. You can also share your invite." : "Share your invite or room code with a friend to start."
      : "The lights start when everyone is ready. Two laps, no AI drivers.";
  }

  function drawResults() {
    if (!order) return;
    classification(room, order, true);
    const ready = room.roster[room.slot].ready;
    const active = room.roster.filter(driver => driver.connected).length;
    rematch.disabled = room.phase !== "results" || active < 2;
    rematch.querySelector("span").textContent = room.phase !== "results" ? "Waiting for finishers"
      : active < 2 ? "Other drivers left" : ready ? "Cancel rematch" : "Ready for rematch";
  }

  function send(message) {
    if (socket?.readyState !== WebSocket.OPEN || socket.bufferedAmount > 4096) return false;
    socket.send(JSON.stringify(message));
    return true;
  }

  function disconnect() {
    clearTimeout(pending);
    clearTimeout(retry);
    send(["leave"]);
    socket?.close();
    socket = room = race = order = null;
    paused = false;
    reconnectBy = 0;
    connection.hidden = true;
    root.classList.remove("in-race");
    keys.clear();
    route();
  }

  function leave() {
    const playing = !!race;
    disconnect();
    dialog.close();
    if (playing) callbacks.garage();
  }

  function fail(message) {
    leave();
    choose(message);
  }

  function update(info) {
    const me = info.roster[info.slot];
    if (me.number !== (identity.player?.number ?? null)) {
      fail("Your profile changed in another tab. Reload this page before joining.");
      return;
    }
    clearTimeout(pending);
    reconnectBy = 0;
    connection.hidden = true;
    const first = !room || info.round !== room.round;
    room = info;
    route("#join-" + info.code);
    if (room.phase === "lobby") {
      if (first) {
        notice("");
        dialog.scrollTop = 0;
      }
      drawLobby();
      return;
    }
    if (first) {
      dialog.close();
      document.activeElement?.blur();
      root.classList.add("in-race");
      order = null;
      paused = false;
      lastTable = pingAt = 0;
      keys.clear();
      race = session(wasm, room, send);
      callbacks.start(room);
    }
    drawResults();
  }

  function received(event) {
    const now = performance.now();
    lastPacket = now;
    if (typeof event.data === "string") {
      const info = JSON.parse(event.data);
      if (info.type === "room") update(info);
      if (info.type === "pong") race?.latency(now - info.sent);
      return;
    }
    const frame = new Float32Array(event.data);
    race.receive(frame, now);
    order = ranking(frame);
    if (room.phase === "results" || order.some(p => p.slot === room.slot && p.finish)) drawResults();
    if (now - lastTable >= 140 || !lastTable) {
      standings(room, order);
      lastTable = now;
    }
  }

  function lost(code) {
    clearTimeout(pending);
    if (code === 4000) return fail("This room expired. Create a new one to race again.");
    if (code === 4001) return fail("Your session ended. Reload to sign in or race as a guest.");
    if (race && !reconnectBy) reconnectBy = performance.now() + 12500;
    if (race && performance.now() < reconnectBy) {
      connection.textContent = "Reconnecting to race…";
      connection.hidden = false;
      retry = setTimeout(() => connect(room.code), 900);
      return;
    }
    fail(race ? "Lost connection to the race. You can start a new one."
      : room ? "Disconnected from the room. Join again to retry."
      : "Couldn't join. Check the code and your connection. The room may be full or already racing.");
  }

  async function connect(path) {
    if (!race) {
      available(false);
      notice("Connecting…");
    }
    const url = new URL("/api/room/" + path, location.origin);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = socket = new WebSocket(url);
    ws.binaryType = "arraybuffer";
    pending = setTimeout(() => {
      if (ws !== socket) return;
      ws.close();
      socket = null;
      lost();
    }, race ? 3500 : 10000);
    ws.onclose = event => { if (ws === socket) lost(event.code); };
    ws.onmessage = event => { if (ws === socket) received(event); };
  }

  async function join(path) {
    if (!identity) {
      if (local) location.assign(onlineSite + "?track=" + track.key + "&car=" + (formula ? "formula" : "gt") + "#multiplayer");
      else location.reload();
      return;
    }
    callbacks.audio();
    available(false);
    notice("Preparing the grid…");
    try {
      if (!wasm) {
        const res = await fetch(new URL("./grid.wasm", import.meta.url), { signal: AbortSignal.timeout(10000) });
        if (!res.ok) throw Error("Physics unavailable");
        wasm = await WebAssembly.compile(await res.arrayBuffer());
      }
      if (dialog.open && !socket) await connect(path);
    } catch {
      if (dialog.open) fail("Couldn’t load the circuit. Check your connection and try again.");
    }
  }

  function ready() {
    if (room && room.phase !== "race") {
      callbacks.audio();
      send(["ready", !room.roster[room.slot].ready]);
    }
  }

  function open(course, isFormula, invite) {
    track = course;
    formula = isFormula;
    choose();
    if (invite && valid.test(invite)) {
      $("#race-code").value = invite;
      if (identity) join(invite);
    }
  }

  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    leave();
  });
  $("form").onsubmit = event => {
    event.preventDefault();
    const code = $("#race-code").value.trim().toUpperCase();
    if (!valid.test(code)) return notice("Enter the seven characters from your friend’s room.");
    join(code);
  };
  dialog.onclick = async event => {
    const id = event.target.closest("[data-room]")?.dataset.room;
    if (id === "close") leave();
    if (id === "leave") {
      disconnect();
      choose();
    }
    if (id === "host" || id === "quick") join(id + "/" + track.key + (formula ? "/formula" : "/gt"));
    if (id === "ready") ready();
    if (id === "copy") {
      try {
        await navigator.clipboard.writeText(location.origin + "/#join-" + room.code);
        notice("Invite link copied");
      } catch {
        notice("Share the code above or copy the link from your address bar.");
      }
    }
  };

  function key(code, down) {
    if (!race || !bindings[code]) return false;
    if (down && !paused) keys.add(code);
    else keys.delete(code);
    return true;
  }

  function render(now, held) {
    if (room.phase === "race" && now >= pingAt) {
      send(["ping", now]);
      pingAt = now + 2000;
    }
    if (room.phase === "race" && now - lastPacket > 1500 && !reconnectBy) {
      connection.textContent = "Waiting for connection…";
      connection.hidden = false;
      if (now - lastPacket > 4500) socket?.close();
    } else if (!reconnectBy) connection.hidden = true;
    const pressed = new Set(held.values());
    for (const code of keys) pressed.add(bindings[code]);
    const pad = Array.from(navigator.getGamepads?.() || []).find(pad => pad?.mapping === "standard");
    const [steer, pedal] = paused ? [0, -1] : controls(pressed, pad);
    const state = race.render(now, steer, pedal);
    if (state) state.paused = paused && state.phase !== "finished";
    return state;
  }

  return {
    open, leave, render, ready, key, drawResults,
    get playing() { return !!race; },
    get capture() { return race?.capture; },
    get resultId() { return "race-" + room.raceId + "-" + room.slot; },
    release() { keys.clear(); },
    pause() { paused = !paused; keys.clear(); },
    reverse() { race?.reverse(); },
  };
}
