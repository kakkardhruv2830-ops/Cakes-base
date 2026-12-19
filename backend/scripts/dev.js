// Development server (`npm run dev`): restarts src/server.js when a file in src/ really changes.
// `node --watch` (and --watch-path) also restarts when anything touches node_modules, for example an
// antivirus scan, and the shop is unreachable during each restart. Several saves count as one restart.
import { spawn } from "node:child_process";
import { statSync, watch } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, ".."), src = path.join(root, "src");
let child = null, timer = null, restarting = false, started = Date.now();

function start() {
  started = Date.now(); restarting = false;
  child = spawn(process.execPath, ["--env-file=.env", "src/server.js"], { cwd: root, stdio: "inherit" });
  child.on("exit", code => { child = null; if (restarting) start(); else console.log(`Server stopped (${code}). It starts again when a file in src/ is saved.`); });
}
watch(src, { recursive: true }, (_e, file) => {
  if (!file || !/\.(js|json)$/.test(file)) return;
  try { if (statSync(path.join(src, file)).mtimeMs < started) return; } catch { return; }   /* only read or scanned, not saved */
  clearTimeout(timer);
  timer = setTimeout(() => { console.log(`${file} changed: restarting`); if (child) { restarting = true; child.kill(); } else start(); }, 400);
});
const stop = () => { restarting = false; child?.kill(); process.exit(0); };
process.on("SIGINT", stop); process.on("SIGTERM", stop);
start();
