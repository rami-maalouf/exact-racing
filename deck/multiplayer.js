import { vehicle, vehicleId } from "./models.js";
import { circuit, circuits } from "./track.js";
import { outline } from "./venues.js";
import { levels } from "./levels.js";
import { colors, most, constructorAt, teamOf } from "./lineup.js";
import { ranking } from "./grid.js";
import { driverInput, physics, session } from "./session.js";
import { onlineSite } from "./account.js";
import { time } from "./timing.js";
import { voicePanel } from "./voice-panel.js";

export { colors };
const valid = /^[A-HJ-NP-Z2-9]{7}$/;

function table(node, lobby = false) {
  const rows = Array.from({ length: most }, (_, i) => {
    const row = document.createElement("div");
    row.innerHTML = "<b></b><strong></strong><small></small>";
    if (lobby) {
      row.dataset.row = i;
      row.insertAdjacentHTML("beforeend", '<span hidden><button data-room="up">↑</button><button data-room="down">↓</button></span>');
    }
    node.append(row);
    return row;
  });
  return (room, order, results) => {
    const count = room.roster.length;
    const editable = lobby && !room.quick && room.slot === 0 && !!room.capacity && count > 1;
    if (lobby) node.classList.toggle("editable", editable);
    // during the race keep the local driver and nearby positions in view.
    const first = order && !results ? Math.max(0, Math.min(count - 5, order.findIndex(p => p.slot === room.slot) - 2)) : 0;
    for (const [i, row] of rows.entries()) {
      const slot = order ? order[i]?.slot : room.order?.[i] ?? i;
      const driver = room.roster[slot];
      row.hidden = lobby ? i >= Math.max(4, count) : !driver || (!results && (i < first || i >= first + 5));
      if (row.hidden) continue;
      const place = order?.[i];
      const own = slot === room.slot;
      const host = !order && !room.quick && slot === 0;
      const finish = place?.finish;
      const label = !driver ? "" : finish < 0 ? "DNF" : results && driver.ready ? "Ready"
        : finish ? time(finish) : !driver.connected ? "Offline"
        : place ? (results ? "Racing" : own ? "You" : "")
        : driver.ai ? "" : driver.ready ? "Ready" : host ? "Host" : "Waiting";
      row.classList.toggle("own", own);
      row.classList.toggle("vacant", !driver);
      row.classList.toggle("prepared", !!driver?.ready);
      if (lobby) {
        const actions = row.lastElementChild;
        actions.hidden = !editable || !driver;
        if (!actions.hidden) {
          const [up, down] = actions.children;
          up.disabled = i === 0;
          down.disabled = i === count - 1;
          up.setAttribute("aria-label", "Move " + driver.name + " up");
          down.setAttribute("aria-label", "Move " + driver.name + " down");
        }
      }
      row.style.setProperty("--team", vehicleId(room) === "formula" ? constructorAt(teamOf(slot), true).base : colors[slot]);
      const content = [i + 1, driver ? driver.name + (own && (!order || results) ? " · You" : "") : "Open seat", label];
      for (let j = 0; j < content.length; j++) {
        if (row.children[j].textContent !== String(content[j])) row.children[j].textContent = content[j];
      }
    }
  };
}

