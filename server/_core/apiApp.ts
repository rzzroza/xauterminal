import "dotenv/config";
import express from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { publicPlatformScript } from "./publicConfig";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { registerAutomationRoutes } from "./automation";
import { installSecurityMiddleware } from "./security";
import { registerHealthRoutes } from "./health";

export async function createApiApp() {
  // Keep serverless public routes available when platform services are
  // misconfigured. /api/ready reports production issues, while persistent
  // server startup still fails closed in start.ts.
  const app = express();
  installSecurityMiddleware(app);
  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ limit: "128kb", extended: true }));
  registerHealthRoutes(app);
  app.get("/api/platform/config.js", (_req, res) => {
    res
      .set("Cache-Control", "no-store")
      .type("application/javascript")
      .send(publicPlatformScript());
  });
  registerOAuthRoutes(app);
  registerAutomationRoutes(app);

  const rate = new Map<string, { startedAt: number; count: number }>();
  app.use("/api/trpc", (req, res, next) => {
    const now = Date.now();
    const key = req.ip || req.socket.remoteAddress || "unknown";
    const current = rate.get(key);
    if (!current || now - current.startedAt >= 60_000) {
      rate.set(key, { startedAt: now, count: 1 });
    } else {
      current.count++;
      if (current.count > 180) {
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
