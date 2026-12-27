import { wheelLink, wheelEndpoint } from "./wheel-link.js";

const normal = [
  ["Left stick", "Left stick", "Steer"],
  ["RT / LT", "R2 / L2", "Gas / brake"],
  ["Right stick", "Right stick", "Look around"],
  ["LB", "L1", "Hold to look back"],
  ["RB", "R1", "Change camera"],
  ["Y", "Triangle", "Reverse when stopped"],
  ["X", "Square", "Racing line"],
  ["B", "Circle", "Rewind the race"],
  ["Menu", "Options", "Pause / resume"],
  ["D-pad", "D-pad", "Move in menus"],
  ["A / B", "Cross / Circle", "Select / back"],
];

const manual = normal.map((row) =>
  row[2] === "Hold to look back" ? ["RB / LB", "R1 / L1", "Gear up / down"]
    : row[2] === "Change camera" ? ["D-pad", "D-pad", "Up: camera, down: look back"] : row);

function key(layout, xbox, playstation) {
  return layout === "Xbox" || xbox === playstation ? xbox : layout === "PlayStation" ? playstation : xbox + " · " + playstation;
}

export function controllerPanel(root, icon, touch, notify, onPhone) {
  const dialog = document.createElement("dialog");
  dialog.id = "controllers";
  dialog.className = "pit";
  dialog.setAttribute("aria-labelledby", "controls-title");
  dialog.innerHTML = `
    <div class="pit-head">
      <div><div class="eyebrow">Driver setup</div><h2 id="controls-title">Controls</h2></div>
      <button class="round" data-close aria-label="Close controls" autofocus>${icon("close")}</button>
    </div>
    <div class="switch" role="group" aria-label="Control settings">
      <button data-tab="gamepad">Gamepad</button><button data-tab="touch">Touch</button><button data-tab="phone">Phone</button>
    </div>
    <div data-page="gamepad">
      <strong id="pad-name" role="status"></strong>
      <p id="pad-help"></p>
      <div id="pad-meters" hidden>
        <div>Brake<i></i></div><div>Steering<i></i></div><div>Gas<i></i></div>
      </div>
      <div class="pad-guide"></div>
      <button class="outline" id="rumble" aria-pressed="true" hidden></button>
    </div>
    <div data-page="touch" hidden>
      <strong>Drive on this screen</strong>
      <div id="steering-modes" role="group" aria-label="Steering">
        <button data-steering="analog">Analog<span>Two thumbs</span></button>
        <button data-steering="buttons">Buttons<span>Tap to steer</span></button>
        <button data-steering="wheel">Wheel<span>Drag to steer</span></button>
        <button data-steering="tilt">Tilt<span>Turn phone</span></button>
      </div>
      <p id="motion-note" role="status"></p>
      <div class="pad-guide" id="analog-guide">
        <div><b>Left thumb</b>Slide left or right to steer.</div>
        <div><b>Right thumb</b>Slide up for gas, down to brake.</div>
        <div><b>Coast or straighten</b>Return to your starting point or lift.</div>
      </div>
      <div class="pad-guide" id="touch-guide">
        <div><b>Drag on the left</b>Steer</div>
        <div><b>Drag on the right</b>Look around</div>
        <div><b>Slide between pedals</b>Gas / brake</div>
      </div>
      <small id="touch-tip"></small>
    </div>
    <div data-page="phone" hidden>
      <strong id="pair-title" role="status"></strong>
      <p id="pair-help"></p>
      <div id="pair-code" hidden>
        <img width="188" height="188" alt="Scan to use your phone as a controller">
        <div>Or open<br><span></span><br>and enter<b></b><small>Valid for 2 minutes</small></div>
      </div>
      <button class="primary" id="accept-phone" hidden>Connect phone ${icon("arrow")}</button>
      <button class="outline" id="pair-button" hidden></button>
    </div>`;
  root.append(dialog);
  const $ = s => dialog.querySelector(s);
  const status = root.querySelector('#garage [data-action="controls"]');
  const keyboard = root.querySelector("#garage .keys");
  const shortcutsAtRest = keyboard.innerHTML;
  const meters = [...dialog.querySelectorAll("#pad-meters i")];
  let name, issue, haptics, shifting, pairing = false, connected = false, request;
  let rumble = true;
  try {
    rumble = localStorage.getItem("exact-racing:rumble") !== "off";
  } catch {}

  function badge() {
    const device = connected ? "Phone" : name;
    status.toggleAttribute("data-linked", !!device);
    const title = (device ? device + " connected. " : "") + "Controls (K)";
    status.title = title;
    status.setAttribute("aria-label", title);
    status.querySelector("span").textContent = device || "Controls";
    const shortcuts = connected ? [["Phone", "Controller connected"], ["K", "Controls"]]
      : [["D-pad", "Move"], [key(name, "A", "Cross"), "Select"], [key(name, "B", "Circle"), "Back"],
        [key(name, "RT / LT", "R2 / L2"), "Pedals"], ["K", "Controls"]];
    keyboard.innerHTML = device ? shortcuts.map(([k, action]) => `<span><kbd>${k}</kbd> ${action}</span>`).join("") : shortcutsAtRest;
  }

  function padInfo(pad, gears) {
    if (gears !== shifting || pad.name !== name || pad.issue !== issue || !!pad.haptics !== haptics) {
      if (name && !pad.name) notify(name + " disconnected");
      else if (pad.name && !dialog.open) notify(pad.name + " connected");
      name = pad.name;
      issue = pad.issue;
      shifting = gears;
      haptics = !!pad.haptics;
      badge();
      $("#pad-name").textContent = name ? name + " connected" : "PlayStation or Xbox";
      $("#pad-help").textContent = issue || (name ? "Move the sticks and squeeze the triggers to test your controls."
        : "Connect with USB or Bluetooth in device settings, then press a button with the game in front.");
      $(".pad-guide").innerHTML = (gears ? manual : normal).map(([a, b, hint]) => `<div><b>${key(name, a, b)}</b>${hint}</div>`).join("");
      $("#rumble").hidden = !haptics;
      $("#pad-meters").hidden = !name;
    }
    if (!dialog.open || !name || $('[data-page="gamepad"]').hidden) return;
    for (const [i, value] of [pad.brake, pad.x, pad.gas].entries()) {
      meters[i].style.transform = "scaleX(" + value + ")";
    }
  }

  function showRumble() {
    $("#rumble").setAttribute("aria-pressed", rumble);
    $("#rumble").textContent = "Vibration " + (rumble ? "on" : "off");
  }
  $("#rumble").onclick = () => {
    rumble = !rumble;
    try { localStorage.setItem("exact-racing:rumble", rumble ? "on" : "off"); } catch {}
    showRumble();
  };
  showRumble();

  function mode(value, text) {
    $("#analog-guide").hidden = value !== "analog";
    $("#touch-guide").hidden = value === "analog";
    $("#touch-tip").textContent = value === "analog"
      ? "Start anywhere on each side. Slide farther to turn harder or press the pedal more."
      : "For Tilt, hold your phone steady and allow motion access.";
    for (const b of dialog.querySelectorAll("button[data-steering]"))
      b.setAttribute("aria-pressed", value === b.dataset.steering);
    $("#motion-note").textContent = text || (value === "tilt" ? "Tap the wheel to recenter or drag it to return to touch." : "");
  }
  for (const b of dialog.querySelectorAll("button[data-steering]")) {
    b.onclick = () => touch.choose(b.dataset.steering);
  }
  mode(touch.mode);

  function message(title, help, button) {
    $("#pair-title").textContent = title;
    $("#pair-help").textContent = help;
    $("#pair-button").hidden = !button;
    $("#pair-button").textContent = button || "";
    $("#accept-phone").hidden = true;
    $("#pair-code").hidden = true;
    $("#pair-code img").removeAttribute("src");
    $("#pair-code b").textContent = "";
  }

  function stop(title = "Phone disconnected") {
    link.close();
    if (connected) notify(title);
    pairing = connected = false;
    request = null;
    onPhone(null);
    badge();
    message(title, "Create a fresh code to connect a phone.", "New code");
  }

  const link = wheelLink(msg => {
    if (msg.type === "input" && connected) return onPhone(msg);
    if (msg.type === "invite") {
      message("Use your phone as a wheel", "Scan with your phone’s camera. Keep this window open until you connect.");
      $("#pair-code").hidden = false;
      $("#pair-code img").src = msg.qr;
      $("#pair-code b").textContent = msg.code.slice(0, 3) + " " + msg.code.slice(3);
      $("#pair-code span").textContent = new URL(msg.url).host + "/controller/";
    } else if (msg.type === "confirm") {
      request = msg.pin;
      message("Match " + request, "Only connect if you see this number on your phone.", "Decline");
      $("#accept-phone").hidden = false;
    } else if (msg.type === "connected") {
      pairing = false;
      connected = true;
      request = null;
      message("Phone connected", "Use your phone to drive, look around and navigate race menus.", "Disconnect phone");
      badge();
      dialog.close();
      notify("Phone connected");
    } else if (msg.type === "expired") stop("Code expired");
    else if (msg.type === "offline" || msg.type === "disconnected") stop(connected ? "Phone disconnected" : "Couldn’t connect");
  });

  function pair() {
    if (connected || pairing) return;
    pairing = true;
    message("Creating code…", "Keep this window open.");
    link.open(wheelEndpoint("host"));
  }
  $("#accept-phone").onclick = () => {
    if (request) link.send({ type: "accept", pin: request });
  };
  $("#pair-button").onclick = () => connected || pairing ? stop() : pair();
  function tab(id) {
    for (const page of dialog.querySelectorAll("[data-page]")) page.hidden = page.dataset.page !== id;
    for (const b of dialog.querySelectorAll("[data-tab]")) b.setAttribute("aria-pressed", b.dataset.tab === id);
    if (id === "phone") pair();
    else if (pairing) stop();
  }
  for (const b of dialog.querySelectorAll("[data-tab]")) b.onclick = () => tab(b.dataset.tab);
  $("[data-close]").onclick = () => dialog.close();
  dialog.onclose = () => { if (pairing) stop(); };
  function toggle() {
    if (dialog.open) return dialog.close();
    tab(connected ? "phone" : name || !matchMedia("(pointer: coarse)").matches ? "gamepad" : "touch");
    dialog.showModal();
    dialog.scrollTop = 0;
  }

  return { toggle, padInfo, mode, send: link.send,
    get connected() { return connected; }, get rumble() { return rumble; }, get open() { return dialog.open; } };
}
