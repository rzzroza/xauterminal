import { describe, expect, it } from "vitest";
import {
  adx,
  bollinger,
  buildStrategySignals,
  DEFAULT_PARAMS,
  ema,
  macd,
  normalizeParams,
  resampleCandles,
  rsi,
  sanitizeCandles,
  simulate,
  stochastic,
  STRATEGIES,
  STRATEGY_IDS,
  STRATEGY_PARAM_KEYS,
  PARAM_DEFS,
  type BacktestConfig,
  type Candle,
  type StrategyId,
  type StrategyParams,
} from "../client/src/lib/engine";

const START = Date.UTC(2026, 0, 5, 7); // Senin 07:00 UTC
const STEP = 300_000;

function make(
  n: number,
  next: (i: number) => { drift: number; noise: number; wick: number; vol: number }
): Candle[] {
  const out: Candle[] = [];
  let price = 2000;
  for (let i = 0; i < n; i++) {
    const g = next(i);
    const o = price;
    const c = o + g.drift + g.noise;
    out.push({
      t: START + i * STEP,
      o,
      h: Math.max(o, c) + g.wick,
      l: Math.min(o, c) - g.wick,
      c,
      v: g.vol,
    });
    price = c;
  }
  return out;
}

const sin = Math.sin;

function uptrend(n = 700) {
  return make(n, i => ({
    drift: 0.18 + sin(i / 11) * 0.5,
    noise: sin(i * 1.7) * 0.7,
    wick: 0.8 + Math.abs(sin(i / 5)),
    vol: 600 + Math.abs(sin(i / 4)) * 500,
  }));
}

function downtrend(n = 700) {
  return make(n, i => ({
    drift: -0.18 + sin(i / 11) * 0.5,
    noise: sin(i * 1.7) * 0.7,
    wick: 0.8 + Math.abs(sin(i / 5)),
    vol: 600 + Math.abs(sin(i / 4)) * 500,
  }));
}

function volatile(n = 700) {
  return make(n, i => ({
    drift: sin(i / 6) * 1.2,
    noise: sin(i * 2.1) * 3 + (i % 47 === 0 ? 12 : 0),
    wick: 1.5 + Math.abs(sin(i / 4)) * 2,
    vol: 700 + (i % 47 === 0 ? 4000 : Math.abs(sin(i / 5)) * 900),
  }));
}

function sr(n = 700) {
  return make(n, i => {
    const phase = i % 80;
    return {
      drift:
        phase < 35 ? 0.5 : phase < 45 ? -0.9 : phase < 70 ? -0.15 : 0.6,
      noise: sin(i * 1.5) * 0.5,
      wick: 0.7 + Math.abs(sin(i / 7)),
      vol: 600,
    };
  });
}

/** Konsolidasi ketat, order block bearish, displacement, retrace, bounce. */
function orderBlockFixture(n = 160) {
  const rows: Candle[] = [];
  for (let i = 0; i < n; i++) {
    let o = 2000 + sin(i / 3) * 0.3;
    let c = 2000 + sin((i + 1) / 3) * 0.3;
    let v = 500;
    if (i === 60) {
      o = 2000;
      c = 1997.5;
    }
    if (i >= 61 && i <= 63) {
      o = rows[i - 1].c;
      c = o + 7;
    }
    if (i >= 64 && i <= 76) {
      o = rows[i - 1].c;
      c = o - 1.5;
    }
    if (i === 77) {
      o = rows[i - 1].c;
      c = o + 1.5;
    }
    rows.push({
      t: START + i * STEP,
      o,
      h: Math.max(o, c) + 0.4,
      l: Math.min(o, c) - 0.4,
      c,
      v,
    });
  }
  return rows;
}

/** Konsolidasi sempit, breakout body + volume, lalu retest level. */
function volumeBreakoutFixture(n = 160) {
  const rows: Candle[] = [];
  for (let i = 0; i < n; i++) {
    const o = i === 0 ? 2000 : rows[i - 1].c;
    let c = 2000 + sin(i / 3) * 0.1;
    let v = 500;
    if (i === 70) {
      c = o + 6;
      v = 3500;
    }
    if (i === 71) {
      c = 2001.2;
      v = 800;
    }
    if (i > 71 && i < 80) c = o + sin(i / 2) * 0.1;
    rows.push({
      t: START + i * STEP,
      o,
      h: Math.max(o, c) + (i === 70 ? 0.3 : 0.2),
      l: i === 71 ? 2000 : Math.min(o, c) - (i === 70 ? 0.2 : 0.2),
      c,
      v,
    });
  }
  return rows;
}

