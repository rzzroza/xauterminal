import { createHmac, timingSafeEqual } from "node:crypto";
import type { Express } from "express";
import { ENV } from "./env";
import { tickAutoTrade } from "../direct/service";

const MAX_CLOCK_SKEW_MS = 5 * 60_000;
const MIN_REQUEST_INTERVAL_MS = 30_000;
let inFlight = false;
let lastAcceptedAt = 0;
const seenSignatures = new Map<string, number>();

function safeEqual(left: string, right: string) {
  const a = Buffer.from(left, "utf8");
  const b = Buffer.from(right, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

function signatureFor(secret: string, timestamp: string, body: string) {
  return createHmac("sha256", secret)
    .update(`${timestamp}.${body}`, "utf8")
    .digest("hex");
}

/** Accept both Unix seconds (10 digits) and Unix milliseconds (13 digits). */
export function automationTimestampMs(timestamp: string): number {
  if (!/^\d{10,13}$/.test(timestamp)) return NaN;
  const value = Number(timestamp);
  return timestamp.length <= 10 ? value * 1000 : value;
}

function pruneReplayCache(now: number) {
  for (const [signature, expiresAt] of seenSignatures) {
    if (expiresAt <= now) seenSignatures.delete(signature);
  }
}

/** Scheduler entry point. Requests must be fresh HMAC-signed messages. */
export function registerAutomationRoutes(app: Express) {
  app.post("/api/automation/direct-tick", async (req, res) => {
    const secret = ENV.automationSecret;
    if (!secret) {
      res.status(503).json({ ok: false, error: "automation unavailable" });
      return;
    }

    const now = Date.now();
    pruneReplayCache(now);
    const timestamp = req.header("x-automation-timestamp") ?? "";
    const providedSignature = req.header("x-automation-signature") ?? "";
    const timestampMs = automationTimestampMs(timestamp);
    const body = JSON.stringify(req.body ?? {});
    const expectedSignature = signatureFor(secret, timestamp, body);

    if (
      !Number.isFinite(timestampMs) ||
      Math.abs(now - timestampMs) > MAX_CLOCK_SKEW_MS ||
      !safeEqual(providedSignature, expectedSignature) ||
      seenSignatures.has(providedSignature)
    ) {
      res.status(401).json({ ok: false, error: "unauthorized" });
      return;
    }
    if (now - lastAcceptedAt < MIN_REQUEST_INTERVAL_MS || inFlight) {
      res.status(429).json({ ok: false, error: "tick sedang dibatasi" });
      return;
    }

    seenSignatures.set(providedSignature, now + MAX_CLOCK_SKEW_MS);
    lastAcceptedAt = now;
    inFlight = true;
    try {
      const result = await tickAutoTrade();
      res.json({ ok: true, at: new Date().toISOString(), ...result });
    } catch (error) {
      const details = error as { code?: unknown; name?: unknown } | null;
      // Keep the public response generic, but leave an actionable, non-secret
      // diagnostic in platform logs for scheduled jobs that only report 500.
      console.error("[Automation] Direct tick failed:", {
        name: typeof details?.name === "string" ? details.name : "Error",
        code: typeof details?.code === "string" ? details.code : "UNKNOWN",
      });
      res.status(500).json({ ok: false, error: "tick gagal" });
    } finally {
      inFlight = false;
    }
  });
}
