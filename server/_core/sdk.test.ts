import { afterEach, describe, expect, it, vi } from "vitest";
import { sdk } from "./sdk";

afterEach(() => vi.unstubAllEnvs());

describe("session token versioning", () => {
  it("signs and verifies the current session version", async () => {
    vi.stubEnv("MANUS_PROJECT_ID", "xauterminal-test");
    vi.stubEnv("MANUS_JWT_SECRET", "test-session-secret-32-bytes-minimum");

    const token = await sdk.createSessionToken("user-1", {
      name: "Test User",
      sessionVersion: 7,
    });

    await expect(sdk.verifySession(token)).resolves.toMatchObject({
      openId: "user-1",
      appId: "xauterminal-test",
      name: "Test User",
      sessionVersion: 7,
    });
  });

  it("accepts legacy session payloads as version zero for gradual rollout", async () => {
    vi.stubEnv("MANUS_PROJECT_ID", "xauterminal-test");
    vi.stubEnv("MANUS_JWT_SECRET", "test-session-secret-32-bytes-minimum");

    const token = await sdk.createSessionToken("user-1", { name: "Legacy" });

    await expect(sdk.verifySession(token)).resolves.toMatchObject({
      sessionVersion: 0,
    });
  });
});
