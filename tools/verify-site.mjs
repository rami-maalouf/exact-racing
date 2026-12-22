// read-only smoke test for a staged pair of workers or the public release.
// compare what a player downloads with the signed-off local build.
import assert from "node:assert/strict";
import { join } from "node:path";

const site = new URL(process.argv[2] ?? "http://127.0.0.1:8795/");
const production = site.origin === "https://race.opencitystreets.com";
assert(production || ["localhost", "127.0.0.1"].includes(site.hostname));
const build = join(import.meta.dir, "../target/web-dist");
const local = name => Bun.file(join(build, name));
const { app, files } = await local(".exact-build.json").json();
const version = await local("app.version.json").json();
assert.equal(app.id, "com.exact.racing");
assert.equal((await local("bake.json").json()).trust, "production");
assert(version.production);

async function get(path, headers) {
  const response = await fetch(new URL(path, site), { cache: "no-store", redirect: "error", headers });
  assert.equal(response.status, 200, path + " returned " + response.status);
  return response;
}

const versionResponse = await get("/app.version.json");
assert.deepEqual(await versionResponse.json(), version);
// the edge can treat a browser navigation differently from an asset request.
const entry = await get("/", { Accept: "text/html" });
assert.match(entry.headers.get("cache-control"), /no-transform/);
assert.match(entry.headers.get("content-security-policy"), /frame-ancestors 'none'/);
assert.equal(entry.headers.get("x-content-type-options"), "nosniff");
const html = await entry.text();
const marker = '<meta name="race-services" content="1">';
assert(html.includes(marker), "missing network services");
assert(html.replace(marker, "") === await local("index.html").text(), "unexpected changes to the document");

const controller = await get("/controller/", { Accept: "text/html" });
assert.match(controller.headers.get("content-type"), /^text\/html/);
assert.match(controller.headers.get("cache-control"), /no-cache/);
assert.match(controller.headers.get("cache-control"), /no-transform/);
assert.match(controller.headers.get("content-security-policy"), /frame-ancestors 'none'/);
assert.equal(controller.headers.get("referrer-policy"), "no-referrer");
assert(!controller.headers.has("set-cookie"));
assert(await controller.text() === await local("deck/phone.html").text(), "unexpected changes to the phone controller");

const assets = files.filter(({ name }) => !name.startsWith(".") && name !== "index.html");
const queue = assets.values();
async function verify() {
  for (const { name, sha256 } of queue) {
    const response = await get("/" + name);
    if (name.endsWith(".wasm")) assert.match(response.headers.get("content-type"), /^application\/wasm/);
    const digest = new Bun.CryptoHasher("sha256").update(await response.arrayBuffer()).digest("hex");
    assert.equal(digest, sha256, name + " differs from the release");
  }
}
await Promise.all(Array.from({ length: 4 }, verify));
console.log("Verified the game, phone controller, version and", assets.length, "release assets.");

const profile = await get("/api/driver");
assert.match(profile.headers.get("cache-control"), /no-store/);
const cookie = profile.headers.getSetCookie()[0];
assert.match(cookie, /HttpOnly/i);
if (production) {
  assert(cookie.startsWith("__Host-race-guest="));
  assert.match(cookie, /; Secure/i);
}
const { guest, player, signIn } = await profile.json();
assert.match(guest, /^Guest [A-F0-9]{6}$/);
assert.equal(player, null);
const headers = { Cookie: cookie.split(";")[0] };
assert.equal((await (await get("/api/driver", headers)).json()).guest, guest);
const saves = await fetch(new URL("/api/runs", site), { headers, redirect: "error" });
assert.equal(saves.status, 401);
const auth = new URL(signIn);
if (production) assert.equal(auth.origin, "https://playthe6ix.com");
else assert(["localhost", "127.0.0.1"].includes(auth.hostname));
assert.equal(auth.pathname, "/account/");
assert.equal(auth.searchParams.get("next"), "/race/");
const login = await get(auth.href);
const text = await login.text();
const settings = JSON.parse(text.match(/<script[^>]+id="account-state"[^>]*>([^<]+)<\/script>/)?.[1] ?? "null");
assert.equal(settings?.next, "/race/");
assert.equal(settings.race, site.origin);
assert(settings.email);
if (production) assert(settings.google);
console.log("Guest identity persists, account saves are private and sign-in returns to", site.origin);
