/**
 * Backtest engine — pure functions, no DOM.
 *
 * The whole simulation is computed up front so the UI can play it back
 * bar-by-bar (and step backwards) without re-running anything.
 */

export type Candle = {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
};
export type Timeframe = "1m" | "5m" | "15m" | "1h";
export type Side = "buy" | "sell";

export type StrategyId =
  | "orderflow"
  | "liquidity"
  | "imbalance"
  | "snr"
  | "emacross"
  | "breakout";

export type StrategyParams = {
  riskPct: number;
  rr: number;
  fastEma: number;
  slowEma: number;
  lookback: number;
  volMult: number;
  atrMult: number;
};

export const DEFAULT_PARAMS: StrategyParams = {
  riskPct: 1,
  rr: 2,
  fastEma: 9,
  slowEma: 21,
  lookback: 20,
  volMult: 1.4,
  atrMult: 1.5,
};

export type BacktestConfig = {
  strategy: StrategyId;
  params: StrategyParams;
  interval: Timeframe;
  bars: number;
  balance: number;
  spread: number;
  commissionPerLot: number;
};

export type Trade = {
  id: number;
  side: Side;
  entryIndex: number;
  exitIndex: number;
  entryTime: number;
  exitTime: number;
  entry: number;
  exit: number;
  sl: number;
  tp: number;
  lots: number;
  pnl: number;
  pnlPct: number;
  reason: "TP" | "SL" | "END";
  balance: number;
  bars: number;
};

export type OpenPosition = {
  side: Side;
  entry: number;
  sl: number;
  tp: number;
  lots: number;
  entryIndex: number;
};

export type BarState = {
  equity: number;
  pos: OpenPosition | null;
  closed: number[];
};

export type Metrics = {
  netProfit: number;
  returnPct: number;
  trades: number;
  wins: number;
  losses: number;
  winRate: number;
  profitFactor: number;
  maxDrawdown: number;
  maxDrawdownPct: number;
  sharpe: number;
  avgWin: number;
  avgLoss: number;
  expectancy: number;
  bestTrade: number;
  worstTrade: number;
  finalEquity: number;
  barsUsed: number;
  exposure: number;
};

export type BacktestResult = {
  config: BacktestConfig;
  trades: Trade[];
  bars: BarState[];
  equity: number[];
  metrics: Metrics;
  candles: Candle[];
  startedAt: number;
};

const CONTRACT = 100; // 1 lot XAUUSD = 100 oz -> $100 per $1 move
const MIN_LOTS = 0.01;
const MAX_LOTS = 5;

export const STRATEGIES: {
  id: StrategyId;
  name: string;
  tagline: string;
  blurb: string;
}[] = [
  {
    id: "orderflow",
    name: "Order Flow",
    tagline: "Momentum + volume",
    blurb:
      "Masuk saat harga menembus ekstrem struktur dengan volume di atas rata-rata, menandakan agresi pembeli/penjual.",
  },
  {
    id: "liquidity",
    name: "Liquidity Sweep + MSS",
    tagline: "BSL/SSL · FVG · displacement",
    blurb:
      "Menunggu sweep BSL/SSL, rejection, market structure shift, displacement, lalu retrace ke FVG/order block. Bias memakai struktur H1/M15 jika data cukup.",
  },
  {
    id: "imbalance",
    name: "Liquidity Imbalance",
    tagline: "FVG retrace",
    blurb:
      "Mendeteksi fair value gap tiga-candle lalu menunggu retrace 50% ke zona imbalance sebelum entry.",
  },
  {
    id: "snr",
    name: "SNR",
    tagline: "Break & retest",
    blurb:
      "Menandai swing high/low, menunggu tembusan level, lalu entry pada retest level yang berubah peran.",
  },
  {
    id: "emacross",
    name: "EMA Cross",
    tagline: "Trend following",
    blurb:
      "Cross EMA cepat dan lambat sebagai pemicu, stop berbasis ATR, target kelipatan risk.",
  },
  {
    id: "breakout",
    name: "Price Action Breakout",
    tagline: "Donchian + candle strength",
    blurb:
      "Memasuki breakout high/low lookback hanya saat body candle dominan, close berada di ujung range, dan volume mendukung.",
  },
];

export const BARS_PER_YEAR: Record<Timeframe, number> = {
  "1m": 525_600 * (5 / 7),
  "5m": 105_120 * (5 / 7),
  "15m": 35_040 * (5 / 7),
  "1h": 8_760 * (5 / 7),
};

