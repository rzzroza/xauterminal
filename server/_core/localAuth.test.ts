import { describe, expect, it } from "vitest";
import {
  hashPassword,
  normalizeUsername,
  validateUsername,
  verifyPassword,
} from "./localAuth";

describe("local account credentials", () => {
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
