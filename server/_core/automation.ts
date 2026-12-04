import { timingSafeEqual } from "node:crypto";
import type { Express } from "express";
import { ENV } from "./env";
import { tickAutoTrade } from "../direct/service";

function safeEqual(left: string, right: string) {
  const a = Buffer.from(left, "utf8");
  const b = Buffer.from(right, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Scheduler entry point for direct auto-trade. A GitHub Actions cron (or any
 * scheduler) calls this every few minutes with AUTOMATION_SECRET, so no
 * persistent worker or VPS is required.
 */
export function registerAutomationRoutes(app: Express) {
  app.post("/api/automation/direct-tick", async (req, res) => {
    const secret = ENV.automationSecret;
    if (!secret) {
      res.status(503).json({ ok: false, error: "AUTOMATION_SECRET is not configured" });
      return;
    }
    const provided = req.header("x-automation-secret") ?? "";
    if (!safeEqual(provided, secret)) {
      res.status(401).json({ ok: false, error: "unauthorized" });
      return;
    }
    try {
      const result = await tickAutoTrade();
      res.json({ ok: true, at: new Date().toISOString(), ...result });
    } catch (error) {
      res.status(500).json({
        ok: false,
        error: error instanceof Error ? error.message : "tick failed",
      });
    }
  });
}