/* ----------------------------- indicators ----------------------------- */

export function ema(values: number[], period: number): number[] {
  const out = new Array<number>(values.length).fill(NaN);
  if (period <= 0 || values.length === 0) return out;
  const k = 2 / (period + 1);
  let prev = NaN;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    if (i < period - 1) {
      sum += values[i];
      continue;
    }
    if (i === period - 1) {
      sum += values[i];
      prev = sum / period;
      out[i] = prev;
      continue;
    }
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export function sma(values: number[], period: number): number[] {
  const out = new Array<number>(values.length).fill(NaN);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function atr(candles: Candle[], period = 14): number[] {
  const out = new Array<number>(candles.length).fill(NaN);
  if (period <= 0 || candles.length <= period) return out;
  let prev = NaN;
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const p = candles[i - 1];
    const tr = Math.max(c.h - c.l, Math.abs(c.h - p.c), Math.abs(c.l - p.c));
    if (i < period) continue;
    if (i === period) {
      let sum = 0;
      for (let j = 1; j <= period; j++) {
        const cc = candles[j];
        const pp = candles[j - 1];
        sum += Math.max(
          cc.h - cc.l,
          Math.abs(cc.h - pp.c),
          Math.abs(cc.l - pp.c)
        );
      }
      prev = sum / period;
      out[i] = prev;
      continue;
    }
    out[i] = (prev * (period - 1) + tr) / period;
    prev = out[i];
  }
  return out;
}

/** Pivot highs/lows with `k` bars either side. */
export function pivots(candles: Candle[], k = 2) {
  const highs: number[] = [];
  const lows: number[] = [];
  for (let i = k; i < candles.length - k; i++) {
    let isHigh = true;
    let isLow = true;
    for (let j = i - k; j <= i + k; j++) {
      if (j === i) continue;
      if (candles[j].h >= candles[i].h) isHigh = false;
      if (candles[j].l <= candles[i].l) isLow = false;
    }
    if (isHigh) highs.push(i);
    if (isLow) lows.push(i);
  }
  return { highs, lows };
}

/* ----------------------------- simulation ----------------------------- */

export type StrategySignal = {
  side: Side;
  stop: number;
  target: number;
  reason: string;
  ref: number;
};

type Bias = "bullish" | "bearish" | "neutral";

function sessionId(timestamp: number) {
  const hour = new Date(timestamp).getUTCHours();
  const day = new Date(timestamp).toISOString().slice(0, 10);
  if (hour >= 0 && hour < 7) return `${day}:asia`;
  if (hour >= 7 && hour < 13) return `${day}:london`;
  if (hour >= 13 && hour < 21) return `${day}:newyork`;
  return `${day}:off`; // UTC assumption is explicit; callers must normalize timestamps.
}

function higherTimeframeBias(candles: Candle[], end: number): Bias {
  if (end < 8) return "neutral";
  const duration = Math.max(
    60_000,
    candles[Math.min(end, candles.length - 1)].t -
      candles[Math.max(0, end - 1)].t
  );
  const bucketMs = duration <= 5 * 60_000 ? 15 * 60_000 : 60 * 60_000;
  const closes = new Map<number, number>();
  for (let i = 0; i < end; i++)
    closes.set(Math.floor(candles[i].t / bucketMs), candles[i].c);
  const values = [...closes.values()];
  if (values.length < 4) return "neutral";
  const recent = values.slice(-4);
  const slope =
    Math.abs(recent[3] - recent[0]) / Math.max(1, Math.abs(recent[0]));
  // A few monotonic closes are not enough to call an H1/M15 trend on XAU.
  // Require a material move; otherwise keep the bias neutral and let the
  // sweep/MSS/displacement rules decide.
  const material = slope >= 0.0015;
  const up =
    material &&
    recent[3] > recent[2] &&
    recent[2] >= recent[1] &&
    recent[1] >= recent[0];
  const down =
    material &&
    recent[3] < recent[2] &&
    recent[2] <= recent[1] &&
    recent[1] <= recent[0];
  return up ? "bullish" : down ? "bearish" : "neutral";
}

function psychologicalLevels(price: number, step = 50) {
  const base = Math.floor(price / step) * step;
  return [base, base + step, base - step];
}

function liquidityLevels(candles: Candle[], i: number, look: number) {
  const from = Math.max(0, i - look);
  let swingHigh = -Infinity;
  let swingLow = Infinity;
  for (let j = from; j < i; j++) {
    swingHigh = Math.max(swingHigh, candles[j].h);
    swingLow = Math.min(swingLow, candles[j].l);
  }
  const highs: number[] = [];
  const lows: number[] = [];
  for (let j = from; j < i; j++) {
    if (
      Math.abs(candles[j].h - swingHigh) <= Math.max(0.08, swingHigh * 0.00015)
    )
      highs.push(candles[j].h);
    if (Math.abs(candles[j].l - swingLow) <= Math.max(0.08, swingLow * 0.00015))
      lows.push(candles[j].l);
  }
  const session = sessionId(candles[i].t);
  let sessionHigh = -Infinity;
  let sessionLow = Infinity;
  let previousSession = "";
  for (let j = from; j < i; j++) {
    if (sessionId(candles[j].t) === session) {
      sessionHigh = Math.max(sessionHigh, candles[j].h);
      sessionLow = Math.min(sessionLow, candles[j].l);
    }
  }
  for (let j = i - 1; j >= from; j--) {
    const candidate = sessionId(candles[j].t);
    if (candidate !== session) {
      previousSession = candidate;
      break;
    }
  }
  let previousSessionHigh = -Infinity;
  let previousSessionLow = Infinity;
  if (previousSession) {
    for (let j = from; j < i; j++) {
      if (sessionId(candles[j].t) === previousSession) {
        previousSessionHigh = Math.max(previousSessionHigh, candles[j].h);
        previousSessionLow = Math.min(previousSessionLow, candles[j].l);
      }
    }
  }
  const psych = psychologicalLevels(candles[i].c);
  const bsl = Math.max(
    swingHigh,
    ...highs,
    sessionHigh,
    previousSessionHigh,
    ...psych.filter(level => level > candles[i].c)
  );
  const ssl = Math.min(
    swingLow,
    ...lows,
    sessionLow,
    previousSessionLow,
    ...psych.filter(level => level < candles[i].c)
  );
  return { bsl, ssl };
}

export function buildStrategySignals(
  candles: Candle[],
  cfg: BacktestConfig
): (StrategySignal | null)[] {
  const n = candles.length;
  const signals = new Array<StrategySignal | null>(n).fill(null);
  const p = cfg.params;
  const atrSeries = atr(candles, 14);
  const closes = candles.map(c => c.c);

  if (cfg.strategy === "emacross") {
    const fast = ema(closes, Math.max(2, p.fastEma));
    const slow = ema(closes, Math.max(3, p.slowEma));
    for (let i = 1; i < n; i++) {
      if (
        !Number.isFinite(fast[i]) ||
        !Number.isFinite(slow[i]) ||
        !Number.isFinite(atrSeries[i])
      )
        continue;
      const crossedUp = fast[i - 1] <= slow[i - 1] && fast[i] > slow[i];
      const crossedDown = fast[i - 1] >= slow[i - 1] && fast[i] < slow[i];
      const risk = atrSeries[i] * p.atrMult;
      if (risk <= 0) continue;
      if (crossedUp)
        signals[i] = {
          side: "buy",
          stop: candles[i].c - risk,
          target: candles[i].c + risk * p.rr,
          reason: "EMA cross up",
          ref: candles[i].c,
        };
      if (crossedDown)
        signals[i] = {
          side: "sell",
          stop: candles[i].c + risk,
          target: candles[i].c - risk * p.rr,
          reason: "EMA cross down",
          ref: candles[i].c,
        };
    }
    return signals;
  }

  if (cfg.strategy === "orderflow") {
    const look = Math.max(5, Math.round(p.lookback));
    const volAvg = sma(
      candles.map(c => c.v),
      look
    );
    const highest = new Array<number>(n).fill(NaN);
    const lowest = new Array<number>(n).fill(NaN);
    for (let i = look; i < n; i++) {
      let hi = -Infinity;
      let lo = Infinity;
      for (let j = i - look; j < i; j++) {
        if (candles[j].h > hi) hi = candles[j].h;
        if (candles[j].l < lo) lo = candles[j].l;
      }
      highest[i] = hi;
      lowest[i] = lo;
    }
    for (let i = look; i < n; i++) {
      const c = candles[i];
      const range = c.h - c.l;
      if (
        range <= 0 ||
        !Number.isFinite(volAvg[i]) ||
        !Number.isFinite(atrSeries[i])
      )
        continue;
      const closePos = (c.c - c.l) / range;
      const volumeOk = c.v >= volAvg[i] * p.volMult;
      const risk = atrSeries[i] * p.atrMult;
      if (risk <= 0) continue;
      if (c.c > highest[i] && volumeOk && closePos > 0.6) {
        signals[i] = {
          side: "buy",
          stop: c.c - risk,
          target: c.c + risk * p.rr,
          reason: `Breakout ${look}b + volume ${(c.v / volAvg[i]).toFixed(1)}x`,
          ref: c.c,
        };
      } else if (c.c < lowest[i] && volumeOk && closePos < 0.4) {
        signals[i] = {
          side: "sell",
          stop: c.c + risk,
          target: c.c - risk * p.rr,
          reason: `Breakdown ${look}b + volume ${(c.v / volAvg[i]).toFixed(1)}x`,
          ref: c.c,
        };
      }
    }
    return signals;
  }

  if (cfg.strategy === "liquidity") {
    const look = Math.max(8, Math.round(p.lookback));
    // Liquidity is found over the wider lookback, but MSS is a local
    // structure break after the sweep. Using the entire liquidity lookback
    // here made confirmation require an unrealistic break of the old range.
    const structureLook = Math.max(3, Math.min(8, Math.round(look / 2)));
    // Give the post-sweep displacement/retrace enough bars on M5/M15 while
    // keeping a hard cap so stale setups cannot turn into late entries.
    const maxWait = Math.min(12, Math.max(4, Math.round(p.atrMult * 8)));
    type Sweep = {
      side: Side;
      index: number;
      extreme: number;
      level: number;
      bias: Bias;
      mssIndex?: number;
      zoneLo?: number;
      zoneHi?: number;
      entry?: number;
      target?: number;
      stop?: number;
      hasFvg?: boolean;
    };
    const sweeps: Sweep[] = [];
    for (let i = look; i < n; i++) {
      const c = candles[i];
      const atrNow = atrSeries[i];
      if (!Number.isFinite(atrNow) || atrNow <= 0) continue;
      const { bsl, ssl } = liquidityLevels(candles, i, look);
      const range = c.h - c.l;
      if (range <= 0) continue;
      const closePos = (c.c - c.l) / range;
      const rejectionBuffer = atrNow * 0.08;
      // A wick through liquidity that closes back inside is a sweep; a close
      // beyond the level is a breakout and is intentionally ignored here.
      if (
        Number.isFinite(ssl) &&
        c.l < ssl - rejectionBuffer &&
        c.c > ssl &&
        closePos >= 0.45
      ) {
        sweeps.push({
          side: "buy",
          index: i,
          extreme: c.l,
          level: ssl,
          bias: higherTimeframeBias(candles, i),
        });
      } else if (
        Number.isFinite(bsl) &&
        c.h > bsl + rejectionBuffer &&
        c.c < bsl &&
        closePos <= 0.55
      ) {
        sweeps.push({
          side: "sell",
          index: i,
          extreme: c.h,
          level: bsl,
          bias: higherTimeframeBias(candles, i),
        });
      }

      for (let s = sweeps.length - 1; s >= 0; s--) {
        const sweep = sweeps[s];
        if (i <= sweep.index || i - sweep.index > maxWait) {
          if (i - sweep.index > maxWait) sweeps.splice(s, 1);
          continue;
        }
        const bar = candles[i];
        const priorFrom = Math.max(sweep.index - structureLook, 0);
        let structure = sweep.side === "buy" ? -Infinity : Infinity;
        for (let j = priorFrom; j < sweep.index; j++) {
          structure =
            sweep.side === "buy"
              ? Math.max(structure, candles[j].h)
              : Math.min(structure, candles[j].l);
        }
        if (sweep.mssIndex && i > sweep.mssIndex) {
          const entry = sweep.entry!;
          const touched =
            sweep.side === "buy"
              ? bar.l <= sweep.zoneHi! &&
                bar.h >= sweep.zoneLo! &&
                bar.c >= entry
              : bar.h >= sweep.zoneLo! &&
                bar.l <= sweep.zoneHi! &&
                bar.c <= entry;
          if (touched) {
            signals[i] = {
              side: sweep.side,
              stop: sweep.stop!,
              target: sweep.target!,
              reason: `${sweep.side === "buy" ? "SSL" : "BSL"} sweep → ${sweep.side === "buy" ? "bullish" : "bearish"} MSS + displacement → ${sweep.hasFvg ? "FVG" : "order block"} retrace`,
              ref: entry,
            };
            sweeps.splice(s, 1);
          }
          continue;
        }
        const body = Math.abs(bar.c - bar.o);
        const displacement =
          body >= atrNow * 0.5 &&
          (sweep.side === "buy" ? bar.c > bar.o : bar.c < bar.o);
        const mss =
          sweep.side === "buy" ? bar.c > structure : bar.c < structure;
        const biasAllows =
          sweep.bias === "neutral" ||
          (sweep.side === "buy"
            ? sweep.bias === "bullish"
            : sweep.bias === "bearish");
        if (!mss || !displacement || !biasAllows) continue;

        // The displacement candle itself must create a three-candle FVG. If
        // it does not, use the last opposite candle as a conservative order
        // block and wait for a retrace; no immediate spike entry is allowed.
        const fvgLo =
          sweep.side === "buy" && i >= 2
            ? candles[i - 2].h
            : sweep.side === "sell" && i >= 2
              ? candles[i].h
              : NaN;
        const fvgHi =
          sweep.side === "buy" && i >= 2
            ? candles[i].l
            : sweep.side === "sell" && i >= 2
              ? candles[i - 2].l
              : NaN;
        const hasFvg =
          Number.isFinite(fvgLo) && Number.isFinite(fvgHi) && fvgHi > fvgLo;
        const zoneLo = hasFvg ? Math.min(fvgLo, fvgHi) : Math.min(bar.o, bar.c);
        const zoneHi = hasFvg ? Math.max(fvgLo, fvgHi) : Math.max(bar.o, bar.c);
        if (
          !Number.isFinite(zoneLo) ||
          !Number.isFinite(zoneHi) ||
          zoneHi <= zoneLo
        )
          continue;
        const entry = (zoneLo + zoneHi) / 2;
        const stop =
          sweep.side === "buy"
            ? sweep.extreme - atrNow * 0.25
            : sweep.extreme + atrNow * 0.25;
        const risk = Math.abs(entry - stop);
        if (risk <= 0 || !Number.isFinite(risk)) continue;
        const { bsl, ssl } = liquidityLevels(candles, sweep.index, look * 2);
        const liquidityTarget = sweep.side === "buy" ? bsl : ssl;
        const target =
          sweep.side === "buy" && liquidityTarget > entry + risk
            ? liquidityTarget
            : sweep.side === "sell" && liquidityTarget < entry - risk
              ? liquidityTarget
              : sweep.side === "buy"
                ? entry + risk * p.rr
                : entry - risk * p.rr;
        sweep.mssIndex = i;
        sweep.zoneLo = zoneLo;
        sweep.zoneHi = zoneHi;
        sweep.entry = entry;
        sweep.stop = stop;
        sweep.target = target;
        sweep.hasFvg = hasFvg;
      }
    }
    return signals;
  }

  if (cfg.strategy === "breakout") {
    const look = Math.max(5, Math.round(p.lookback));
    const volAvg = sma(
      candles.map(c => c.v),
      look
    );
    for (let i = look; i < n; i++) {
      const c = candles[i];
      const range = c.h - c.l;
      const body = Math.abs(c.c - c.o);
      if (
        range <= 0 ||
        !Number.isFinite(volAvg[i]) ||
        !Number.isFinite(atrSeries[i])
      )
        continue;

      let priorHigh = -Infinity;
      let priorLow = Infinity;
      for (let j = i - look; j < i; j++) {
        priorHigh = Math.max(priorHigh, candles[j].h);
        priorLow = Math.min(priorLow, candles[j].l);
      }

      const bodyRatio = body / range;
      const closePos = (c.c - c.l) / range;
      const volumeOk = c.v >= volAvg[i] * p.volMult;
      const candleStrength = bodyRatio >= 0.55;
      if (!volumeOk || !candleStrength) continue;

      if (c.c > priorHigh && c.o <= priorHigh && closePos >= 0.7) {
        const stop =
          priorHigh - atrSeries[i] * Math.max(0.35, p.atrMult * 0.35);
        const risk = c.c - stop;
        if (risk > 0) {
          signals[i] = {
            side: "buy",
            stop,
            target: c.c + risk * p.rr,
            reason: `Bullish breakout ${look}b · body ${(bodyRatio * 100).toFixed(0)}%`,
            ref: c.c,
          };
        }
      } else if (c.c < priorLow && c.o >= priorLow && closePos <= 0.3) {
        const stop = priorLow + atrSeries[i] * Math.max(0.35, p.atrMult * 0.35);
        const risk = stop - c.c;
        if (risk > 0) {
          signals[i] = {
            side: "sell",
            stop,
            target: c.c - risk * p.rr,
            reason: `Bearish breakout ${look}b · body ${(bodyRatio * 100).toFixed(0)}%`,
            ref: c.c,
          };
        }
      }
    }
    return signals;
  }

  if (cfg.strategy === "imbalance") {
    type Gap = { side: Side; lo: number; hi: number; born: number };
    const gaps: Gap[] = [];
    const maxAge = Math.max(10, Math.round(p.lookback)) * 2;
    for (let i = 2; i < n; i++) {
      // resolve fills first (using this bar's range)
      const bar = candles[i];
      for (let g = gaps.length - 1; g >= 0; g--) {
        const gap = gaps[g];
        const mid = (gap.lo + gap.hi) / 2;
        if (i - gap.born > maxAge) {
          gaps.splice(g, 1);
          continue;
        }
        if (gap.side === "buy" && bar.l <= mid && bar.h >= gap.lo) {
          if (!signals[i] && Number.isFinite(atrSeries[i])) {
            const stop = Math.min(gap.lo, bar.l) - atrSeries[i] * 0.25;
            const entry = mid;
            signals[i] = {
              side: "buy",
              stop,
              target: entry + (entry - stop) * p.rr,
              reason: "FVG bullish retrace 50%",
              ref: entry,
            };
          }
          gaps.splice(g, 1);
          continue;
        }
        if (gap.side === "sell" && bar.h >= mid && bar.l <= gap.hi) {
          if (!signals[i] && Number.isFinite(atrSeries[i])) {
            const stop = Math.max(gap.hi, bar.h) + atrSeries[i] * 0.25;
            const entry = mid;
            signals[i] = {
              side: "sell",
              stop,
              target: entry - (stop - entry) * p.rr,
              reason: "FVG bearish retrace 50%",
              ref: entry,
            };
          }
          gaps.splice(g, 1);
          continue;
        }
        // invalidate when structure closes beyond the gap
        if (
          (gap.side === "buy" && bar.c < gap.lo) ||
          (gap.side === "sell" && bar.c > gap.hi)
        )
          gaps.splice(g, 1);
      }

      // create new gaps from the last three candles
      const a = candles[i - 2];
      const c = candles[i];
      if (c.l > a.h) gaps.push({ side: "buy", lo: a.h, hi: c.l, born: i });
      if (c.h < a.l) gaps.push({ side: "sell", lo: c.h, hi: a.l, born: i });
      if (gaps.length > 6) gaps.shift();
    }
    return signals;
  }

  // SNR — break & retest of swing levels
  const { highs, lows } = pivots(candles, 2);
  type Level = {
    price: number;
    kind: "res" | "sup";
    broken: boolean;
    born: number;
    tested: boolean;
  };
  const levels: Level[] = [];
  let hiPtr = 0;
  let loPtr = 0;
  const tolerance = 0.0006;
  for (let i = 1; i < n; i++) {
    const bar = candles[i];
    while (hiPtr < highs.length && highs[hiPtr] < i - 1) {
      levels.push({
        price: candles[highs[hiPtr]].h,
        kind: "res",
        broken: false,
        born: highs[hiPtr],
        tested: false,
      });
      hiPtr++;
    }
    while (loPtr < lows.length && lows[loPtr] < i - 1) {
      levels.push({
        price: candles[lows[loPtr]].l,
        kind: "sup",
        broken: false,
        born: lows[loPtr],
        tested: false,
      });
      loPtr++;
    }
    if (levels.length > 12) levels.splice(0, levels.length - 12);

    for (const lv of levels) {
      if (i - lv.born > 240) continue;
      const near = Math.abs(bar.c - lv.price) / lv.price < tolerance * 3;
      if (lv.kind === "res") {
        if (!lv.broken && bar.c > lv.price * (1 + tolerance)) {
          lv.broken = true;
          lv.tested = false;
        } else if (
          lv.broken &&
          !lv.tested &&
          bar.l <= lv.price * (1 + tolerance) &&
          bar.c > lv.price &&
          near
        ) {
          lv.tested = true;
          if (!signals[i] && Number.isFinite(atrSeries[i])) {
            const stop =
              lv.price - atrSeries[i] * Math.max(0.6, p.atrMult * 0.5);
            signals[i] = {
              side: "buy",
              stop,
              target: lv.price + (lv.price - stop) * p.rr,
              reason: `Retest resistance ${lv.price.toFixed(2)}`,
              ref: lv.price,
            };
          }
        }
      } else {
        if (!lv.broken && bar.c < lv.price * (1 - tolerance)) {
          lv.broken = true;
          lv.tested = false;
        } else if (
          lv.broken &&
          !lv.tested &&
          bar.h >= lv.price * (1 - tolerance) &&
          bar.c < lv.price &&
          near
        ) {
          lv.tested = true;
          if (!signals[i] && Number.isFinite(atrSeries[i])) {
            const stop =
              lv.price + atrSeries[i] * Math.max(0.6, p.atrMult * 0.5);
            signals[i] = {
              side: "sell",
              stop,
              target: lv.price - (stop - lv.price) * p.rr,
              reason: `Retest support ${lv.price.toFixed(2)}`,
              ref: lv.price,
            };
          }
        }
      }
    }
  }
  return signals;
}

export function simulate(
  candles: Candle[],
  config: BacktestConfig
): BacktestResult {
  const startedAt = Date.now();
  const n = candles.length;
  const signals = buildStrategySignals(candles, config);
  const spread = Math.max(0, config.spread);
  const commission = Math.max(0, config.commissionPerLot);

  let balance = config.balance;
  const trades: Trade[] = [];
  const equity: number[] = [];
  const bars: BarState[] = [];
  let pos: (OpenPosition & { risk: number }) | null = null;
  let pending: {
    side: Side;
    stop: number;
    target: number;
    reason: string;
    ref: number;
  } | null = null;
  let barsInMarket = 0;

  const execEntry = (side: Side, price: number) =>
    side === "buy" ? price + spread / 2 : price - spread / 2;
  const execExit = (side: Side, price: number) =>
    side === "buy" ? price - spread / 2 : price + spread / 2;

  for (let i = 0; i < n; i++) {
    const bar = candles[i];
    const closedNow: number[] = [];

    // 1. pending entry from the previous close, filled at this bar's open.
    //    Stops/targets are re-anchored to the actual fill so a gap can never
    //    leave the target behind the entry price.
    if (!pos && pending) {
      const entry = execEntry(pending.side, bar.o);
      const rawRisk = Math.abs(pending.ref - pending.stop);
      if (rawRisk > 0.05) {
        const isBuy = pending.side === "buy";
        const sl = isBuy ? entry - rawRisk : entry + rawRisk;
        const tp = isBuy
          ? entry + rawRisk * config.params.rr
          : entry - rawRisk * config.params.rr;
        const riskCash = (balance * config.params.riskPct) / 100;
        let lots = riskCash / (rawRisk * CONTRACT);
        lots = Math.min(
          MAX_LOTS,
          Math.max(MIN_LOTS, Math.round(lots * 100) / 100)
        );
        const marginNeeded = (lots * CONTRACT * entry) / 100;
        if (marginNeeded <= balance * 0.9) {
          pos = {
            side: pending.side,
            entry,
            sl,
            tp,
            lots,
            entryIndex: i,
            risk: rawRisk,
          };
        }
      }
      pending = null;
    }

    // 2. manage the open position against this bar
    if (pos) {
      barsInMarket++;
      const isBuy = pos.side === "buy";
      const slHit = isBuy ? bar.l <= pos.sl : bar.h >= pos.sl;
      const tpHit = isBuy ? bar.h >= pos.tp : bar.l <= pos.tp;
      let exit: { price: number; reason: "TP" | "SL" | "END" } | null = null;
      if (slHit) {
        // gap through the stop fills at the open
        const fill = isBuy ? Math.min(bar.o, pos.sl) : Math.max(bar.o, pos.sl);
        exit = { price: fill, reason: "SL" };
      } else if (tpHit) {
        // gap through the target fills at the open, not at the target
        const fill = isBuy ? Math.max(bar.o, pos.tp) : Math.min(bar.o, pos.tp);
        exit = { price: fill, reason: "TP" };
      } else if (i === n - 1) {
        exit = { price: bar.c, reason: "END" };
      }
      if (exit) {
        const exitPrice = execExit(pos.side, exit.price);
        const gross =
          (exitPrice - pos.entry) * (isBuy ? 1 : -1) * pos.lots * CONTRACT;
        const fees = commission * pos.lots * 2;
        const pnl = gross - fees;
        balance += pnl;
        const trade: Trade = {
          id: trades.length + 1,
          side: pos.side,
          entryIndex: pos.entryIndex,
          exitIndex: i,
          entryTime: candles[pos.entryIndex].t,
          exitTime: bar.t,
          entry: round2(pos.entry),
          exit: round2(exitPrice),
          sl: round2(pos.sl),
          tp: round2(pos.tp),
          lots: pos.lots,
          pnl: round2(pnl),
          pnlPct: round2((pnl / Math.max(1, balance - pnl)) * 100),
          reason: exit.reason,
          balance: round2(balance),
          bars: i - pos.entryIndex + 1,
        };
        trades.push(trade);
        closedNow.push(trade.id);
        pos = null;
      }
    }

    // 3. equity mark-to-market at the close
    const floating = pos
      ? (bar.c - pos.entry) *
        (pos.side === "buy" ? 1 : -1) *
        pos.lots *
        CONTRACT
      : 0;
    const eq = balance + floating;
    equity.push(round2(eq));

    bars.push({
      equity: round2(eq),
      pos: pos
        ? {
            side: pos.side,
            entry: pos.entry,
            sl: pos.sl,
            tp: pos.tp,
            lots: pos.lots,
            entryIndex: pos.entryIndex,
          }
        : null,
      closed: closedNow,
    });

    // 4. arm a signal for the next bar (skip the very last bar)
    if (!pos && i < n - 1 && signals[i]) {
      pending = signals[i]!;
    }
  }

  const metrics = computeMetrics(
    equity,
    trades,
    config.balance,
    config.interval,
    barsInMarket,
    candles.map(c => c.t)
  );

  return { config, trades, bars, equity, metrics, candles, startedAt };
}

/** Metrics for a (possibly partial) equity series — also used during playback. */
export function computeMetrics(
  equity: number[],
  trades: Trade[],
  initial: number,
  interval: Timeframe,
  barsInMarket = 0,
  times?: number[]
): Metrics {
  const wins = trades.filter(t => t.pnl > 0);
  const losses = trades.filter(t => t.pnl <= 0);
  const grossWin = wins.reduce((s, t) => s + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));
  const finalEquity = equity.length ? equity[equity.length - 1] : initial;

  let peak = initial;
  let maxDD = 0;
  let maxDDPct = 0;
  for (const eq of equity) {
    if (eq > peak) peak = eq;
    const dd = peak - eq;
    if (dd > maxDD) maxDD = dd;
    const ddPct = peak > 0 ? (dd / peak) * 100 : 0;
    if (ddPct > maxDDPct) maxDDPct = ddPct;
  }

  // Sharpe on daily equity returns (annualized with √252). Per-bar returns would
  // understate volatility because most bars carry no position.
  let sharpe = NaN;
  if (times && times.length === equity.length && equity.length > 2) {
    const daily: number[] = [];
    let day = -1;
    for (let i = 0; i < times.length; i++) {
      const d = Math.floor(times[i] / 86_400_000);
      if (d !== day) {
        daily.push(equity[i]);
        day = d;
      } else {
        daily[daily.length - 1] = equity[i];
      }
    }
    const rets: number[] = [];
    for (let i = 1; i < daily.length; i++) {
      if (daily[i - 1] > 0) rets.push((daily[i] - daily[i - 1]) / daily[i - 1]);
    }
    if (rets.length >= 2) {
      const m = rets.reduce((s, r) => s + r, 0) / rets.length;
      const sd = Math.sqrt(
        rets.reduce((s, r) => s + (r - m) ** 2, 0) / rets.length
      );
      sharpe = sd > 0 ? (m / sd) * Math.sqrt(252) : 0;
    } else {
      sharpe = NaN; // not enough daily observations to annualize
    }
  }

  return {
    netProfit: round2(finalEquity - initial),
    returnPct: round2(((finalEquity - initial) / initial) * 100),
    trades: trades.length,
    wins: wins.length,
    losses: losses.length,
    winRate: trades.length ? round2((wins.length / trades.length) * 100) : 0,
    profitFactor:
      grossLoss > 0 ? round2(grossWin / grossLoss) : grossWin > 0 ? 99 : 0,
    maxDrawdown: round2(maxDD),
    maxDrawdownPct: round2(maxDDPct),
    sharpe: Number.isFinite(sharpe) ? round2(sharpe) : NaN,
    avgWin: wins.length ? round2(grossWin / wins.length) : 0,
    avgLoss: losses.length ? round2(-grossLoss / losses.length) : 0,
    expectancy: trades.length
      ? round2((grossWin - grossLoss) / trades.length)
      : 0,
    bestTrade: trades.length ? Math.max(...trades.map(t => t.pnl)) : 0,
    worstTrade: trades.length ? Math.min(...trades.map(t => t.pnl)) : 0,
    finalEquity: round2(finalEquity),
    barsUsed: equity.length,
    exposure: equity.length ? round2((barsInMarket / equity.length) * 100) : 0,
  };
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}