/** OU noise: banyak sentuhan band dengan ADX rendah. */
function meanReversionFixture(n = 800) {
  let seed = 42;
  const rnd = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  let x = 0;
  return make(n, () => {
    x = x * 0.97 + (rnd() - 0.5) * 6;
    return {
      drift: 0,
      noise: x * 0.35,
      wick: 0.8 + rnd(),
      vol: 500 + rnd() * 500,
    };
  });
}

const baseConfig = (
  strategy: StrategyId,
  params: Partial<StrategyParams> = {}
): BacktestConfig => ({
  strategy,
  params: { ...DEFAULT_PARAMS, ...params },
  interval: "5m",
  bars: 700,
  balance: 10_000,
  spread: 0.3,
  commissionPerLot: 0,
});

function expectValidSignal(signal: NonNullable<ReturnType<typeof buildStrategySignals>[number]>) {
  expect(["buy", "sell"]).toContain(signal.side);
  expect(Number.isFinite(signal.ref)).toBe(true);
  expect(Number.isFinite(signal.stop)).toBe(true);
  expect(Number.isFinite(signal.target)).toBe(true);
  expect(signal.reason.length).toBeGreaterThan(3);
  if (signal.side === "buy") {
    expect(signal.stop).toBeLessThan(signal.ref);
    expect(signal.target).toBeGreaterThan(signal.ref);
  } else {
    expect(signal.stop).toBeGreaterThan(signal.ref);
    expect(signal.target).toBeLessThan(signal.ref);
  }
}

function expectValidResult(
  result: ReturnType<typeof simulate>,
  candles: Candle[],
  initial = 10_000
) {
  expect(result.bars.length).toBe(candles.length);
  let sum = 0;
  for (const trade of result.trades) {
    expect(Number.isFinite(trade.entry)).toBe(true);
    expect(Number.isFinite(trade.exit)).toBe(true);
    expect(Number.isFinite(trade.sl)).toBe(true);
    expect(Number.isFinite(trade.tp)).toBe(true);
    expect(Number.isFinite(trade.lots)).toBe(true);
    expect(Number.isFinite(trade.pnl)).toBe(true);
    expect(trade.lots).toBeGreaterThanOrEqual(0.01);
    expect(trade.exitIndex).toBeGreaterThanOrEqual(trade.entryIndex);
    expect(["TP", "SL", "END"]).toContain(trade.reason);
    if (trade.side === "buy") {
      expect(trade.sl).toBeLessThan(trade.entry);
      expect(trade.tp).toBeGreaterThan(trade.entry);
    } else {
      expect(trade.sl).toBeGreaterThan(trade.entry);
      expect(trade.tp).toBeLessThan(trade.entry);
    }
    sum += trade.pnl;
  }
  expect(Math.abs(sum - (result.metrics.finalEquity - initial))).toBeLessThan(2);
}

describe("strategy catalog", () => {
  it("keeps ids, metadata, and parameter lists in sync", () => {
    expect(new Set(STRATEGY_IDS).size).toBe(STRATEGY_IDS.length);
    expect(STRATEGIES).toHaveLength(STRATEGY_IDS.length);
    expect(new Set(STRATEGIES.map(s => s.id)).size).toBe(STRATEGIES.length);
    for (const strategy of STRATEGIES) {
      expect(STRATEGY_IDS).toContain(strategy.id);
      const keys = STRATEGY_PARAM_KEYS[strategy.id];
      expect(keys.length).toBeGreaterThan(0);
      for (const key of keys) {
        expect(PARAM_DEFS[key]).toBeDefined();
        expect(PARAM_DEFS[key].min).toBeLessThan(PARAM_DEFS[key].max);
      }
    }
  });
});

