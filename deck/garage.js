import { roadCars, vehicle } from "./models.js";

export const carChoices = `
  <div class="switch vehicle-choice" role="group" aria-label="Car">
    <button data-action="formula">Formula</button>
    <button data-action="gt"></button>
    <button data-action="models" aria-label="Choose road car" aria-haspopup="dialog">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
    </button>
  </div>`;

export function carPicker(root, options, prepare, changed) {
  const dialog = document.createElement("dialog");
  dialog.id = "road-cars";
  dialog.setAttribute("aria-labelledby", "cars-heading");
  const stock = roadCars.filter((car) => car.city);
  const cast = roadCars.filter((car) => !car.city);
  const row = ({ id, label, mass, frontDrive, top, gears }) => `
      <button data-action="pick-${id}">
        <span>${label}<small>${frontDrive ? "AWD" : "RWD"} · ${gears.length}-speed · ${mass} kg</small></span>
        <b>${top}<small>km/h</small></b>
      </button>`;
  dialog.innerHTML = `
    <header><h2 id="cars-heading">Cars</h2>
      <button data-action="cancel-car" aria-label="Close car selection">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
      </button>
    </header>
    <div class="car-list">
      <h3>Road cars</h3>
      ${stock.map(row).join("")}
      <h3>Pixar Cars</h3>
      ${cast.map(row).join("")}
    </div>
    <p role="status" hidden></p>`;
  root.append(dialog);
  const choice = root.querySelector(".vehicle-choice");
  const gt = choice.querySelector('[data-action="gt"]');
  const notice = dialog.querySelector("p");
  let road = options.formula ? "gt3" : options.model;
  let pending;
  function refresh() {
    if (!options.formula && options.model !== "vector") road = options.model;
    const { short, label } = vehicle(road);
    gt.textContent = short;
    gt.title = label;
    gt.setAttribute("aria-label", label);
    for (const car of roadCars) {
      dialog
        .querySelector('[data-action="pick-' + car.id + '"]')
        .setAttribute("aria-pressed", car.id === road);
    }
  }
  function open() {
    refresh();
    dialog.showModal();
    dialog.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
  }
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
  dialog.addEventListener("click", (e) => {
    if (e.target !== dialog) return;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    if (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom) dialog.close();
  });
  async function choose(id) {
    const token = (pending = {});
    status("Loading " + vehicle(id).label + "…");
    try {
      await prepare(id);
    } catch {
      if (token !== pending) return;
      pending = null;
      if (!dialog.open) open();
      status("Couldn’t load " + vehicle(id).label + ". Check your connection and try again.");
      return;
    }
    if (token !== pending) return;
    options.model = id;
    const url = new URL(location.href);
    url.searchParams.set("car", id);
    history.replaceState(history.state, "", url);
    cancel();
    if (dialog.open) dialog.close();
  }
  function act(action) {
    if (action === "models") open();
    else if (action === "cancel-car") dialog.close();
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
