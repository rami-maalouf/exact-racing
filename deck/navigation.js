// only gameplay choices travel to a second screen. never expose an account,
// saved races, private invite links, text fields or the pairing panel.
const remoteChoices = new Set([
  "tracks", "previous-track", "next-track", "close-tracks", "configure", "close-setup", "done",
  "assist-standard", "assist-sport", "assist-off", "show-formula", "show-road",
  "formula", "gt", "models", "cancel-car", "race", "trial", "fewer-laps", "more-laps", "fewer-cars", "more-cars", "start-ahead", "start-behind", "rivals-rookie", "rivals-club", "rivals-pro", "rivals-elite", "next-rivals", "online", "launch", "watch", "ghost",
  "camera", "line", "audio", "aids", "live", "rewinds", "recover", "pause", "restart", "menu",
]);
const remoteLobby = new Set(["quick", "host", "ready", "close", "leave", "previous", "next", "add", "remove", "fill", "clear-ai"]);

function allowed(button) {
  const { action, room } = button.dataset;
  return remoteChoices.has(action) || action?.startsWith("venue-") || action?.startsWith("team-") || action?.startsWith("pick-") || remoteLobby.has(room);
}

// a pad has no list to open, so each press of select takes the next entry of a filter.
function step(list) {
  if (list.length < 2) return;
  list.selectedIndex = (list.selectedIndex + 1) % list.length;
  list.dispatchEvent(new Event("change", { bubbles: true }));
}
const visible = el => !el.disabled && el.getClientRects().length > 0;
function move(current, buttons, direction) {
  // use actual positions, so d-pad navigation follows the responsive layout.
  const rows = [];
  for (const button of buttons) {
    const rect = button.getBoundingClientRect();
    const y = rect.top + rect.height / 2;
    let row = rows.find(row => Math.abs(row.y - y) < 15);
    if (!row) rows.push(row = { y, entries: [] });
    row.entries.push({ button, left: rect.left, right: rect.right, x: rect.left + rect.width / 2 });
  }
  rows.sort((a, b) => a.y - b.y);
  const r = rows.findIndex(row => row.entries.some(entry => entry.button === current));
  if (r < 0) return current;
  const entries = rows[r].entries.sort((a, b) => a.x - b.x);
  const c = entries.findIndex(entry => entry.button === current);
  if (direction === "left" || direction === "right") {
    const i = (c + (direction === "left" ? -1 : 1) + entries.length) % entries.length;
    return entries[i].button;
  }
  // stay in the column while it goes on in this direction. the circuits stand beside the settings at other heights.
  const from = entries[c];
  const ahead = direction === "up" ? rows.slice(0, r).reverse() : rows.slice(r + 1);
  const column = row => row.entries.some(entry => entry.left < from.right && from.left < entry.right);
  const next = ahead.find(column) || ahead[0] || rows.at(direction === "up" ? -1 : 0);
  const distance = entry => Math.abs(entry.x - from.x);
  const nearest = next.entries.sort((a, b) => distance(a) - distance(b))[0].button;
  // land on start when entering the launch row. left and right reach watch.
  const launch = nearest.closest(".launch-row");
  if (launch) return launch.querySelector(".primary");
  // come into a switch at the choice that is on, so that one press of select never changes it.
  const group = nearest.closest(".switch");
  if (!group || group.contains(current)) return nearest;
  return buttons.find(button => group.contains(button) && button.getAttribute("aria-pressed") === "true") || nearest;
}

export function navigation(root) {
  let selected, scope, controller, screen;
  function mark(button) {
    if (selected === button) return;
    selected?.removeAttribute("data-pad-focus");
    selected = button;
    if (button) {
      button.setAttribute("data-pad-focus", "");
      button.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }
  function clear() {
    mark(null);
    controller = null;
  }
  root.addEventListener("pointerdown", clear);
  window.addEventListener("keydown", clear);
  function visibleMenu() {
    // the lap screen opens over the history that called it.
    return [...root.querySelectorAll("dialog[open]")].at(-1) || root.querySelector("#garage:not([hidden]), #pause:not([hidden]), #finish:not([hidden])");
  }
  function choices(remote) {
    return [...scope.querySelectorAll("button, dialog select")].filter(b => (!remote || allowed(b)) && visible(b));
  }
  function focus(remote) {
    const page = visibleMenu();
    const next = page?.querySelector(".lobby:not([hidden]),#replay:not([hidden])");
    if (scope !== page || screen !== next) {
      clear();
      scope = page;
      screen = next;
    }
    if (remote && selected && !allowed(selected)) return;
    controller = remote;
    if (!scope) return;
    if (scope.id === "multiplayer" && scope.querySelector(screen ? '[data-room="ready"]:disabled' : '[data-room="quick"]:disabled')) {
      mark(null);
      return;
    }
    if (selected && selected.isConnected && visible(selected)) return selected;
    const buttons = choices(remote);
    const primary = buttons.find(b => b.matches('[data-room="ready"], [data-room="quick"], .primary, [data-log="toggle"]'));
    mark(primary || buttons.find(b => b.getAttribute("aria-pressed") === "true") || buttons[0]);
    return selected;
  }
  function label() {
    // let a local pad keep its place, including on private screens. a
    // paired phone can take over only when that selection is safe to share.
    const button = focus(true);
    if (!button && scope?.id === "multiplayer") return "Connecting…";
    return button?.getAttribute("aria-label") || button?.textContent.trim().replace(/\s+/g, " ").slice(0, 48);
  }
  function act(action, remote = false) {
    const button = focus(remote);
    if (!scope || (remote && (!button || !allowed(button)))) return;
    if (action === "back" || action === "start") {
      if (scope.tagName === "DIALOG") {
        if (scope.dispatchEvent(new Event("cancel", { cancelable: true }))) scope.close();
      } else if (scope.id === "pause") scope.querySelector('[data-action="pause"]').click();
      else if (action === "back" && scope.id === "finish") scope.querySelector('[data-action="menu"]').click();
      else if (action === "start") scope.querySelector(".primary")?.click();
      else mark(scope.querySelector(".primary"));
    } else if (button && action === "select") {
      if (!visible(button)) return;
      if (button.tagName === "SELECT") step(button);
      else button.click();
    } else if (button && ["up", "down", "left", "right"].includes(action)) {
      mark(move(button, choices(remote), action));
    }
  }
  return { act, clear, label, focus, refresh() { if (controller === false) focus(false); } };
}
