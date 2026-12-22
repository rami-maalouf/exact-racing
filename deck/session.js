import { acknowledged, grid, hz } from "./grid.js";
import { recorder } from "./recording.js";

const tickMs = 1000 / hz;
const clamp = value => Math.max(-1, Math.min(1, value));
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
    read(held) {
      const pressed = new Set(held.values());
      for (const code of keys) pressed.add(bindings[code]);
      const pad = Array.from(navigator.getGamepads?.() || []).find(pad => pad?.mapping === "standard");
      return controls(pressed, pad);
    },
  };
}

export function controls(keys, pad) {
  const [x, y] = pad?.axes ?? [0, 0];
  const radius = Math.hypot(x, y);
  const stick = radius <= 0.15 ? 0 : x / radius * Math.min(1, (radius - 0.15) / 0.85);
  const trigger = i => pad?.buttons[i]?.value || 0;
  const steer = keys.has("left") || keys.has("right")
    ? Number(keys.has("right")) - Number(keys.has("left")) : stick;
  const pedal = keys.has("brake") ? -1 : keys.has("gas") ? 1 : trigger(7) - trigger(6);
  return [clamp(steer), clamp(pedal)];
}

// the room owns the clock, contact, sector crossings and results. replay only
// the controls still in flight, using a fresh copy of its entire field.
export function session(wasm, room, send) {
  const { circuit, formula, roster, slot } = room;
  const sim = grid(wasm, circuit, formula, roster.length);
  const capture = recorder();
  const pending = [];
  let frame, official, anchor, lastInput, lastSent = -Infinity;
  let seq = 0, reverse = false, rtt = 0, lastTick = -Infinity;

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
    if (!seq) reverse = official.cars[0].gear === 0;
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

  function render(now, steer, pedal) {
    if (!frame || official.phase === "finished") return official;
    const target = Math.min(frame[0] + 15, Math.round((now - anchor + Math.min(120, rtt / 2)) / tickMs));
    const tick = lastTick = Math.max(lastTick, target, frame[0]);
    const age = now - lastSent;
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
  return { capture, receive, latency, render, reverse() { reverse = !reverse; } };
}
