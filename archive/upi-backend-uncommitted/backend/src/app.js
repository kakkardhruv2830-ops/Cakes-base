/* Builds the Express app. Kept apart from server.js so the tests can start it on any port
   with an in-memory database. */
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { adminAuth, cors, HttpError, sameSite, securityHeaders } from "./http.js";
import { adminRoutes } from "./routes/admin.js";
import { publicRoutes } from "./routes/public.js";
import { orderRoutes } from "./routes/orders.js";
import { accountRoutes } from "./routes/account.js";
import { makeUpi } from "./upi.js";

export function createApp({ db, config, notifier, upi, log = console, fetchImpl = fetch }) {
  upi ||= makeUpi(config.upi);
  const app = express();
  app.disable("x-powered-by");
  if (config.trustProxy) app.set("trust proxy", /^\d+$/.test(config.trustProxy) ? +config.trustProxy : config.trustProxy);
  app.use(securityHeaders);

  const api = express.Router();
  api.use(cors(config.corsOrigins));
  api.use(sameSite(config.corsOrigins));
  api.use(publicRoutes({ db, config, notifier, log }));
  api.use(accountRoutes({ db, config, notifier, log, fetchImpl }));
  api.use(orderRoutes({ db, config, notifier, upi, log }));
  api.use("/admin", adminAuth(config.adminToken), adminRoutes({ db, config, notifier }));
  api.use((req, res, next) => next(new HttpError(404, "No such API route.")));
  app.use("/api", api);

  /* optional: the built website from the same server, so /api is same-origin in production */
  if (config.serveFrontend && fs.existsSync(path.join(config.frontendDist, "index.html"))) {
    app.use(express.static(config.frontendDist, { index: "index.html", maxAge: "1h" }));
  }

  app.use((err, req, res, next) => {   // eslint-disable-line no-unused-vars
    const status = err.status || (err.type === "entity.parse.failed" ? 400 : err.type === "entity.too.large" ? 413 : 500);
    const ours = err instanceof HttpError;   /* thrown on purpose: its message is safe to show */
    if (status >= 500 && !ours) log.error?.(err);
    const message = ours ? err.message : status >= 500 ? "Something went wrong on our side. Please call us instead." :
      err.type === "entity.parse.failed" ? "The request was not valid JSON." : err.message;
    res.status(status).json({ error: message, ...(err.extra || {}) });
  });
  return app;
}
