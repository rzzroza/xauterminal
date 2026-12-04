import "dotenv/config";
import express from "express";
import { createServer } from "http";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { publicPlatformScript } from "./publicConfig";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { startAutoTradeWorker } from "../autoTrade";
import { ENV } from "./env";

export async function createApp(devServer?: ReturnType<typeof createServer>) {
  const app = express();
  // tRPC payloads are bounded by router schemas; keep the parser limit close to those bounds.
  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ limit: "128kb", extended: true }));
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app.get("/api/platform/config.js", (_req, res) => {
    res.set("Cache-Control", "no-store").type("application/javascript").send(publicPlatformScript());
  });
  registerOAuthRoutes(app);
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
      for (const [entryKey, entry] of rate) if (now - entry.startedAt >= 60_000) rate.delete(entryKey);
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
    await setupVite(app, devServer ?? createServer(app));
  } else {
    serveStatic(app);
  }
  return app;
}

async function startServer() {
  const server = createServer();
  const app = await createApp(server);
  server.on("request", app);

  const port = Number(process.env.PORT || "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT");
  server.on("error", error => { console.error("Server failed:", error.message); process.exit(1); });
  server.listen(port, "0.0.0.0", () => {
    console.log(`Server listening on port ${port}`);
    const persistentRuntime = process.env.AUTO_TRADE_PERSISTENT_RUNTIME === "true";
    if (ENV.autoTradeWorkerEnabled && persistentRuntime && ENV.mt5BridgeUrl) {
      console.log(`Auto-trade worker enabled; poll=${ENV.autoTradePollMs}ms`);
      startAutoTradeWorker();
    } else if (ENV.autoTradeWorkerEnabled) {
      console.warn("Auto-trade worker tidak dimulai: butuh AUTO_TRADE_PERSISTENT_RUNTIME=true dan MT5_BRIDGE_URL.");
    }
  });
}

if (process.env.VERCEL !== "1") {
  startServer().catch(error => { console.error(error); process.exit(1); });
}
