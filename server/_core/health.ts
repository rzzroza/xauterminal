import type { Express } from "express";
import { checkDatabase } from "../db";
import { productionConfigIssues } from "./env";

export function registerHealthRoutes(app: Express) {
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.get("/api/ready", async (_req, res) => {
    const configIssues = productionConfigIssues();
    if (configIssues.length > 0) {
      res.status(503).json({ status: "not_ready", reason: "configuration" });
      return;
    }
    try {
      const databaseReady = await checkDatabase();
      if (!databaseReady) {
        res.status(503).json({ status: "not_ready", reason: "database" });
        return;
      }
      res.json({ status: "ready" });
    } catch {
      res.status(503).json({ status: "not_ready", reason: "database" });
    }
  });
}
