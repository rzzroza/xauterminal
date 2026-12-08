import { afterEach, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { openSecret, sealSecret } from "./crypto";
import {
  mexcOrderSide,
  mexcSignature,
  parseDirectPositions,
  roundToStep,
  type DirectInstrument,
} from "./mexc";
import {
  hasBlockingAutoConfig,
  ownsAutoConfigLease,
  validateReconciliationEvidence,
} from "./store";
import {
  assertLiveAllowed,
  DirectTradeError,
  filterClosedDirectCandles,
  isDirectCandleFresh,
  isSupportedDirectEnvironment,
  makeAutoOrderLinkId,
  signalQty,
  validateOrderShape,
} from "./service";
import type { StrategySignal } from "../../client/src/lib/engine";

afterEach(() => vi.unstubAllEnvs());

const instrument: DirectInstrument = {
  symbol: "XAUT_USDT",
  assetClass: "xau",
  status: "Trading",
  tickSize: 0.01,
  contractSize: 0.001,
  takerFeeRate: 0.0004,
  qtyStep: 1,
  minQty: 1,
  maxQty: 1_000_000,
  bid: 2400,
  ask: 2400.5,
  last: 2400.2,
  mark: 2400.2,
};

describe("direct exchange secrets", () => {
  it("round-trips a secret bound to its owner", () => {
    vi.stubEnv("EXCHANGE_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
    const sealed = sealSecret("api-secret-value", "user-1:mexc:live");
    expect(sealed).not.toContain("api-secret-value");
    expect(openSecret(sealed, "user-1:mexc:live")).toBe("api-secret-value");
  });

  it("rejects a secret opened with another owner or a tampered payload", () => {
    vi.stubEnv("EXCHANGE_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
    const sealed = sealSecret("api-secret-value", "user-1:mexc:live");
    expect(() => openSecret(sealed, "user-2:mexc:live")).toThrow(
      /tidak dapat dibuka/
    );
    const parts = sealed.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => openSecret(parts.join("."), "user-1:mexc:live")).toThrow(
      /tidak dapat dibuka/
    );
  });

  it("fails closed when the encryption key is missing", () => {
    vi.stubEnv("EXCHANGE_ENCRYPTION_KEY", "");
    expect(() => sealSecret("x", "aad")).toThrow(/penyimpanan aman/i);
  });
});

describe("mexc adapter", () => {
  it("signs requests with the documented HMAC payload order", () => {
    expect(mexcSignature("secret", "1700000000000", "key", "payload")).toBe(
      "1648cd938f6253e0fae1201b2cf0dd8bb6d3eb8d168ea0e47e44da4ffdb5eee4"
    );
  });

  it("rounds quantity down to the exchange step", () => {
    expect(roundToStep(0.0019, 0.001)).toBe(0.001);
    expect(roundToStep(12.3456, 0.01)).toBe(12.34);
    expect(Number.isNaN(roundToStep(1, 0))).toBe(true);
  });

  it("keeps open positions from unsupported symbols for account-wide limits", () => {
    const positions = parseDirectPositions([
      { symbol: "XAUT_USDT", positionType: 1, holdVol: "1" },
      { symbol: "DOGE_USDT", positionType: 2, holdVol: "2" },
      { symbol: "ETH_USDT", positionType: 1, holdVol: "0" },
    ]);
    expect(positions.map(position => position.symbol)).toEqual([
      "XAUT_USDT",
      "DOGE_USDT",
    ]);
  });

  it("reads unrealised P/L from MEXC's unRealizedPnl field and fairPrice as mark", () => {
    const positions = parseDirectPositions([
      {
        symbol: "XAUT_USDT",
        positionType: 1,
        holdVol: "10",
        openAvgPrice: "2400",
        fairPrice: "2410.5",
        unRealizedPnl: "1.05",
      },
      {
        symbol: "BTC_USDT",
        positionType: 2,
        holdVol: "2",
        openAvgPrice: "60000",
        fairPrice: "60500",
        unRealizedPnl: "-10",
      },
    ]);
    expect(positions[0]).toMatchObject({
      side: "buy",
      entryPrice: 2400,
      markPrice: 2410.5,
      unrealisedPnl: 1.05,
    });
    expect(positions[1]).toMatchObject({ side: "sell", unrealisedPnl: -10 });
  });

  it("maps order sides to MEXC codes, including reduce-only closes", () => {
    // 1 open long, 2 close short, 3 open short, 4 close long.
    expect(mexcOrderSide("buy")).toBe(1);
    expect(mexcOrderSide("sell")).toBe(3);
    expect(mexcOrderSide("buy", true)).toBe(2);
    expect(mexcOrderSide("sell", true)).toBe(4);
  });
});

describe("direct order validation", () => {
  it("fails closed for persisted non-live environment values", () => {
    expect(isSupportedDirectEnvironment("live")).toBe(true);
    expect(isSupportedDirectEnvironment("demo")).toBe(false);
    expect(isSupportedDirectEnvironment(undefined)).toBe(false);
  });

  it("accepts a valid buy with stop and target on the correct sides", () => {
    expect(
      validateOrderShape(instrument, {
        side: "buy",
        qty: 1,
        stopLoss: 2380,
        takeProfit: 2450,
      })
    ).toMatchObject({
      qty: 1,
      notional: 2.4005,
    });
  });

  it("rejects stop/target on the wrong side of the market", () => {
    expect(() =>
      validateOrderShape(instrument, {
        side: "buy",
        qty: 1,
        stopLoss: 2410,
        takeProfit: null,
      })
    ).toThrow(DirectTradeError);
    expect(() =>
      validateOrderShape(instrument, {
        side: "sell",
        qty: 1,
        stopLoss: 2390,
        takeProfit: null,
      })
    ).toThrow(DirectTradeError);
  });

  it("rejects quantities outside the step grid and notional above the cap", () => {
    expect(() =>
      validateOrderShape(instrument, {
        side: "buy",
        qty: 0.0001,
        stopLoss: null,
        takeProfit: null,
      })
    ).toThrow(/Quantity/);
    vi.stubEnv("DIRECT_MAX_NOTIONAL_USDT", "10");
    expect(() =>
      validateOrderShape(instrument, {
        side: "buy",
        qty: 5,
        stopLoss: null,
        takeProfit: null,
      })
    ).toThrow(/Notional/);
  });

  it("rejects an instrument that is not currently tradeable", () => {
    expect(() =>
      validateOrderShape(
        { ...instrument, status: "PreLaunch" },
        { side: "buy", qty: 0.01, stopLoss: null, takeProfit: null }
      )
    ).toThrow(/tidak sedang tradeable/);
  });
});

describe("auto-trade safety helpers", () => {
  const signal: StrategySignal = {
    side: "buy",
    stop: 2380,
    target: 2450,
    reason: "test",
    ref: 2400,
  };

  it("does not round a risk-sized quantity up to the exchange minimum", () => {
    const minSizeInstrument = { ...instrument, qtyStep: 100, minQty: 100 };
    expect(signalQty(10, 1, signal, minSizeInstrument)).toBeNull();
  });

  it("sizes contract quantity with contract size and round-trip taker fees", () => {
    vi.stubEnv("DIRECT_MAX_NOTIONAL_USDT", "500");
    const qty = signalQty(100, 1, signal, instrument);
    expect(qty).not.toBeNull();
    const riskPerContract =
      (instrument.ask! - signal.stop) * instrument.contractSize +
      (instrument.ask! + signal.stop) *
        instrument.contractSize *
        instrument.takerFeeRate;
    expect(qty! * riskPerContract).toBeLessThanOrEqual(1);
    expect(qty! * instrument.contractSize * instrument.ask!).toBeLessThan(500);
  });

  it("uses only fully closed bars and rejects stale latest bars", () => {
    const candles = [
      { t: 0, o: 1, h: 2, l: 0.5, c: 1, v: 1 },
      { t: 60_000, o: 1, h: 2, l: 0.5, c: 1, v: 1 },
    ];
    expect(filterClosedDirectCandles(candles, "1m", 90_000)).toHaveLength(1);
    expect(isDirectCandleFresh(0, "1m", 120_000)).toBe(true);
    expect(isDirectCandleFresh(0, "1m", 120_001)).toBe(false);
  });

  it("builds compact deterministic order IDs with the complete bar timestamp", () => {
    const barTime = 1_765_000_000_000;
    const first = makeAutoOrderLinkId("direct_config", barTime);
    const second = makeAutoOrderLinkId("direct_config", barTime + 60_000);
    expect(first).not.toBe(second);
    expect(first.length).toBeLessThanOrEqual(32);
    expect(first.endsWith(barTime.toString(36))).toBe(true);
  });

  it("blocks other running or unresolved configurations on the same account", () => {
    expect(
      hasBlockingAutoConfig(
        [
          { id: "current", state: "running", needsReconciliation: false },
          { id: "other", state: "running", needsReconciliation: false },
        ],
        "current"
      )
    ).toBe(true);
    expect(
      hasBlockingAutoConfig(
        [
          { id: "current", state: "running", needsReconciliation: false },
          { id: "other", state: "stopped", needsReconciliation: true },
        ],
        "current"
      )
    ).toBe(true);
    expect(
      hasBlockingAutoConfig(
        [
          { id: "current", state: "running", needsReconciliation: false },
          { id: "other", state: "stopped", needsReconciliation: false },
        ],
        "current"
      )
    ).toBe(false);
  });

  it("does not accept a late exchange response after the lease token changes", () => {
    expect(ownsAutoConfigLease({ leaseToken: "lease-new" }, "lease-old")).toBe(
      false
    );
    expect(ownsAutoConfigLease({ leaseToken: "lease-new" }, "lease-new")).toBe(
      true
    );
    expect(ownsAutoConfigLease(undefined, "lease-old")).toBe(false);
  });

  it("requires an exchange order ID when a manual match is claimed", () => {
    expect(() =>
      validateReconciliationEvidence({ outcome: "matched" })
    ).toThrow(/ID order MEXC wajib dicatat/);
    expect(() =>
      validateReconciliationEvidence({
        outcome: "matched",
        exchangeOrderId: "mexc-123",
      })
    ).not.toThrow();
    expect(() =>
      validateReconciliationEvidence({ outcome: "not_found" })
    ).not.toThrow();
    expect(() =>
      validateReconciliationEvidence({
        outcome: "rejected",
        exchangeOrderId: "mexc-123",
      })
    ).toThrow(/hanya boleh dicatat/);
  });
});

describe("live gating", () => {
  it("keeps mainnet disabled unless DIRECT_LIVE_ENABLED=true", () => {
    vi.stubEnv("DIRECT_LIVE_ENABLED", "");
    expect(() => assertLiveAllowed()).toThrow(/dinonaktifkan/);
    vi.stubEnv("DIRECT_LIVE_ENABLED", "true");
    expect(() => assertLiveAllowed()).not.toThrow();
  });
});