describe("indicator helpers", () => {
  it("computes EMA with the expected warm-up", () => {
    const values = ema([1, 2, 3, 4, 5], 3);
    expect(Number.isNaN(values[0])).toBe(true);
    expect(Number.isNaN(values[1])).toBe(true);
    expect(values.slice(2)).toEqual([2, 3, 4]);
  });

  it("keeps RSI inside 0-100 and neutral on flat prices", () => {
    const rising = rsi([1, 2, 3, 4, 5, 6, 7, 8], 3);
    expect(rising.at(-1)).toBe(100);
    const flat = rsi(new Array(10).fill(100), 3);
    expect(flat.at(-1)).toBe(50);
    for (const value of rising.filter(Number.isFinite)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(100);
    }
  });

  it("neutralizes stochastic on a zero-range market", () => {
    const candles = Array.from({ length: 30 }, (_, i) => ({
      t: START + i * STEP,
      o: 100,
      h: 101,
      l: 99,
      c: 100,
      v: 1,
    }));
    const stoch = stochastic(candles, 14, 3);
    expect(stoch.k.at(-1)).toBe(50);
    expect(stoch.d.at(-1)).toBe(50);
  });

  it("builds Bollinger bands around SMA", () => {
    const candles = volatile(120);
    const closes = candles.map(c => c.c);
    const bands = bollinger(closes, 20, 2);
    const last = closes.length - 1;
    expect(Number.isFinite(bands.mid[last])).toBe(true);
    expect(bands.upper[last]).toBeGreaterThan(bands.mid[last]);
    expect(bands.lower[last]).toBeLessThan(bands.mid[last]);
  });

  it("returns zero ADX for a flat market and finite ADX for moving data", () => {
    const flat = Array.from({ length: 80 }, (_, i) => ({
      t: START + i * STEP,
      o: 100,
      h: 100.5,
      l: 99.5,
      c: 100,
      v: 1,
    }));
    expect(adx(flat, 14).at(-1)).toBe(0);
    const moving = adx(uptrend(120), 14).filter(Number.isFinite);
    expect(moving.length).toBeGreaterThan(0);
    for (const value of moving) expect(value).toBeGreaterThanOrEqual(0);
  });

  it("produces a finite MACD histogram after warm-up", () => {
    const values = macd(
      Array.from({ length: 120 }, (_, i) => 100 + i),
      12,
      26,
      9
    );
    expect(Number.isFinite(values.histogram.at(-1))).toBe(true);
    expect(values.line.at(-1)).toBeGreaterThan(0);
  });

  it("resamples four 5m bars into one 20m bar", () => {
    const candles = Array.from({ length: 4 }, (_, i) => ({
      t: START + i * 300_000,
      o: 100 + i,
      h: 101 + i,
      l: 99 + i,
      c: 100.5 + i,
      v: 10 + i,
    }));
    const htf = resampleCandles(candles, 20 * 60_000);
    expect(htf).toHaveLength(1);
    expect(htf[0].o).toBe(100);
    expect(htf[0].h).toBe(104);
    expect(htf[0].l).toBe(99);
    expect(htf[0].c).toBe(103.5);
    expect(htf[0].v).toBe(46);
  });
});

describe("parameter and candle hardening", () => {
  it("fills missing legacy fields and repairs invalid combinations", () => {
    expect(normalizeParams(null)).toEqual(DEFAULT_PARAMS);
    const legacy = {
      riskPct: 1,
      rr: 2,
      fastEma: 9,
      slowEma: 21,
      lookback: 20,
      volMult: 1.4,
      atrMult: 1.5,
    } as StrategyParams;
    const normalized = normalizeParams(legacy);
    for (const value of Object.values(normalized))
      expect(Number.isFinite(value)).toBe(true);

    const repaired = normalizeParams({
      ...DEFAULT_PARAMS,
      riskPct: NaN,
      rr: Infinity,
      bbPeriod: 0,
      stochLow: 90,
      stochHigh: 10,
      rsiLow: 80,
      rsiHigh: 20,
      fibLow: 0.9,
      fibHigh: 0.1,
      macdFast: 80,
      macdSlow: 20,
    });
    expect(repaired.riskPct).toBeGreaterThan(0);
    expect(Number.isFinite(repaired.rr)).toBe(true);
    expect(repaired.bbPeriod).toBeGreaterThanOrEqual(5);
    expect(repaired.stochLow).toBeLessThan(repaired.stochHigh);
    expect(repaired.rsiLow).toBeLessThan(repaired.rsiHigh);
    expect(repaired.fibLow).toBeLessThan(repaired.fibHigh);
    expect(repaired.macdFast).toBeLessThan(repaired.macdSlow);
  });

  it("drops invalid candles, duplicates, and sorts by time", () => {
    const validA = {
      t: START,
      o: 100,
      h: 101,
      l: 99,
      c: 100.5,
      v: 1,
    };
    const validB = {
      t: START + STEP,
      o: 100.5,
      h: 102,
      l: 100,
      c: 101,
      v: 2,
    };
    const dirty = [
      { ...validB, t: START + STEP },
      { ...validA, t: Number.NaN },
      { ...validA, h: 98 },
      validA,
      { ...validA, t: START, v: Number.NaN },
    ];
    const clean = sanitizeCandles(dirty);
    expect(clean).toHaveLength(2);
    expect(clean[0].t).toBeLessThan(clean[1].t);
    expect(clean[1].v).toBe(2);
  });

  it("fails closed for unknown strategy ids", () => {
    const config = baseConfig("orderflow");
    const signals = buildStrategySignals(volatile(200), {
      ...config,
      strategy: "unknown" as unknown as StrategyId,
    });
    expect(signals.every(signal => signal === null)).toBe(true);
  });

  it("handles empty and single-candle input without throwing", () => {
    for (const candles of [[], [volatile(1)[0]]]) {
      for (const strategy of STRATEGY_IDS) {
        const config = baseConfig(strategy);
        expect(() => buildStrategySignals(candles, config)).not.toThrow();
        expect(() => simulate(candles, config)).not.toThrow();
      }
    }
  });
});

