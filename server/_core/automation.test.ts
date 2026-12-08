import { describe, expect, it } from "vitest";
import { automationTimestampMs } from "./automation";

describe("automationTimestampMs", () => {
  it("accepts Unix seconds (GitHub workflow) and Unix milliseconds", () => {
    expect(automationTimestampMs("1765000000")).toBe(1_765_000_000_000);
    expect(automationTimestampMs("1765000000123")).toBe(1_765_000_000_123);
  });

  it("rejects malformed timestamps instead of mis-scaling them", () => {
    expect(automationTimestampMs("")).toBeNaN();
    expect(automationTimestampMs("123")).toBeNaN();
    expect(automationTimestampMs("1765000000.5")).toBeNaN();
    expect(automationTimestampMs("abcdefghij")).toBeNaN();
  });
});
