import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getClientIp,
  hashPassword,
  normalizeUsername,
  validateUsername,
  verifyPassword,
} from "./localAuth";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("local account credentials", () => {
  it("uses the trusted Vercel client IP and ignores client-controlled forwarding headers", () => {
    vi.stubEnv("VERCEL", "1");
    expect(
      getClientIp({
        headers: {
          "x-vercel-forwarded-for": "203.0.113.8, 10.0.0.1",
          "x-forwarded-for": "198.51.100.44",
        },
        socket: { remoteAddress: "10.0.0.2" },
      })
    ).toBe("203.0.113.8");
    vi.stubEnv("VERCEL", "0");
    expect(
      getClientIp({
        headers: { "x-forwarded-for": "198.51.100.44" },
        socket: { remoteAddress: "10.0.0.2" },
      })
    ).toBe("10.0.0.2");
  });

  it("honours X-Forwarded-For only behind an explicitly trusted proxy", () => {
    const req = {
      headers: { "x-forwarded-for": "198.51.100.44, 10.0.0.1" },
      socket: { remoteAddress: "10.0.0.2" },
    };
    vi.stubEnv("VERCEL", "0");
    vi.stubEnv("TRUST_PROXY", "true");
    expect(getClientIp(req)).toBe("198.51.100.44");
    vi.stubEnv("TRUST_PROXY", "false");
    expect(getClientIp(req)).toBe("10.0.0.2");
  });

  it("normalizes usernames and accepts only the documented characters", () => {
    expect(normalizeUsername("  Andi.Roza  ")).toBe("andi.roza");
    expect(validateUsername("andi.roza")).toBe(true);
    expect(validateUsername("ab")).toBe(false);
    expect(validateUsername("bad username")).toBe(false);
    expect(validateUsername("-badstart")).toBe(false);
  });

  it("stores scrypt hashes and verifies only the matching password", async () => {
    const stored = await hashPassword("correct-horse-battery");
    expect(stored).toMatch(/^scrypt\$32768\$8\$1\$/);
    expect(stored).not.toContain("correct-horse-battery");
    await expect(verifyPassword("correct-horse-battery", stored)).resolves.toBe(
      true
    );
    await expect(verifyPassword("not-the-password", stored)).resolves.toBe(
      false
    );
    await expect(verifyPassword("any-password", null)).resolves.toBe(false);
  });
});
