import { beforeEach, describe, expect, it, vi } from "vitest";

const mt5 = vi.hoisted(() => ({
  getMt5Candles: vi.fn(),
  getMt5Quote: vi.fn(),
  getMt5Account: vi.fn(),
  getMt5Positions: vi.fn(),
  discoverMt5Symbols: vi.fn(),
  placeMt5Order: vi.fn(),
}));
const engine = vi.hoisted(() => ({ buildStrategySignals: vi.fn() }));
vi.mock("./mt5", () => mt5);
vi.mock("../client/src/lib/engine", () => ({
  buildStrategySignals: engine.buildStrategySignals,
}));

import {
  getAutoTradeStatus,
  pollAutoTradeOnce,
  resetAutoTradeRegistryForTests,
  startAutoTrade,
} from "./autoTrade";

const baseConfig = {
  id: "test-config",
  mode: "demo" as const,
  symbol: "XAUUSDm",
  timeframe: "1m" as const,
  strategy: {
    strategy: "emacross" as const,
    params: {
      riskPct: 1,
      rr: 2,
      fastEma: 9,
      slowEma: 21,
      lookback: 20,
      volMult: 1.4,
      atrMult: 1.5,
    },
    interval: "1m" as const,
    bars: 240,
    balance: 1_000,
    spread: 0,
    commissionPerLot: 0,
  },
  maxSpread: 2,
  maxPositions: 1,
  dailyLossPct: 5,
};
const candle = (t: number) => ({ t, o: 100, h: 102, l: 99, c: 101, v: 10 });
const signal = {
  side: "buy" as const,
  stop: 99,
  target: 105,
  reason: "test",
  ref: 101,
};
const symbol = {
  symbol: "XAUUSDm",
  assetClass: "xau" as const,
  digits: 2,
  volumeMin: 0.01,
  volumeMax: 5,
  volumeStep: 0.01,
  contractSize: 100,
  tickSize: 0.01,
  bid: 101,
  ask: 101.5,
  tradeAllowed: true,
};

function setup(
  options: {
    lastForming?: number;
    quote?: Partial<{
      tickTime: number;
      bid: number;
      ask: number;
      tradeAllowed: boolean;
    }>;
    account?: Partial<{
      balance: number;
      equity: number;
      tradeAllowed: boolean;
    }>;
    metadata?: Record<string, unknown>;
  } = {}
) {
  const times = [1, 2, 3, 4].map(value => value * 60_000);
  mt5.getMt5Candles.mockResolvedValue({
    candles: [
      ...times.slice(0, 3).map(candle),
      candle(options.lastForming ?? times[3]!),
    ],
    serverTime: times[3]!,
  });
  mt5.getMt5Quote.mockResolvedValue({
    symbol: "XAUUSDm",
    bid: 101,
    ask: 101.5,
    tickTime: Date.now(),
    tradeAllowed: true,
    ...options.quote,
  });
  mt5.getMt5Account.mockResolvedValue({
    mode: "demo",
    login: "1",
    server: "demo",
    currency: "USD",
    balance: 1_000,
    equity: 1_000,
    margin: 0,
    freeMargin: 1_000,
    leverage: 100,
    tradeAllowed: true,
    ...options.account,
  });
  mt5.getMt5Positions.mockResolvedValue([]);
  mt5.discoverMt5Symbols.mockResolvedValue([
    { ...symbol, ...options.metadata },
  ]);
  mt5.placeMt5Order.mockResolvedValue({
    orderId: "1",
    status: "accepted",
    symbol: "XAUUSDm",
    mode: "demo",
    side: "buy",
    volume: 0.01,
    price: 101,
  });
}

beforeEach(() => {
  resetAutoTradeRegistryForTests();
  vi.clearAllMocks();
  engine.buildStrategySignals.mockReturnValue([null, null, null, signal]);
  setup();
});

describe("server-side auto-trade", () => {
  it("does not process the forming candle", async () => {
    startAutoTrade(baseConfig);
    await pollAutoTradeOnce();
    expect(engine.buildStrategySignals).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ t: 180_000 })]),
      baseConfig.strategy
    );
    expect(engine.buildStrategySignals.mock.calls[0]![0]).toHaveLength(3);
  });

  it("deduplicates the same closed-candle signal", async () => {
    startAutoTrade(baseConfig);
    await pollAutoTradeOnce();
    await pollAutoTradeOnce();
    expect(mt5.placeMt5Order).toHaveBeenCalledTimes(1);
  });

  it("stops on stale quotes", async () => {
    setup({ quote: { tickTime: Date.now() - 15_001 } });
    startAutoTrade(baseConfig);
    await pollAutoTradeOnce();
    expect(mt5.placeMt5Order).not.toHaveBeenCalled();
    expect(getAutoTradeStatus("test-config")).toMatchObject({
      lastReason: "quote stale",
    });
  });

  it("stops when spread is over the configured limit", async () => {
    setup({ quote: { ask: 104 } });
    startAutoTrade(baseConfig);
    await pollAutoTradeOnce();
    expect(mt5.placeMt5Order).not.toHaveBeenCalled();
    expect(getAutoTradeStatus("test-config")).toMatchObject({
      lastReason: "spread melebihi batas",
    });
  });

  it("locks after the daily equity loss limit", async () => {
    engine.buildStrategySignals
      .mockReturnValueOnce([null, null, null, null])
      .mockReturnValue([null, null, null, signal]);
    startAutoTrade(baseConfig);
    await pollAutoTradeOnce();
    setup({ account: { equity: 940 } });
    await pollAutoTradeOnce();
    expect(mt5.placeMt5Order).not.toHaveBeenCalled();
    expect(getAutoTradeStatus("test-config")).toMatchObject({
      lastReason: "daily loss lock",
    });
  });

  it("does not order without contract-size metadata", async () => {
    setup({ metadata: { contractSize: undefined } });
    startAutoTrade(baseConfig);
    await pollAutoTradeOnce();
    expect(mt5.placeMt5Order).not.toHaveBeenCalled();
    expect(getAutoTradeStatus("test-config")).toMatchObject({
      lastReason: expect.stringContaining("metadata contract size"),
    });
  });

  it("rounds risk volume to broker step", async () => {
    engine.buildStrategySignals.mockReturnValue([
      null,
      null,
      null,
      { ...signal, stop: 100.2, ref: 101 },
    ]);
    setup({ metadata: { volumeStep: 0.1, volumeMin: 0.1, volumeMax: 5 } });
    startAutoTrade(baseConfig);
    await pollAutoTradeOnce();
    expect(mt5.placeMt5Order).toHaveBeenCalledWith(
      expect.objectContaining({ volume: 0.1 })
    );
  });

  it("treats a zero daily loss limit as disabled", async () => {
    startAutoTrade({ ...baseConfig, dailyLossPct: 0 });
    await pollAutoTradeOnce();
    expect(mt5.placeMt5Order).toHaveBeenCalledWith(
      expect.objectContaining({ clientOrderId: expect.stringMatching(/^xauterm_[a-z0-9_-]{12,80}$/) })
    );
  });

  it("rejects live and never calls broker methods", () => {
    expect(() => startAutoTrade({ ...baseConfig, mode: "live" })).toThrow(
      "mode live belum di-arm"
    );
    expect(mt5.getMt5Candles).not.toHaveBeenCalled();
    expect(getAutoTradeStatus()).toEqual([]);
  });
});
