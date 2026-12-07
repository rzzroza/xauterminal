import "dotenv/config";
import express from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { publicPlatformScript } from "./publicConfig";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic } from "./static";
import { registerAutomationRoutes } from "./automation";
import { installSecurityMiddleware } from "./security";
import { registerHealthRoutes } from "./health";
import { getClientIp } from "./localAuth";

export async function createApp(devServer?: import("http").Server) {
  const app = express();
  installSecurityMiddleware(app);
  // tRPC payloads are bounded by router schemas; keep the parser limit close to those bounds.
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
      for (const [entryKey, entry] of rate)
        if (now - entry.startedAt >= 60_000) rate.delete(entryKey);
    }
    next();
  });
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    // The dev HMR server needs the HTTP server; the server entrypoint supplies it.
    // Serverless production functions use the already-built static fallback below.
    if (!devServer) throw new Error("Development app requires an HTTP server.");
    const { setupVite } = await import("./vite");
    await setupVite(app, devServer);
  } else {
    serveStatic(app);
  }
  return app;
}
