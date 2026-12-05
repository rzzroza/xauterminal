import { describe, expect, it } from "vitest";
import { isCandleClosed, type Candle } from "./market";

const candle: Candle = { t: 1_000_000, o: 1, h: 1, l: 1, c: 1, v: 1 };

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
});
