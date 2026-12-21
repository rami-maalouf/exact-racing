// only the browser device is simulated. the host polls it normally.
export async function connectGamepad(page) {
  // exercise the host's actual stick dead zone, trigger mapping and disconnect.
  await page.addInitScript(() => {
    const device = {
      index: 0,
      mapping: "standard",
      connected: true,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })),
    };
    Object.defineProperty(navigator, "getGamepads", { value: () => (device.connected ? [device] : []) });
    window.samplePad = ([x, pressure, connected = true]) => {
      device.connected = connected;
      device.axes[0] = x;
      device.buttons[6] = { value: Math.max(0, -pressure), pressed: pressure < 0 };
      device.buttons[7] = { value: Math.max(0, pressure), pressed: pressure > 0 };
    };
  });
  return (...sample) => page.evaluate((sample) => window.samplePad(sample), sample);
}
