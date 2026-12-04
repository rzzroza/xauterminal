import { describe, expect, it, vi } from "vitest";
import { consumeLiveConfirmation, issueLiveConfirmation } from "./mt5";

describe("MT5 live confirmation", () => {
  const payload = { mode: "live" as const, symbol: "XAUUSDm", side: "buy" as const, volume: 0.01, sl: 2300, tp: 2400 };

  it("binds a confirmation to user and exact order payload, then consumes it once", () => {
    const issued = issueLiveConfirmation("user-a", payload);
    expect(consumeLiveConfirmation("user-a", issued.token, payload)).toBe(true);
    expect(consumeLiveConfirmation("user-a", issued.token, payload)).toBe(false);
  });

  it("rejects another user or a changed order payload", () => {
    const issued = issueLiveConfirmation("user-a", payload);
    expect(consumeLiveConfirmation("user-b", issued.token, payload)).toBe(false);

    const changed = { ...payload, volume: 0.02 };
    const second = issueLiveConfirmation("user-a", payload);
    expect(consumeLiveConfirmation("user-a", second.token, changed)).toBe(false);
  });

  it("expires confirmations after ninety seconds", () => {
    vi.useFakeTimers();
    try {
      const issued = issueLiveConfirmation("user-a", payload);
      vi.advanceTimersByTime(90_001);
      expect(consumeLiveConfirmation("user-a", issued.token, payload)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
