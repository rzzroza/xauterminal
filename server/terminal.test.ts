import { describe, expect, it } from "vitest";
import { atr, type Candle } from "../client/src/lib/engine";
import {
  applyTriggers,
  closePosition,
  DEFAULT_ACCOUNT,
  isAccount,
  modifyPosition,
  openPosition,
  type Account,
} from "../client/src/lib/terminal";

const candles = (count: number): Candle[] =>
  Array.from({ length: count }, (_, i) => ({
    t: i * 60_000,
    o: 100 + i,
    h: 101 + i,
    l: 99 + i,
    c: 100.5 + i,
    v: 1,
  }));

function open(side: "buy" | "sell"): Account {
  const result = openPosition(DEFAULT_ACCOUNT, { side, lots: 1, price: 100, sl: null, tp: side === "buy" ? 105 : 95 });
  if (!result.ok) throw new Error(result.error);
  return result.account;
}

describe("terminal domain guards", () => {
  it("returns a stable NaN-only ATR series for insufficient candles", () => {
    for (const count of [0, 1, 13, 14]) {
      const values = atr(candles(count));
      expect(values).toHaveLength(count);
      expect(values.every(Number.isNaN)).toBe(true);
    }
    expect(Number.isFinite(atr(candles(15))[14])).toBe(true);
  });

  it("fills a TP gap at the traded price for both directions", () => {
    const buy = open("buy");
    const buyHit = applyTriggers(buy, 120, 120).hits[0];
    expect(buyHit?.exit).toBe(120);

    const sell = open("sell");
    const sellHit = applyTriggers(sell, 80, 80).hits[0];
    expect(sellHit?.exit).toBe(80);
  });

  it("rejects invalid close prices and over-sized partial closes", () => {
    const account = open("buy");
    const id = account.positions[0]!.id;
    expect(closePosition(account, id, "all", Number.NaN).ok).toBe(false);
    expect(closePosition(account, id, 2, 101).ok).toBe(false);
  });

  it("rejects invalid SL/TP updates at the domain boundary", () => {
    const account = open("buy");
    const id = account.positions[0]!.id;
    expect(modifyPosition(account, id, 110, 120, 100)).toBe(account);
    const updated = modifyPosition(account, id, 95, 110, 100);
    expect(updated.positions[0]).toMatchObject({ sl: 95, tp: 110 });
  });

  it("accepts only structurally valid hydrated accounts", () => {
    expect(isAccount(DEFAULT_ACCOUNT)).toBe(true);
    expect(isAccount({ balance: 10_000, positions: null, history: [] })).toBe(false);
    expect(isAccount({ ...DEFAULT_ACCOUNT, leverage: Number.NaN })).toBe(false);
  });
});