describe("new strategy signal fixtures", () => {
  it("produces at least one valid signal for every new strategy", () => {
    const meanRev = meanReversionFixture();
    const cases: Array<{
      strategy: StrategyId;
      candles: Candle[];
      params?: Partial<StrategyParams>;
    }> = [
      { strategy: "emastoch", candles: volatile() },
      { strategy: "orderblock", candles: orderBlockFixture() },
      { strategy: "bbmr", candles: meanRev, params: { adxMin: 60 } },
      { strategy: "volbreakout", candles: volumeBreakoutFixture() },
      { strategy: "trendpullback", candles: uptrend() },
      { strategy: "srreversal", candles: sr() },
      { strategy: "macdtrend", candles: uptrend() },
      { strategy: "fibconfluence", candles: uptrend() },
      { strategy: "topdown", candles: uptrend() },
    ];
    for (const item of cases) {
      const signals = buildStrategySignals(
        item.candles,
        baseConfig(item.strategy, item.params)
      ).filter(
        (signal): signal is NonNullable<typeof signal> => signal !== null
      );
      expect(signals.length, `${item.strategy} produced no signal`).toBeGreaterThan(0);
      for (const signal of signals) expectValidSignal(signal);
    }
  });

  it("lets the ADX filter suppress mean reversion in a strong trend", () => {
    const meanRev = meanReversionFixture();
    const open = buildStrategySignals(
      meanRev,
      baseConfig("bbmr", { adxMin: 60 })
    ).filter(Boolean).length;
    const blocked = buildStrategySignals(
      meanRev,
      baseConfig("bbmr", { adxMin: 5 })
    ).filter(Boolean).length;
    expect(open).toBeGreaterThan(0);
    expect(blocked).toBeLessThan(open);
  });
});

describe("simulation invariants", () => {
  const regimes: Array<[string, Candle[]]> = [
    ["uptrend", uptrend(500)],
    ["downtrend", downtrend(500)],
    ["volatile", volatile(500)],
    ["sr", sr(500)],
  ];

  it("keeps every strategy's trades finite and directionally valid", () => {
    for (const [, candles] of regimes) {
      for (const strategy of STRATEGY_IDS) {
        const result = simulate(candles, {
          ...baseConfig(strategy),
          bars: candles.length,
        });
        expectValidResult(result, candles);
      }
    }
  }, 30_000);

  it("returns an empty, non-throwing result when all candles are invalid", () => {
    const invalid: Candle[] = [
      { t: NaN, o: NaN, h: NaN, l: NaN, c: NaN, v: 0 },
      { t: 1, o: -1, h: -2, l: -3, c: -4, v: 0 },
    ];
    const result = simulate(invalid, baseConfig("emastoch"));
    expect(result.bars).toHaveLength(0);
    expect(result.trades).toHaveLength(0);
    expect(result.metrics.trades).toBe(0);
  });
});
