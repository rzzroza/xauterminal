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

  it("verifies local-first sessions when MANUS_PROJECT_ID is not configured", async () => {
    vi.stubEnv("MANUS_PROJECT_ID", "");
    vi.stubEnv("MANUS_JWT_SECRET", "test-session-secret-32-bytes-minimum");

    const token = await sdk.createSessionToken("local_user_1", {
      name: "local_user_1",
      sessionVersion: 3,
    });

    await expect(sdk.verifySession(token)).resolves.toMatchObject({
      openId: "local_user_1",
      appId: "",
      sessionVersion: 3,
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
