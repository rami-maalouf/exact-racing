import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium } from "../../.exact/checkout/node_modules/playwright-core/index.mjs";
import { account, bridge } from "./bridge.mjs";

export function start(port = 8794) {
  const dir = join(homedir(), ".exact-racing-private");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const key = crypto.randomUUID();
  const backupPath = join(dir, Date.now() + ".races");
  let remote;
  const server = bridge({ port, key, backupPath, getAccount: () => remote });
  server.listen(port, "127.0.0.1", () => {
    const link = join(dir, "pair.txt");
    writeFileSync(link, "http://localhost:" + port + "/_personal/#" + key, { mode: 0o600 });
    console.log("Open the URL in " + link + " in the local game's browser. Keep this link private.");
    console.log("Initial backup path", backupPath);
  });
  return async (api, name, number) => {
    const next = account(api, name, number);
    await next.check();
    remote = next;
    console.log("Connected to @" + name + " #" + number);
  };
}

if (import.meta.main) {
  const [, , name, number] = process.argv;
  if (!/^[a-zA-Z0-9_]{3,16}$/.test(name ?? "") || !/^[1-9]\d*$/.test(number ?? ""))
    throw Error("Usage: bun tools/personal/start.mjs USERNAME DRIVER_NUMBER");
  const connect = start();
  const browser = await chromium.launch({ channel: "chromium", headless: false });
  const page = await browser.newPage();
  await page.goto("https://playthe6ix.com/account/?next=%2Frace%2F");
  await page.waitForURL("https://race.opencitystreets.com/**", { timeout: 0 });
  await connect(page.request, name, Number(number));
  browser.on("disconnected", () => process.exit(0));
}
