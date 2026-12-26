// Start file for cPanel → Setup Node.js App ("Application startup file": app.cjs).
// cPanel loads this with require(), which can't start the shop's own files directly, so it hands over to them.
const { existsSync } = require("node:fs"), path = require("node:path");
process.chdir(__dirname);
/* settings come from cPanel's "Environment variables"; a private .env beside this file fills in the rest */
if (existsSync(path.join(__dirname, ".env"))) process.loadEnvFile(path.join(__dirname, ".env"));
import("./src/server.js").catch(e => { console.error("The shop could not start:", e); process.exit(1); });
