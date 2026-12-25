// a full machine shows few pictures, and it can stop a check for seconds while the race goes on. then a key comes late, and a
// driver who sees nothing leaves the road. so the race waits for the check: `window.hold(ms)` in the page lets it go on for
// so long and then stands until the next call. from the first call on, the clock of the page takes small steps: from one picture to
// the next it moves `step` milliseconds at most.
export async function patient(page, step = 34) {
  await page.addInitScript((step) => {
    const { requestAnimationFrame: ask, cancelAnimationFrame: cancel } = window;
    const clock = performance.now.bind(performance);
    const asked = new Map();
    let last = 0,
      lost = 0,
      shown = Infinity,
      until = Infinity;
    performance.now = () => Math.min(clock() - lost, shown + step);
    window.hold = (ms = 0) => {
      shown = Math.min(shown, performance.now());
      until = performance.now() + ms;
    };
    window.requestAnimationFrame = (draw) => {
      const id = ++last;
      const show = (now) => {
        if (performance.now() >= until) return asked.set(id, ask(show));
        if (shown < Infinity) {
          lost = Math.max(lost, now - shown - step);
          shown = now - lost;
        }
        asked.delete(id);
        draw(now - lost);
      };
      asked.set(id, ask(show));
      return id;
    };
    window.cancelAnimationFrame = (id) => {
      cancel(asked.get(id));
      asked.delete(id);
    };
  }, step);
  // the race goes on.
  return () => page.evaluate(() => window.hold(Infinity));
}
