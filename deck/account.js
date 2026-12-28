import { backup, restore } from "./sync.js";

export const onlineSite = "https://race.opencitystreets.com/";

export function accountPanel(root, icon, identity, book, guest, refresh) {
  const dialog = document.createElement("dialog");
  dialog.id = "account";
  dialog.className = "pit";
  dialog.setAttribute("aria-labelledby", "account-title");
  const player = identity?.player;
  const toggle = root.querySelector('[data-action="account"]');
  dialog.innerHTML = `
    <div class="pit-head">
      <div><div class="eyebrow">Open City Streets</div><h2 id="account-title">Driver profile</h2></div>
      <button class="round" data-profile="close" autofocus aria-label="Close profile">${icon("close")}</button>
    </div>
    <div class="license">
      <div>${icon("driver")}<strong></strong></div>
      <span></span>
    </div>
    <div class="visitor">
      <p></p>
      <button class="primary" data-profile="signin"><span></span>${icon("arrow")}</button>
    </div>
    <div class="member">
      <form>
        <label for="handle">Username</label>
        <div class="pit-row">
          <input id="handle" required minlength="3" maxlength="16" pattern="[A-Za-z0-9_]{3,16}" placeholder="Your name" spellcheck="false" autocapitalize="none" autocomplete="off">
          <button class="primary" type="submit">Claim</button>
        </div>
        <small>3 to 16 letters, numbers or underscores. Shared across all games.</small>
      </form>
      <button data-profile="rename">Change username</button>
      <div class="pit-row sync-info"><span></span><button data-profile="sync">Sync now</button></div>
      <button data-profile="merge"></button>
    </div>
    <div class="pit-feedback" role="status"></div>
    <details>
      <summary>Move races between devices</summary>
      <p>Download a file with your results and replays. Import it here or on another device. Existing races are kept.</p>
      <div class="pit-row">
        <button data-profile="export">${icon("download")}Save file</button>
        <button data-profile="import">Import file</button>
        <input hidden type="file" accept=".races" aria-label="Race backup">
      </div>
    </details>
    <div class="pit-row pit-foot">
      <a href="https://playthe6ix.com/privacy#racing" target="_blank" rel="noreferrer">Privacy</a>
      <a href="${new URL("credits.txt", import.meta.url)}" target="_blank" rel="noreferrer">Credits</a>
      <button data-profile="logout">Sign out of racing</button>
    </div>`;
  root.append(dialog);
  const $ = selector => dialog.querySelector(selector);
  const action = id => $('[data-profile="' + id + '"]');
  const file = $('[type="file"]');
  const notice = message => { $(".pit-feedback").textContent = message; };
  const local = !document.querySelector('meta[name="race-services"]');
  $(".visitor").hidden = !!player;
  $(".member").hidden = !player;
  action("logout").hidden = !player;
  $(".visitor p").textContent = identity
    ? "Race online as a guest. Sign in to reserve your username and back up results and replays. You can bring your guest races with you."
    : local ? "This local game saves races in this browser. Save a file below, then import it on the racing site to take your history online."
    : "The account service is offline. You can still race and save on this device.";
  $(".visitor button span").textContent = identity ? "Sign in or sign up" : local ? "Open online game" : "Reconnect";
  function draw() {
    const name = player?.username ? "@" + player.username : player?.name || identity?.guest || "Local driver";
    $(".license strong").textContent = name;
    $(".license span").textContent = player ? "#" + String(player.number).padStart(4, "0") : "This device";
    const label = player ? name : local ? "Profile" : "Sign in";
    toggle.title = player ? name : "Driver profile";
    toggle.querySelector("span").textContent = label;
    toggle.setAttribute("aria-label", "Driver profile · " + label);
    toggle.classList.toggle("member-active", !!player);
    action("export").disabled = !book.runs.length;
    if (!player) return;
    $(".sync-info span").textContent = book.message;
    const ids = new Set(book.runs.map(run => run.id));
    const left = guest.runs.filter(run => !ids.has(run.id)).length;
    action("merge").hidden = left === 0;
    action("merge").textContent = "Add " + left + " guest " + (left === 1 ? "race" : "races") + " from this device";
  }
  function edit(enabled) {
    $("form").hidden = !enabled;
    action("rename").hidden = enabled;
    $("#handle").value = player?.username || "";
    $('button[type="submit"]').textContent = player?.username ? "Save" : "Claim";
  }
  function open(message = "") {
    edit(!player?.username);
    draw();
    notice(message);
    $("details").open = local;
    dialog.showModal();
  }
  async function task(button, work) {
    if (button.disabled) return;
    button.disabled = true;
    notice("Working…");
    try {
      notice(await work());
      refresh();
    } catch {
      notice("Couldn’t complete that action. Check your connection or file and try again.");
    } finally {
      button.disabled = false;
      draw();
    }
  }
  $("form").onsubmit = (e) => {
    e.preventDefault();
    task($('button[type="submit"]'), async () => {
      const r = await fetch("/api/username", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: $("#handle").value, number: player.number }),
      });
      if (r.status === 401) return "Your session ended. Reload to sign in.";
      if (r.status === 429) return "Too many changes. Try again in a minute.";
      if (r.status === 409) return "That username is unavailable. Try another name.";
      if (!r.ok) return "Couldn’t save that username. Try again.";
      Object.assign(player, (await r.json()).player);
      edit(false);
      return "Username saved across Open City Streets.";
    });
  };
  dialog.onclick = (event) => {
    const button = event.target.closest("[data-profile]");
    if (!button) return;
    switch (button.dataset.profile) {
      case "close":
        dialog.close();
        break;
      case "signin":
        if (identity) location.assign(identity.signIn);
        else if (local) location.assign(onlineSite);
        else location.reload();
        break;
      case "rename":
        edit(true);
        $("#handle").select();
        break;
      case "sync":
        task(button, async () => { await book.sync(); return ""; });
        break;
      case "merge":
        task(button, async () => { await book.merge(guest); return "Guest races added to your history."; });
        break;
      case "logout":
        task(button, async () => {
          const r = await fetch("/api/sign-out", { method: "POST" });
          if (!r.ok) throw Error();
          location.reload();
          return "Signed out";
        });
        break;
      case "export":
        task(button, async () => {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(await backup(book));
          a.download = "open-grand-prix.races";
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 10000);
          return "Backup file ready";
        });
        break;
      case "import":
        file.value = "";
        file.click();
        break;
    }
  };
  file.onchange = () => {
    const selected = file.files[0];
    if (!selected) return;
    task(action("import"), async () => {
      const count = await restore(book, selected);
      return count ? "Imported " + count + (count === 1 ? " race." : " races.") : "All races are already here.";
    });
  };
  draw();
  return { open, draw };
}
