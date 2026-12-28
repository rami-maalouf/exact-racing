import { constructors, constructorAt, selectTeam } from "./lineup.js";
import { roadCars, vehicle } from "./models.js";

export const carChoices = `
  <div class="switch vehicle-choice" role="group" aria-label="Car">
    <button data-action="formula">Formula<small></small></button>
    <button data-action="gt">Road<small></small></button>
    <button data-action="models" aria-haspopup="dialog" aria-controls="road-cars">
      <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path d="M1 1h8v8H1zM11 1h8v8h-8zM1 11h8v8H1zM11 11h8v8h-8z"/>
      </svg>Change car
    </button>
  </div>`;

// each sheet has four cars across, in catalogue order.
function photo(sheet, i, count) {
  const rows = Math.ceil(count / 4);
  const x = (i % 4) * 100 / 3, y = Math.floor(i / 4) * 100 / Math.max(1, rows - 1);
  return `<i class="photo ${sheet}" aria-hidden="true" style="background-size:400% ${rows * 100}%;background-position:${x}% ${y}%"></i>`;
}

function roadTiles(cars, sheet) {
  return cars.map(({ id, label }, i) => `
    <button data-action="pick-${id}">
      ${photo(sheet, i, cars.length)}
      <span>${label}</span>
    </button>`).join("");
}

export function carPicker(root, options, prepare, changed) {
  const dialog = document.createElement("dialog");
  dialog.id = "road-cars";
  dialog.setAttribute("aria-labelledby", "cars-heading");
  const stock = roadCars.filter((car) => car.city);
  const cast = document.documentElement.hasAttribute("data-offline") ? [] : roadCars.filter((car) => !car.city);
  dialog.innerHTML = `
    <header>
      <h2 id="cars-heading">Choose car</h2>
      <span class="pace" hidden>Equal performance <b>·</b> ${vehicle("gt3").top} km/h</span>
      <button data-action="cancel-car" aria-label="Close car selection">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
      </button>
    </header>
    <div class="classes" role="group" aria-label="Car class">
      <button data-action="show-formula" aria-controls="formula-list">Formula <small>${constructors.length} teams</small></button>
      <button data-action="show-road" aria-controls="road-list">Road <small>${stock.length + cast.length} cars</small></button>
    </div>
    <div class="car-list" id="formula-list" aria-label="Formula teams" role="group">
      ${constructors.map((team, i) => `
        <button data-action="team-${i}" style="--paint:${team.base}">
          ${photo("formula", i, constructors.length)}
          <span><i aria-hidden="true" data-badge="${team.name}" style="--row:${team.row}"></i>${team.name}
            <small>${team.numbers.join(" / ")}</small></span>
        </button>`).join("")}
    </div>
    <div class="car-list" id="road-list" aria-label="Road cars" role="group" hidden>
      ${roadTiles(stock, "road")}
      ${roadTiles(cast, "guests")}
    </div>
    <p role="status" hidden></p>`;
  root.append(dialog);
  const choice = root.querySelector(".vehicle-choice");
  const formula = choice.querySelector('[data-action="formula"]');
  const gt = choice.querySelector('[data-action="gt"]');
  const notice = dialog.querySelector("p");
  const lists = [...dialog.querySelectorAll(".car-list")];
  const tabs = [...dialog.querySelectorAll(".classes button")];
  let road = "gt3";
  let pending;

  function refresh() {
    if (!options.formula && options.model !== "vector") road = options.model;
    const team = constructorAt(0);
    formula.querySelector("small").textContent = team.name;
    gt.querySelector("small").textContent = vehicle(road).short;
    gt.title = vehicle(road).label;
    const active = options.formula ? "team-" + team.row : "pick-" + road;
    for (const tile of dialog.querySelectorAll(".car-list button"))
      tile.setAttribute("aria-pressed", tile.dataset.action === active);
  }
  function showClass(isFormula) {
    const index = isFormula ? 0 : 1;
    dialog.querySelector(".pace").hidden = isFormula;
    for (const [i, list] of lists.entries()) {
      tabs[i].setAttribute("aria-pressed", i === index);
      list.hidden = i !== index;
    }
    const list = lists[index];
    const selected = list.querySelector('[aria-pressed="true"]') ?? list.firstElementChild;
    list.scrollTop = 0;
    if (selected.getBoundingClientRect().bottom > list.getBoundingClientRect().bottom) {
      selected.scrollIntoView({ block: "center" });
    }
    return selected;
  }
  function open(isFormula = options.formula) {
    refresh();
    dialog.showModal();
    showClass(isFormula).focus({ preventScroll: true });
  }
  pickerKeys(dialog, lists, tabs);
  function status(message) {
    notice.hidden = !message;
    notice.textContent = message;
    choice.setAttribute("aria-busy", String(!!pending));
    changed();
  }
  function cancel() {
    pending = null;
    status("");
  }
  dialog.addEventListener("close", cancel);
  dismissOnBackdrop(dialog);
  async function choose(id, team) {
    const token = (pending = {});
    status("Loading " + vehicle(id).label + "…");
    try {
      await prepare(id);
    } catch {
      if (token !== pending) return;
      pending = null;
      if (!dialog.open) open(id === "formula");
      status("Couldn’t load " + vehicle(id).label + ". Try again.");
      return;
    }
    if (token !== pending) return;
    options.model = id;
    const url = new URL(location.href);
    if (team) {
      selectTeam(team);
      url.searchParams.set("team", team.name);
    }
    url.searchParams.set("car", id);
    if (!document.documentElement.hasAttribute("data-offline")) history.replaceState(history.state, "", url);
    cancel();
    if (dialog.open) dialog.close();
  }
  function act(action) {
    if (action === "models") {
      if (pending) cancel();
      open();
    } else if (action === "cancel-car") dialog.close();
    else if (action === "show-formula" || action === "show-road") {
      cancel();
      showClass(action === "show-formula");
    } else if (action.startsWith("team-")) choose("formula", constructors[Number(action.slice(5))]);
    else if (action === "formula") choose("formula");
    else if (action === "gt") {
      if (pending || road !== options.model) choose(road);
    } else if (action.startsWith("pick-")) choose(action.slice(5));
    else return false;
    return true;
  }
  refresh();
  return {
    act,
    refresh,
    cancel,
    get loading() {
      return !!pending;
    },
  };
}

export function pickerKeys(dialog, lists, tabs = []) {
  // the grid reflows with the viewport. measure its actual column count for arrow navigation.
  dialog.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    const tab = tabs.indexOf(event.target);
    if (tab >= 0 && event.key !== "ArrowUp") {
      event.preventDefault();
      if (event.key === "ArrowDown") lists.find(list => !list.hidden).firstElementChild.focus();
      else {
        tabs[1 - tab].focus();
        tabs[1 - tab].click();
      }
      return;
    }
    const tile = event.target.closest("button");
    if (!tile || !lists.includes(tile.parentElement)) return;
    const grid = tile.parentElement;
    const columns = getComputedStyle(grid).gridTemplateColumns.split(" ").length;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key];
    event.preventDefault();
    const i = [...grid.children].indexOf(tile);
    if (i + step < 0) tabs[lists.indexOf(grid)]?.focus();
    else grid.children[i + step]?.focus();
  });
}

export function dismissOnBackdrop(dialog) {
  dialog.addEventListener("click", (e) => {
    if (e.target !== dialog) return;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    if (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom) dialog.close();
  });
}
