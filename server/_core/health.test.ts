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
});
