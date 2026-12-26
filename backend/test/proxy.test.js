// The visitor's address behind cPanel (Apache / LiteSpeed hand requests over on a private socket, which has no address).
import assert from "node:assert/strict";
import http from "node:http";
import { test } from "node:test";
import express from "express";
import { listenOn, trustProxy } from "../src/hosting.js";

const ask = async (env, target, xff) => {
  const app = express(); app.set("trust proxy", trustProxy(env)); app.get("/", (q, r) => r.json({ ip: q.ip ?? null, secure: q.secure }));
  const s = app.listen(target); await new Promise(r => s.once("listening", r));
  const opt = typeof target === "string" ? { socketPath: target } : { host: "127.0.0.1", port: s.address().port };
  try { return await new Promise((ok, no) => http.get({ ...opt, agent: false, headers: { "x-forwarded-for": xff, "x-forwarded-proto": "https" } }, r => { let b = ""; r.on("data", d => b += d).on("end", () => ok(JSON.parse(b))); }).on("error", no)); }
  finally { s.close(); }
};
let k = 0; const sock = () => { const n = `papyron-${process.pid}-${++k}`; return process.platform === "win32" ? `\\\\.\\pipe\\${n}` : `/tmp/${n}.sock`; };

test("private socket: the address added by the web server is used, not one the visitor typed", async () =>
  assert.deepEqual(await ask({}, sock(), "6.6.6.6, 203.0.113.9"), { ip: "203.0.113.9", secure: true }));
test("local web server: the same", async () => assert.equal((await ask({}, 0, "6.6.6.6, 203.0.113.9")).ip, "203.0.113.9"));
test("behind Cloudflare the visitor's own address is used only when CLOUDFLARE=1", async () => {
  assert.equal((await ask({ CLOUDFLARE: "1" }, sock(), "203.0.113.9, 104.16.0.5")).ip, "203.0.113.9");
  assert.equal((await ask({}, sock(), "203.0.113.9, 104.16.0.5")).ip, "104.16.0.5");
});
test("the port may be a number, a socket path or missing", () => {
  assert.deepEqual(listenOn({ PORT: "4310" }), [4310, "127.0.0.1"]); assert.deepEqual(listenOn({}), [4310, "127.0.0.1"]);
  assert.deepEqual(listenOn({ PORT: "8080", HOST: "0.0.0.0" }), [8080, "0.0.0.0"]); assert.deepEqual(listenOn({ PORT: "/tmp/app.sock" }), ["/tmp/app.sock"]);
});
