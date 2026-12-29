// `npm run admin:password` : set a new password for the owner account from this computer.
// Shows the owner's login email, asks for the new password twice (hidden), unlocks the account
// and signs it out everywhere. The password is stored hashed and is never printed.
import readline from "node:readline";
import { Writable } from "node:stream";
import { db } from "../src/core.js";
import { dropForgot, dropSessions, hashPassword, okPassword, PASSWORD_RULE } from "../src/auth.js";

const rl = readline.createInterface({ input: process.stdin, output: new Writable({ write: (_c, _e, cb) => cb() }), terminal: !!process.stdin.isTTY });
rl.on("SIGINT", () => { console.log("\nCancelled. Nothing was changed."); process.exit(1); });
const lines = rl[Symbol.asyncIterator]();
const ask = async q => { process.stdout.write(q); const r = await lines.next(); process.stdout.write("\n"); return r.value ?? ""; };

const want = (process.argv[2] || "").trim().toLowerCase();
const owners = await db.user.findMany({ where: { role: "OWNER", disabled: false, ...(want ? { email: want } : {}) }, orderBy: { id: "asc" } });
let code = 1;
if (!owners.length) console.log("No active owner account was found.");
else if (owners.length > 1) console.log(`There is more than one owner. Run it again with the email, for example:\n  npm run admin:password -- ${owners[0].email}\nOwners: ${owners.map(o => o.email).join(", ")}`);
else {
  const u = owners[0];
  console.log(`Admin email: ${u.email}\nType a new password. It stays hidden while you type. Press Ctrl+C to cancel.`);
  const a = await ask("New password: ");
  if (!okPassword(a)) console.log(`${PASSWORD_RULE} Nothing was changed.`);
  else if (a !== await ask("Type it again: ")) console.log("The two passwords don't match. Nothing was changed.");
  else {
    await db.user.update({ where: { id: u.id }, data: { passwordHash: await hashPassword(a), mustChangePassword: false, failedLogins: 0, lockedUntil: null } });
    await dropSessions(u.id); await dropForgot(u.id);
    await db.adminActivityLog.create({ data: { adminId: u.id, action: "admin.password_reset_local", entity: "user", entityId: String(u.id) } }).catch(() => {});
    console.log("Done. Sign in to the admin panel with the new password.");
    code = 0;
  }
}
rl.close(); await db.$disconnect(); process.exit(code);
