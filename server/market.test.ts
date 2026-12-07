import { afterEach, describe, expect, it, vi } from "vitest";
import { isCandleClosed, type Candle } from "./market";

const candle: Candle = { t: 1_000_000, o: 1, h: 1, l: 1, c: 1, v: 1 };

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("market candle completion", () => {
  it("keeps a forming candle out until its interval has fully elapsed", () => {
    expect(isCandleClosed(candle, "1m", candle.t + 59_999)).toBe(false);
    expect(isCandleClosed(candle, "1m", candle.t + 60_000)).toBe(true);
  });

  it("uses the requested timeframe and rejects invalid timestamps", () => {
    expect(isCandleClosed(candle, "5m", candle.t + 60_000)).toBe(false);
    expect(isCandleClosed(candle, "5m", candle.t + 300_000)).toBe(true);
    expect(isCandleClosed({ ...candle, t: Number.NaN }, "1m")).toBe(false);
  });

  it("keeps the original timestamp and marks cached provider data degraded", async () => {
    vi.useFakeTimers();
    const fetchedAt = Date.UTC(2026, 11, 8, 0, 0, 0);
    vi.setSystemTime(fetchedAt);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown) => {
        const url = String(input);
        const payload = url.includes("price/XAU")
          ? { price: 2400, updatedAt: new Date(fetchedAt).toISOString() }
          : {
              lastPrice: "2400",
              bidPrice: "2399.9",
              askPrice: "2400.1",
              openPrice: "2390",
              highPrice: "2420",
              lowPrice: "2380",
              volume: "100",
              closeTime: fetchedAt,
            };
        return new Response(JSON.stringify(payload), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      })
    );
    vi.resetModules();
    const { getLastPrice, getQuote } = await import("./market");

    const fresh = await getQuote();
    expect(fresh.source).toBe("live");
    expect(fresh.updatedAt).toBe(fetchedAt);

    await vi.advanceTimersByTimeAsync(21_000);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("provider down")));

    const stale = await getQuote();
    expect(stale.source).toBe("degraded");
    expect(stale.updatedAt).toBe(fetchedAt);
    expect(stale.updatedAt).toBeLessThan(Date.now());
    expect((await getLastPrice()).at).toBe(fetchedAt);
  });
});
