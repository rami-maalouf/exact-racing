// the garage opens before the simulation has started. a check that reads the state of the race waits for the first one.
export const started = (page) =>
  page.waitForFunction(() => document.querySelector("[data-testid=race-state]")?.textContent, null, { timeout: 35000 });
