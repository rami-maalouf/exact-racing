import { acknowledged, grid, hz } from "./grid.js";
import { recorder } from "./recording.js";
import { road } from "./roads.js";

const tickMs = 1000 / hz;
const bindings = {
  ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
  ArrowDown: "brake", KeyS: "brake", Space: "brake", ArrowUp: "gas", KeyW: "gas",
};

let compiled;
export function physics() {
  if (!compiled) {
    compiled = fetch(new URL("./grid.wasm", import.meta.url), { signal: AbortSignal.timeout(10000) })
      .then(async response => {
        if (!response.ok) throw Error("Physics unavailable");
        return WebAssembly.compile(await response.arrayBuffer());
      })
      .catch(error => {
        compiled = undefined;
        throw error;
      });
  }
  return compiled;
}

export function driverInput() {
  const keys = new Set();
  return {
    key(code, down) {
      if (!bindings[code]) return false;
      if (down) keys.add(code);
      else keys.delete(code);
      return true;
    },
    release() { keys.clear(); },
    read([x, y]) {
      const down = name => {
        for (const code of keys) if (bindings[code] === name) return true;
        return false;
      };
      const left = down("left"), right = down("right");
      return [left || right ? +right - +left : x, down("brake") ? -1 : y >= 0 && down("gas") ? 1 : y];
    },
  };
}

// the room owns the clock, contact, sector crossings and results. replay only
// the controls still in flight, using a fresh copy of its entire field.
export function session(wasm, room, send) {
  const { circuit, formula, roster, slot } = room;
  const sim = grid(wasm, road(circuit), formula, roster.length, room.model, room.ai, room.order);
  const capture = recorder();
  const pending = [];
  let frame, official, anchor, lastInput, lastSent = -Infinity;
  let seq = 0, rtt = 0, lastTick = -Infinity;

  function receive(data, now) {
    if (frame && data[0] < frame[0]) return;
    frame = data;
    sim.restore(frame);
    official = sim.state(slot, false);
    if (official.cars[0].finish < 0) {
      official.phase = "finished";
      official.retired = true;
    } else capture.sample(official);
    const seen = acknowledged(frame, slot);
    seq = Math.max(seq, seen);
    while (pending.length && pending[0].seq <= seen) pending.shift();
    // packet bursts should not speed up the cars or move them backwards.
    const origin = now - data[0] * tickMs;
    anchor = anchor == null || Math.abs(origin - anchor) > 200 ? origin
      : Math.min(origin, anchor + (origin - anchor) * 0.04);
  }

  function latency(ms) {
    rtt = rtt ? rtt * 0.8 + ms * 0.2 : ms;
  }

  function render(now, steer, pedal, paused = false) {
    if (!frame || official.phase === "finished") return official;
    const target = Math.min(frame[0] + 15, Math.round((now - anchor + Math.min(120, rtt / 2)) / tickMs));
    const tick = lastTick = Math.max(lastTick, target, frame[0]);
    const age = now - lastSent;
    // only the driver's brake can engage reverse. the room also sends
    // brake-only input when a driver loses their connection.
    const reverse = pedal < 0 && !paused;
    const changed = !lastInput || lastInput[0] !== steer || lastInput[1] !== pedal || lastInput[2] !== reverse;
    if ((changed && age > 15) || age >= 150) {
      const input = [steer, pedal, reverse];
      if (send(["drive", ++seq, ...input])) {
        lastSent = now;
        lastInput = input;
        pending.push({ tick, seq, input });
      }
    }
    sim.restore(frame);
    let at = frame[0];
    for (const op of pending) {
      if (op.tick > at) {
        sim.step(op.tick - at);
        at = op.tick;
      }
      sim.control(slot, op.seq, ...op.input);
    }
    sim.step(tick - at);
    const view = sim.state(slot);
    if (view.phase === "finished") view.phase = "racing";
    view.place = official.place;
    return view;
  }
  return { capture, receive, latency, render };
}
