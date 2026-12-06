import { afterEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { createServer, type Server } from "node:http";
import { registerHealthRoutes } from "./health";

vi.mock("../db", () => ({
  checkDatabase: vi.fn(),
}));

import { checkDatabase } from "../db";

let server: Server | undefined;

afterEach(async () => {
  if (server?.listening) {
    await new Promise<void>((resolve, reject) =>
      server!.close(error => (error ? reject(error) : resolve()))
    );
  }
  server = undefined;
  vi.unstubAllEnvs();
  vi.mocked(checkDatabase).mockReset();
  vi.restoreAllMocks();
});

async function get(path: string) {
  const app = express();
  registerHealthRoutes(app);
  server = createServer(app);
  await new Promise<void>(resolve => server!.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No test port");
  return fetch(`http://127.0.0.1:${address.port}${path}`);
}

describe("health routes", () => {
  it("keeps liveness independent from database availability", async () => {
    vi.mocked(checkDatabase).mockResolvedValue(false);
    const response = await get("/api/health");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ status: "ok" });
  });

  it("reports ready only when the database/schema probe succeeds", async () => {
    vi.mocked(checkDatabase).mockResolvedValue(true);
    const ready = await get("/api/ready");
    expect(ready.status).toBe(200);
    await expect(ready.json()).resolves.toEqual({ status: "ready" });
  });

  it("returns 503 when the database or required schema is unavailable", async () => {
    vi.mocked(checkDatabase).mockResolvedValue(false);
    const response = await get("/api/ready");
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      status: "not_ready",
      reason: "database",
    });
  });

  it("returns configuration 503 before querying the database when production config is incomplete", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("MANUS_PROJECT_ID", "");
    vi.stubEnv("MANUS_OAUTH_API_URL", "");
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("MANUS_JWT_SECRET", "");
    vi.stubEnv("AUTOMATION_SECRET", "");
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await get("/api/ready");

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      status: "not_ready",
      reason: "configuration",
    });
    expect(checkDatabase).not.toHaveBeenCalled();
    expect(errorLog).toHaveBeenCalledWith(
      "[Readiness] Production configuration invalid:",
      expect.arrayContaining([expect.stringContaining("AUTOMATION_SECRET")])
    );
  });

  it("logs only the database error code and keeps the public response generic", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("MANUS_PROJECT_ID", "xauterminal");
    vi.stubEnv("MANUS_OAUTH_API_URL", "https://oauth.example.test");
    vi.stubEnv("DATABASE_URL", "mysql://user:password@db.example.test/xauterminal");
    vi.stubEnv("MANUS_JWT_SECRET", "j".repeat(40));
    vi.stubEnv("AUTOMATION_SECRET", "a".repeat(40));
    vi.stubEnv("DIRECT_LIVE_ENABLED", "false");
    vi.mocked(checkDatabase).mockRejectedValue(
      Object.assign(new Error("mysql://sensitive-connection-detail"), {
        code: "ER_BAD_FIELD_ERROR",
      })
    );
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await get("/api/ready");

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      status: "not_ready",
      reason: "database",
    });
    expect(errorLog).toHaveBeenCalledWith(
      "[Readiness] Database probe failed:",
      "ER_BAD_FIELD_ERROR"
    );
    expect(errorLog).not.toHaveBeenCalledWith(
      "[Readiness] Database probe failed:",
      expect.stringContaining("sensitive-connection-detail")
    );
  });
});
