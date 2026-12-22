import assert from "node:assert/strict";
import { resolve } from "node:path";

const local = (address) => /^http:\/\/(127\.0\.0\.1|localhost):\d+\//.test(address);
const mail = resolve(process.env.RACE_MAIL || "../toronto-drive/hosting/race/.build/local/hosting/.wrangler/tmp");
const inbox = () => new Set(new Bun.Glob("email/**/email-text/*.txt").scanSync({ cwd: mail, absolute: true }));

export async function signIn(page, handle, shot = () => {}) {
  assert(local(page.url()));
  await page.click('[data-action="account"]');
  const signIn = await page.evaluate(async () => (await (await fetch("/api/driver")).json()).signIn);
  assert(local(signIn));
  await page.click('[data-profile=signin]');
  await page.waitForURL(signIn);
  assert(local(page.url()));
  await page.waitForSelector("#address");
  await shot(page, "sign-in");
  const before = inbox();
  await page.fill("#address", handle + "@example.invalid");
  const [delivery] = await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === "/api/auth/email-otp/send-verification-otp"),
    page.click("#signin button"),
  ]);
  assert(delivery.ok(), delivery.status() === 429
    ? "Local test mail quota reached. Allow the local limit to reset or start a fresh fixture with RACE_STORE."
    : "Local test mail failed with HTTP " + delivery.status());
  await page.waitForSelector("#otp");
  let code;
  for (let i = 0; i < 40 && !code; i++) {
    for (const file of inbox()) {
      if (!before.has(file)) code = (await Bun.file(file).text()).match(/Your code is (\d{6})/)?.[1];
    }
    if (!code) await page.waitForTimeout(100);
  }
  assert(code, "No local test message");
  await page.fill("#otp", code);
  await page.click("#verify button");
  await page.waitForSelector("#account[open]");
}
