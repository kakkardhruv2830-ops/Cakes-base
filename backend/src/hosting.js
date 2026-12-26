// What differs between hosts: where the app listens and whose word is taken for the visitor's address.
import proxyaddr from "proxy-addr";

const CLOUDFLARE = "173.245.48.0/20 103.21.244.0/22 103.22.200.0/22 103.31.4.0/22 141.101.64.0/18 108.162.192.0/18 190.93.240.0/20 188.114.96.0/20 197.234.240.0/22 198.41.128.0/17 162.158.0.0/15 104.16.0.0/13 104.24.0.0/14 172.64.0.0/13 131.0.72.0/22 2400:cb00::/32 2606:4700::/32 2803:f800::/32 2405:b500::/32 2405:8100::/32 2a06:98c0::/29 2c0f:f248::/32".split(" ");
/* Trusted to name the visitor's address: this machine (the Vite proxy; Apache or LiteSpeed on cPanel, which use a private socket
   without any address); on Render its private network and Cloudflare; elsewhere Cloudflare only with CLOUDFLARE=1. */
export function trustProxy(env = process.env) {
  const known = proxyaddr.compile(env.RENDER ? ["loopback", "linklocal", "uniquelocal", ...CLOUDFLARE] : env.CLOUDFLARE === "1" ? ["loopback", ...CLOUDFLARE] : ["loopback"]);
  return (addr, i) => (addr ? known(addr, i) : i === 0);
}
/* PORT is a number, or a socket path on some cPanel servers */
export const listenOn = (env = process.env) => (env.PORT && !/^\d+$/.test(env.PORT) ? [env.PORT] : [+(env.PORT || 4310), env.HOST || "127.0.0.1"]);
