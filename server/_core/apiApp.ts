import "dotenv/config";
import express from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { registerAutomationRoutes } from "./automation";
import { installSecurityMiddleware } from "./security";
import { registerHealthRoutes } from "./health";
import { assertProductionConfig } from "./env";
import { getClientIp } from "./localAuth";

export async function createApiApp() {
  assertProductionConfig();
  const app = express();
  installSecurityMiddleware(app);
  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ limit: "128kb", extended: true }));
  registerHealthRoutes(app);
  registerAutomationRoutes(app);

  const rate = new Map<string, { startedAt: number; count: number }>();
  app.use("/api/trpc", (req, res, next) => {
    const now = Date.now();
    const key = getClientIp(req);
    const current = rate.get(key);
    if (!current || now - current.startedAt >= 60_000) {
      rate.set(key, { startedAt: now, count: 1 });
    } else {
      current.count++;
      if (current.count > 180) {
        res.setHeader(
          "Retry-After",
          String(Math.max(1, Math.ceil((current.startedAt + 60_000 - now) / 1000)))
        );
        res.status(429).json({ error: "Too many requests" });
        return;
      }
    }
    if (rate.size > 10_000) {
      for (const [entryKey, entry] of rate) {
        if (now - entry.startedAt >= 60_000) rate.delete(entryKey);
      }
    }
    next();
  });
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  return app;
}
