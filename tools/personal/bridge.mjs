import { createServer } from "node:http";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { serveStatic, compressionCache } from "../../.exact/checkout/host/web/serve.mjs";
import { unpack, maxRunBytes } from "../../deck/archive.js";
import { playback } from "../../deck/recording.js";

const site = "https://race.opencitystreets.com";
const directory = resolve(import.meta.dir, "../../target/web-dist");

export function account(api, handle, number) {
  async function check() {
    const response = await api.get(site + "/api/driver", { maxRedirects: 0 });
    let driver;
    try {
      driver = response.ok() && (await response.json()).player;
    } finally {
      await response.dispose();
    }
    if (driver?.username?.toLowerCase() !== handle.toLowerCase() || driver.number !== number)
      throw Error("Sign in with the expected username and driver number.");
  }

  async function runs(id, data) {
    const headers = { Origin: site, "X-Driver-Number": String(number) };
    if (data) headers["Content-Type"] = "application/octet-stream";
    const response = await api.fetch(site + "/api/runs" + (id ? "/" + id : ""), {
      method: data ? "PUT" : "GET", headers, data, maxRedirects: 0,
    });
    try {
      if (!response.ok()) throw Error("Race backup returned HTTP " + response.status());
      return await response.body();
    } finally {
      await response.dispose();
    }
  }

  return { check, runs };
}

export function bridge({ port, key, backupPath, getAccount }) {
  const host = "localhost:" + port;
  const compression = compressionCache();
  let saved = false;
  return createServer(async (req, res) => {
    const reply = (status, data, type = "text/plain") => {
      res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store",
        "Content-Security-Policy": "default-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
        "Referrer-Policy": "no-referrer", "Cross-Origin-Resource-Policy": "same-origin" });
      res.end(data);
    };
    try {
      if (![host, "127.0.0.1:" + port].includes(req.headers.host)) return reply(403);
      if (!req.url.startsWith("/_personal/"))
        return await serveStatic(directory, req, res, { host: "127.0.0.1", port }, compression);
      if (req.headers.host !== host) return reply(403);
      if (req.method === "GET" && req.url === "/_personal/")
        return reply(200, readFileSync(import.meta.dir + "/index.html"), "text/html; charset=utf-8");
      if (req.method === "GET" && req.url === "/_personal/sync.js")
        return reply(200, readFileSync(import.meta.dir + "/sync.js"), "text/javascript");
      if (req.method !== "POST" || req.headers.origin !== "http://" + host ||
          !key || req.headers.authorization !== "Bearer " + key) return reply(403);

      const path = req.url.slice("/_personal/".length);
      const read = async limit => {
        const chunks = [];
        let bytes = 0;
        for await (const chunk of req) {
          bytes += chunk.length;
          if (bytes > limit) throw Error("File too large.");
          chunks.push(chunk);
        }
        return Buffer.concat(chunks);
      };
      if (path === "snapshot") {
        if (saved) return reply(204);
        const data = await read(512 * 1024 * 1024);
        if (!data.toString("ascii", 0, 14).startsWith("EXACT-RACES/1\n")) return reply(400);
        writeFileSync(backupPath, data, { mode: 0o600, flag: "wx" });
        console.log("Saved initial local backup (" + data.length + " bytes).");
        saved = true;
        return reply(204);
      }
      const remote = getAccount();
      if (!remote || !saved) return reply(503, "Waiting for driver sign-in.");
      if (path === "list") {
        await remote.check();
        return reply(200, await remote.runs(), "application/json");
      }
      const match = /^(read|add)\/([a-zA-Z0-9:_.-]{1,96})$/.exec(path);
      if (!match || [".", ".."].includes(match[2])) return reply(404);
      const [, action, id] = match;
      if (action === "read") return reply(200, await remote.runs(id), "application/octet-stream");
      const data = await read(maxRunBytes);
      const { run, frames } = unpack(Uint8Array.from(data).buffer);
      if (run.id !== id || (run.model && !["formula", "vector"].includes(run.model))) return reply(400);
      if (frames) playback(run, frames);
      await remote.check();
      await remote.runs(id, data);
      if (!data.equals(await remote.runs(id))) return reply(409, "Replay differs. Both copies kept.");
      console.log("Verified upload", run.circuit, run.model, run.time);
      return reply(204);
    } catch (error) {
      if (res.headersSent) return res.destroy();
      const message = /^(Sign in with|Race backup returned|File too large)/.test(error.message)
        ? error.message : "Sync paused. Check your connection and race files.";
      reply(502, message);
    }
  });
}