// drag the grip on touch screens, leaving the name free for scrolling. a mouse can pick up the whole row.
function rearrange(list, send) {
  let drag, frame, pending;
  function move(from, to, revision, focus) {
    if (from !== to && send(["move", from, to, revision])) pending = { to, revision, focus };
  }
  function preview() {
    const { row, from, y, start, scroll, height, count } = drag;
    const bounds = list.getBoundingClientRect();
    if (y < bounds.top + 18) list.scrollTop -= 7;
    if (y > bounds.bottom - 18) list.scrollTop += 7;
    // keep the lifted row inside the grid so it cannot extend the scroll area at the bottom.
    const offset = Math.max(-from * height, Math.min((count - 1 - from) * height, y - start + list.scrollTop - scroll));
    const to = drag.to = from + Math.round(offset / height);
    for (let i = 0; i < count; i++) {
      const shift = i > from && i <= to ? -height : i < from && i >= to ? height : 0;
      list.children[i].style.transform = shift ? `translateY(${shift}px)` : "";
    }
    row.style.transform = `translateY(${offset}px)`;
  }
  function follow() {
    preview();
    frame = requestAnimationFrame(follow);
  }
  function cancel() {
    if (!drag) return;
    cancelAnimationFrame(frame);
    frame = null;
    drag.row.classList.remove("lifted");
    for (const row of list.children) row.style.transform = "";
    drag = null;
  }
  list.onpointerdown = e => {
    const row = e.target.closest(".editable > div:not(.vacant)");
    if (!row || drag || e.button !== 0 || e.target.closest("button") ||
        (e.pointerType !== "mouse" && !e.target.closest("b"))) return;
    e.preventDefault();
    list.setPointerCapture(e.pointerId);
    const from = +row.dataset.row;
    drag = { row, from, to: from, pointer: e.pointerId, start: e.clientY, y: e.clientY,
      height: row.getBoundingClientRect().height, scroll: list.scrollTop,
      count: +list.dataset.count, revision: +list.dataset.revision };
    row.classList.add("lifted");
  };
  list.onpointermove = e => {
    if (e.pointerId !== drag?.pointer) return;
    drag.y = e.clientY;
    if (!frame) follow();
  };
  list.onpointerup = e => {
    if (e.pointerId !== drag?.pointer) return;
    drag.y = e.clientY;
    preview();
    move(drag.from, drag.to, drag.revision);
    cancel();
  };
  list.onlostpointercapture = cancel;
  list.onclick = e => {
    const button = e.target.closest("button");
    if (!button) return;
    const from = +button.closest("[data-row]").dataset.row;
    move(from, from + (button.dataset.room === "up" ? -1 : 1), +list.dataset.revision, button.dataset.room);
  };
  return (room, first) => {
    if (first || +list.dataset.revision !== room.revision) cancel();
    list.dataset.revision = room.revision;
    list.dataset.count = room.roster.length;
    if (first) {
      pending = null;
      list.scrollTop = 0;
    }
    if (pending && pending.revision !== room.revision) {
      const { to, focus } = pending;
      pending = null;
      const row = list.children[to];
      if (row.hidden) return;
      row.scrollIntoView({ block: "nearest" });
      if (focus) row.querySelector(`[data-room="${focus}"]:enabled`)?.focus({ preventScroll: true });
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
      <button class="round" data-room="close" aria-label="Leave multiplayer">${icon("close")}</button>
    </div>
    <div class="join">
      <div class="license"><div>${icon("driver")}<strong></strong></div><span></span></div>
      <p></p>
      <button class="primary" data-room="quick" autofocus><span></span>${icon("arrow")}</button>
      <button class="outline" data-room="host">Create private room</button>
      <form>
        <label for="race-code">Have a room code?</label>
        <div class="pit-row">
          <input id="race-code" placeholder="Room code" maxlength="7" required spellcheck="false" autocapitalize="characters" autocomplete="off">
          <button class="primary" type="submit">Join</button>
        </div>
        <button type="button" class="outline" data-room="renew" hidden></button>
      </form>
    </div>
    <div class="lobby" hidden>
      <div class="race-options" hidden>
        <div class="room-track">
          <div class="track-shape"></div>
          <div class="track-caption"></div>
          <div class="track-choice">
            <button data-room="previous" aria-label="Previous circuit">${icon("back")}</button>
            <select aria-label="Circuit">${circuits.map(t => `<option value="${t.key}">${t.name}</option>`).join("")}</select>
            <button data-room="next" aria-label="Next circuit">${icon("arrow")}</button>
          </div>
        </div>
        <div class="opponents">
          <h3>AI drivers <button data-room="clear-ai">Clear AI</button><span></span></h3>
          ${levels.map(({ id, label, hint }) => `
            <div class="difficulty" data-level="${id}">
              <div>${label}<small>${hint}</small></div>
              <button data-room="fill" aria-label="Fill open seats with ${label} AI drivers">Fill</button>
              <div class="stepper">
                <button data-room="remove" aria-label="Remove ${label} AI driver">−</button>
                <span aria-live="polite">0</span>
                <button data-room="add" aria-label="Add ${label} AI driver">+</button>
              </div>
            </div>`).join("")}
        </div>
      </div>
      <div class="invite pit-row"><strong></strong><button data-room="copy">Copy invite</button></div>
      <div class="start-list"><h3 hidden>Starting grid <span></span></h3><div class="roster"></div></div>
      <p role="status"></p>
      <button class="primary" data-room="ready"><span>Ready</span>${icon("arrow")}</button>
      <button data-room="leave">Leave room</button>
    </div>
    <div class="pit-feedback" role="status"></div>`;
  root.append(dialog);
  const $ = s => dialog.querySelector(s);
  const notice = text => { $(".pit-feedback").textContent = text; };
  const action = id => $('[data-room="' + id + '"]');
  const lobby = table($(".roster"), true);
  const syncOrder = rearrange($(".roster"), send);
  const standings = table(root.querySelector("#order"));
  const classification = table(root.querySelector("#classification"));
  const rematch = root.querySelector('#finish [data-action="restart"]');
  const connection = root.querySelector("#connection");
  const local = !document.querySelector('meta[name="race-services"]');
  const input = driverInput();
  let track, model, socket, wasm, room, race, order, pending, paused, reconnectBy, retry;
  let pingAt = 0, lastPacket = 0, lastTable = 0;
  let preparing = false;
  const chat = window.RTCPeerConnection && window.AudioContext && window.isSecureContext
    ? voicePanel(root, icon, callbacks.voices, data => send({ type: "voice", ...data }), callbacks.pause)
    : null;

  function route(hash = "") {
    history.replaceState(history.state, "", location.pathname + location.search + hash);
  }

  function available(enabled) {
    for (const el of dialog.querySelectorAll(".join button,.join input")) el.disabled = !enabled;
  }

  function choose(message = "") {
    action("renew").hidden = true;
    dialog.classList.remove("private-room");
    $(".eyebrow").textContent = track.name + " / " + vehicle(model).label;
    $("h2").textContent = "Multiplayer";
    $(".join").hidden = false;
    $(".lobby").hidden = true;
    $(".license strong").textContent = identity?.player?.name || identity?.guest || "Local driver";
    $(".license span").textContent = identity?.player ? "#" + identity.player.number : "This device";
    $(".join p").textContent = identity
      ? "Join the next open race. The first driver sets the car and circuit for everyone."
      : local ? "Open the racing site to play with friends. You can race as a guest."
      : "Multiplayer is offline. Reconnect or return to the garage to play on this device.";
    $(".join form").hidden = action("host").hidden = !identity;
    $('[data-room="quick"] span').textContent = identity ? "Join public race" : local ? "Open online game" : "Reconnect";
    available(true);
    notice(message);
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }

  function drawSetup() {
    const host = room.slot === 0;
    const course = circuit(room.loading || room.circuit);
    const capacity = room.capacity ?? 4;
    const full = room.roster.length >= capacity;
    $(".opponents").hidden = !host;
    $(".start-list h3 span").textContent = room.roster.length + " / " + capacity;
    action("clear-ai").hidden = !room.capacity || !room.ai.length;
    $(".opponents h3 span").textContent = full ? "Grid full" : room.ai.length + " added";
    if ($(".track-shape").dataset.key !== course.key) {
      $(".track-shape").dataset.key = course.key;
      $(".track-shape").innerHTML = outline(course);
      $(".track-caption").textContent = course.country + "  /  " + (course.length / 1000).toFixed(3) + " km";
    }
    $(".track-choice select").value = course.key;
    $(".track-choice select").disabled = !host || !!room.loading;
    for (const button of dialog.querySelectorAll(".track-choice button")) {
      button.hidden = !host;
      button.disabled = !!room.loading;
    }
    for (const row of dialog.querySelectorAll(".difficulty")) {
      const count = room.ai.filter(id => id === row.dataset.level).length;
      row.querySelector("span").textContent = count;
      row.querySelector('[data-room="remove"]').disabled = count === 0;
      row.querySelector('[data-room="add"]').disabled = full;
      const fill = row.querySelector('[data-room="fill"]');
      fill.hidden = !room.capacity;
      fill.disabled = full;
    }
  }

  function drawLobby(first = false) {
    const setup = !room.quick && !!room.ai;
    dialog.classList.toggle("private-room", setup);
    $(".race-options").hidden = $(".start-list h3").hidden = !setup;
    $(".join").hidden = true;
    $(".lobby").hidden = false;
    $(".eyebrow").textContent = (setup ? "Private room / 2 laps" : circuit(room.circuit).name) + " / " + vehicle(vehicleId(room)).label;
    $("h2").textContent = room.quick ? "Public race" : setup ? "Race setup" : "Private room";
    if (setup) drawSetup();
    if (first) {
      // keep the optional invite below the ready button in public races.
      $(".lobby").insertBefore($(".invite"), room.quick ? null : $(".start-list"));
    }
    $(".invite strong").textContent = room.code;
    lobby(room);
    syncOrder(room, first);
    const ready = room.roster[room.slot].ready;
    const loading = preparing || room.loading;
    action("ready").disabled = !!loading;
    $('[data-room="ready"] span').textContent = loading ? "Loading circuit…" : ready ? "Cancel ready" : "Ready to race";
    let hint = "The lights start when everyone is ready.";
    if (room.quick && room.roster.length < 2) {
      hint = ready ? "You’re ready. Waiting for another driver to join and ready up."
        : "Waiting for another driver. You can ready up now.";
    } else if (room.roster.length < 2) hint = "Invite a friend or add an AI driver to race.";
    else if (setup && room.slot !== 0) hint = "The host sets the circuit and AI drivers. Everyone must be ready to start.";
    else if (setup && room.capacity) hint = "Drag to reorder. All drivers must be ready.";
    $(".lobby p").textContent = hint;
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
    if (socket?.readyState !== WebSocket.OPEN || socket.bufferedAmount > (message.type === "voice" ? 131072 : 4096)) return false;
    socket.send(JSON.stringify(message));
    return true;
  }

  function disconnect() {
    clearTimeout(pending);
    clearTimeout(retry);
    chat?.disconnect(true);
    send(["leave"]);
    socket?.close();
    socket = room = race = order = null;
    paused = false;
    reconnectBy = 0;
    connection.hidden = true;
    root.classList.remove("in-race");
    input.release();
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

  function accountChanged() {
    leave();
    callbacks.accountChanged();
  }

  function update(info) {
    const me = info.roster[info.slot];
    if (me.number !== (identity.player?.number ?? null)) return accountChanged();
    clearTimeout(pending);
    reconnectBy = 0;
    connection.hidden = true;
    const first = !room || info.round !== room.round;
    room = info;
    route("#join-" + info.code);
    if (room.phase === "lobby") {
      // a suspended tab can return after the last seat was released.
      if (race) {
        race = order = null;
        root.classList.remove("in-race");
        input.release();
        callbacks.garage();
        dialog.showModal();
      }
      if (first) {
        notice("");
        dialog.scrollTop = 0;
      }
      drawLobby(first);
      return;
    }
    if (first) {
      chat?.close();
      dialog.close();
      document.activeElement?.blur();
      root.classList.add("in-race");
      order = null;
      paused = false;
      lastTable = pingAt = 0;
      input.release();
      race = session(wasm, room, send);
      callbacks.start(room);
    }
    drawResults();
  }

  function received(data) {
    const now = performance.now();
    lastPacket = now;
    if (data.type) {
      if (data.type === "room") update(data);
      if (data.type === "road-error") notice("Couldn’t change circuit. Try again.");
      if (data.type === "pong") race?.latency(now - data.sent);
      return;
    }
    const frame = new Float32Array(data);
    race.receive(frame, now);
    order = ranking(frame);
    if (room.phase === "results" || order.some(p => p.slot === room.slot && p.finish)) drawResults();
    if (now - lastTable >= 140 || !lastTable) {
      standings(room, order);
      lastTable = now;
    }
  }

  function lost(code, path) {
    clearTimeout(pending);
    chat?.disconnect(false);
    if (room?.quick && (code === 4000 || code === 4004)) {
      return fail("This public race has closed. Join another public race to try again.");
    }
    if (!room && path.startsWith("quick/")) return fail("Couldn’t join a public race. Check your connection and try again.");
    const invite = room?.code || path;
    if (valid.test(invite)) $("#race-code").value = invite;
    if ((code === 4000 || code === 4004) && valid.test(invite)) {
      fail("Couldn’t join this room. Check the code or renew it to start a fresh private race.");
      const renew = action("renew");
      renew.textContent = "Renew room " + invite;
      renew.dataset.code = invite;
      renew.hidden = false;
      renew.focus();
      dialog.scrollTop = dialog.scrollHeight;
      return;
    }
    if (code === 4001) return accountChanged();
    if (race && !reconnectBy) reconnectBy = performance.now() + 12500;
    if (race && performance.now() < reconnectBy) {
      connection.textContent = "Reconnecting to race…";
      connection.hidden = false;
      retry = setTimeout(() => connect(room.code), 900);
      return;
    }
    fail(race ? "Lost connection. Press Join to try returning to the race."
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
      lost(undefined, path);
    }, race ? 3500 : 10000);
    ws.onclose = event => { if (ws === socket) lost(event.code, path); };
    // an invite may load a different car and circuit. hold the first snapshot behind
    // the room announcement so a returning driver also gets the right chassis.
    let prepared, course;
    ws.onmessage = event => {
      if (ws !== socket) return;
      const data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
      if (data.type === "voice") return chat?.packet(data);
      if (data.type === "room" && course !== data.circuit) {
        clearTimeout(pending);
        course = data.circuit;
        preparing = true;
        const task = prepared = callbacks.prepare(vehicleId(data), course);
        task.then(() => {
          if (ws !== socket || task !== prepared) return;
          preparing = false;
          if (room?.phase === "lobby") drawLobby();
        }, () => {
          if (ws === socket && task === prepared) fail("Couldn’t load the room’s car or circuit. Check your connection and try again.");
        });
      }
      if (data.phase === "lobby" || data.type === "road-error") return received(data);
      prepared.then(() => {
        if (ws === socket) received(data);
      }, () => {});
    };
  }

  async function join(path) {
    if (!identity) {
      if (local) location.assign(onlineSite + "?track=" + track.key + "&car=" + model + "#multiplayer");
      else location.reload();
      return;
    }
    callbacks.audio();
    available(false);
    notice("Preparing the grid…");
    try {
      wasm = await physics();
      if (dialog.open && !socket) await connect(path);
    } catch {
      if (dialog.open) fail("Couldn’t load the circuit. Check your connection and try again.");
    }
  }

  function ready() {
    if (room && room.phase !== "race") {
      callbacks.audio();
      send(["ready", !room.roster[room.slot].ready, room.revision]);
    }
  }

  function open(course, car, invite) {
    track = course;
    model = car;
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
  $("#race-code").oninput = () => {
    action("renew").hidden = true;
    notice("");
  };
  $("form").onsubmit = event => {
    event.preventDefault();
    const code = $("#race-code").value.trim().toUpperCase();
    if (!valid.test(code)) return notice("Enter the seven characters from your friend’s room.");
    join(code);
  };
  $(".track-choice select").onchange = event => send(["circuit", event.target.value]);
  dialog.onclick = async event => {
    const button = event.target.closest("[data-room]");
    const id = button?.dataset.room;
    if (id === "fill") send(["ai", button.closest(".difficulty").dataset.level, "fill"]);
    if (id === "clear-ai") send(["clear-ai"]);
    if (id === "add" || id === "remove") send(["ai", button.closest(".difficulty").dataset.level, id === "add" ? 1 : -1]);
    if (id === "previous" || id === "next") {
      const index = circuits.indexOf(circuit(room.circuit));
      send(["circuit", circuits.at((index + (id === "next" ? 1 : -1)) % circuits.length).key]);
    }
    if (id === "close") leave();
    if (id === "leave") {
      disconnect();
      choose();
    }
    if (id === "host" || id === "quick") join(id + "/" + track.key + "/" + model);
    if (id === "renew") join("renew/" + button.dataset.code + "/" + track.key + "/" + model);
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
    return !!race && input.key(code, down && !paused);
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
    const [steer, pedal] = paused ? [0, -1] : input.read(held);
    const state = race.render(now, steer, pedal, paused);
    if (state) state.paused = paused && state.phase !== "finished";
    return state;
  }

  return {
    open, leave, render, ready, key, drawResults,
    get playing() { return !!race; },
    get quick() { return !!room?.quick; },
    get capture() { return race?.capture; },
    get resultId() { return "race-" + room.raceId + "-" + room.slot; },
    release: input.release,
    pause() { paused = !paused; input.release(); },
  };
}
