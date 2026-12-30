// A local stand-in for the mail service: catches every email a test site sends. No real email leaves the computer.
import http from "node:http";

export async function mailbox() {
  const mails = [];
  const srv = http.createServer(async (req, res) => {
    let body = ""; for await (const c of req) body += c;
    if (req.url.startsWith("/send")) mails.push(body);
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(req.url.startsWith("/send") ? { id: "m-" + mails.length } : { access_token: "t", expires_in: 3600 }));
  });
  await new Promise(r => srv.listen(0, "127.0.0.1", r));
  const at = `http://127.0.0.1:${srv.address().port}`;
  const js = `const f=globalThis.fetch;globalThis.fetch=(u,o)=>{const h=String(u?.url||u);return h.startsWith("https://oauth2.googleapis.com/")?f("${at}/token",o):h.startsWith("https://gmail.googleapis.com/")?f("${at}/send",o):f(u,o)}`;
  const to = addr => mails.filter(m => new RegExp(`^To: .*${addr.replace(/[.+]/g, "\\$&")}`, "mi").test(m));
  return { mails, to, wait: async (addr, n = 1) => { for (let i = 0; i < 100 && to(addr).length < n; i++) await new Promise(r => setTimeout(r, 50)); return to(addr); },
    env: { MAIL_OFF: "", GMAIL_CLIENT_ID: "id", GMAIL_CLIENT_SECRET: "s", GMAIL_REFRESH_TOKEN: "r", MAIL_FROM: "shop@example.test", NODE_OPTIONS: `--import "data:text/javascript;base64,${Buffer.from(js).toString("base64")}"` },
    stop: () => { srv.closeAllConnections(); srv.close(); } };
}
