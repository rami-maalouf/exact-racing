// what a driver sees after a crash, in the gravel or after a spin: a short note with the way back.
const notes = { off: "Off the track", spin: "Spun around", crash: "Crash" };

export const rescue = `<div id="rescue" role="status" hidden><span></span>
  <button data-action="rewind"><kbd></kbd>Rewind</button>
  <button data-action="restart"><kbd>Shift R</kbd>Restart</button></div>`;

export function rescueNote(root) {
  const box = root.querySelector("#rescue"), note = box.querySelector("span"), key = box.querySelector("kbd");
  let shown;
  // pad: the name of the controller while it drives the car.
  return (state, enabled, pad) => {
    const text = !enabled || state.online ? "" : state.rewinding ? "Rewinding" : notes[state.trouble] ?? "";
    const next = [text, state.rewinding, pad].join();
    if (next === shown) return;
    shown = next;
    box.hidden = !text;
    if (!text) return;
    note.textContent = text;
    key.textContent = !pad ? "R" : pad === "PlayStation" ? "Circle" : "B";
    box.classList.toggle("rolling", !!state.rewinding);
    box.classList.toggle("by-pad", !!pad);
  };
}
