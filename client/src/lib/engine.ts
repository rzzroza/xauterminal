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

export const STRATEGY_IDS = [
  "orderflow",
  "liquidity",
  "imbalance",
  "snr",
  "emacross",
  "breakout",
  "emastoch",
  "orderblock",
  "bbmr",
  "volbreakout",
  "trendpullback",
  "srreversal",
  "macdtrend",
  "fibconfluence",
  "topdown",
] as const;

export type StrategyId = (typeof STRATEGY_IDS)[number];

export function isStrategyId(value: unknown): value is StrategyId {
  return (
    typeof value === "string" &&
    (STRATEGY_IDS as readonly string[]).includes(value)
  );
}

export type StrategyParams = {
  riskPct: number;
  rr: number;
  fastEma: number;
  slowEma: number;
  lookback: number;
  volMult: number;
  atrMult: number;
  /** EMA scalping 5/13, terpisah dari EMA Cross 9/21. */
  scalpFast: number;
  scalpSlow: number;
  stochPeriod: number;
  stochSmooth: number;
  stochLow: number;
  stochHigh: number;
  bbPeriod: number;
  bbStd: number;
  rsiPeriod: number;
  rsiLow: number;
  rsiHigh: number;
  adxPeriod: number;
  adxMin: number;
  trendFast: number;
  trendSlow: number;
  macdFast: number;
  macdSlow: number;
  macdSignal: number;
  fibLow: number;
  fibHigh: number;
  /** Filter spike volatilitas sebagai proksi berita; 0 = nonaktif. */
  newsAtrMult: number;
};

export const DEFAULT_PARAMS: StrategyParams = {
  riskPct: 1,
  rr: 2,
  fastEma: 9,
  slowEma: 21,
  lookback: 20,
  volMult: 1.4,
  atrMult: 1.5,
  scalpFast: 5,
  scalpSlow: 13,
  stochPeriod: 14,
  stochSmooth: 3,
  stochLow: 20,
  stochHigh: 80,
  bbPeriod: 20,
  bbStd: 2,
  rsiPeriod: 14,
  rsiLow: 30,
  rsiHigh: 70,
  adxPeriod: 14,
  adxMin: 25,
  trendFast: 50,
  trendSlow: 200,
  macdFast: 12,
  macdSlow: 26,
  macdSignal: 9,
  fibLow: 0.5,
  fibHigh: 0.618,
  newsAtrMult: 2.5,
};

export type ParamKey = keyof StrategyParams;

export type ParamDef = {
  label: string;
  hint?: string;
  min: number;
  max: number;
  integer?: boolean;
};

export const PARAM_DEFS: Record<ParamKey, ParamDef> = {
  riskPct: { label: "Risiko / trade", hint: "%", min: 0.1, max: 100 },
  rr: { label: "Risk : Reward", hint: "R", min: 0.5, max: 20 },
  fastEma: { label: "EMA cepat", min: 2, max: 400, integer: true },
  slowEma: { label: "EMA lambat", min: 3, max: 400, integer: true },
  lookback: { label: "Lookback", hint: "bar", min: 3, max: 240, integer: true },
  volMult: { label: "Filter volume", hint: "×", min: 0.2, max: 10 },
  atrMult: { label: "ATR stop", hint: "×ATR", min: 0.2, max: 10 },
  scalpFast: { label: "EMA scalp cepat", min: 2, max: 50, integer: true },
  scalpSlow: { label: "EMA scalp lambat", min: 3, max: 100, integer: true },
  stochPeriod: {
    label: "Periode stochastic",
    hint: "bar",
    min: 2,
    max: 100,
    integer: true,
  },
  stochSmooth: {
    label: "Smoothing stochastic",
    hint: "bar",
    min: 1,
    max: 20,
    integer: true,
  },
  stochLow: { label: "Stoch oversold", hint: "%", min: 1, max: 49 },
  stochHigh: { label: "Stoch overbought", hint: "%", min: 51, max: 99 },
  bbPeriod: {
    label: "Periode Bollinger",
    hint: "bar",
    min: 5,
    max: 100,
    integer: true,
  },
  bbStd: { label: "Bollinger deviasi", hint: "σ", min: 0.5, max: 5 },
  rsiPeriod: {
    label: "Periode RSI",
    hint: "bar",
    min: 2,
    max: 100,
    integer: true,
  },
  rsiLow: { label: "RSI oversold", hint: "%", min: 1, max: 49 },
  rsiHigh: { label: "RSI overbought", hint: "%", min: 51, max: 99 },
  adxPeriod: {
    label: "Periode ADX",
    hint: "bar",
    min: 2,
    max: 100,
    integer: true,
  },
  adxMin: { label: "Batas ADX trending", hint: "ADX", min: 5, max: 60 },
  trendFast: {
    label: "EMA tren cepat",
    hint: "bar",
    min: 5,
    max: 200,
    integer: true,
  },
  trendSlow: {
    label: "EMA tren lambat",
    hint: "bar",
    min: 20,
    max: 400,
    integer: true,
  },
  macdFast: { label: "MACD cepat", min: 2, max: 100, integer: true },
  macdSlow: { label: "MACD lambat", min: 3, max: 200, integer: true },
  macdSignal: {
    label: "MACD signal",
    hint: "bar",
    min: 2,
    max: 100,
    integer: true,
  },
  fibLow: { label: "Fib retrace atas", hint: "rasio", min: 0.1, max: 0.9 },
  fibHigh: { label: "Fib retrace bawah", hint: "rasio", min: 0.1, max: 0.95 },
  newsAtrMult: {
    label: "Filter spike berita",
    hint: "×ATR",
    min: 0,
    max: 10,
  },
};

export const PARAM_KEYS = Object.keys(PARAM_DEFS) as ParamKey[];

/**
 * Field yang relevan per strategi. Risiko, R:R, saldo, spread, dan komisi
 * ditampilkan di luar daftar ini karena berlaku untuk semua strategi.
 */
export const STRATEGY_PARAM_KEYS: Record<StrategyId, ParamKey[]> = {
  orderflow: ["lookback", "volMult", "atrMult"],
  liquidity: ["lookback", "atrMult"],
  imbalance: ["lookback", "atrMult"],
  snr: ["lookback", "atrMult"],
  emacross: ["fastEma", "slowEma", "atrMult"],
  breakout: ["lookback", "volMult", "atrMult"],
  emastoch: [
    "scalpFast",
    "scalpSlow",
    "stochPeriod",
    "stochSmooth",
    "stochLow",
    "stochHigh",
    "lookback",
    "newsAtrMult",
  ],
  orderblock: ["lookback", "atrMult", "newsAtrMult"],
  bbmr: [
    "bbPeriod",
    "bbStd",
    "rsiPeriod",
    "rsiLow",
    "rsiHigh",
    "adxPeriod",
    "adxMin",
    "atrMult",
  ],
  volbreakout: ["lookback", "volMult", "atrMult", "newsAtrMult"],
  trendpullback: ["trendFast", "trendSlow", "atrMult"],
  srreversal: ["lookback", "atrMult", "newsAtrMult"],
  macdtrend: ["macdFast", "macdSlow", "macdSignal", "trendSlow", "atrMult"],
  fibconfluence: [
    "lookback",
    "trendFast",
    "trendSlow",
    "fibLow",
    "fibHigh",
    "atrMult",
  ],
  topdown: ["lookback", "trendSlow", "atrMult"],
};

const clamp = (n: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, n));

/**
 * Parameter dari localStorage/database lama bisa saja tidak punya field baru.
 * Semua nilai dinormalisasi agar engine tidak pernah menerima NaN/Infinity,
 * periode nol, atau pasangan threshold yang terbalik.
 */
export function normalizeParams(
  input?: Partial<StrategyParams> | null
): StrategyParams {
  const src = (input ?? {}) as Partial<Record<ParamKey, unknown>>;
  const pick = (key: ParamKey) => {
    const def = PARAM_DEFS[key];
    const raw = Number(src[key]);
    const fallback = DEFAULT_PARAMS[key];
    const value = Number.isFinite(raw) ? raw : fallback;
    const bounded = clamp(value, def.min, def.max);
    return def.integer ? Math.round(bounded) : bounded;
  };
  const out: StrategyParams = {
    riskPct: pick("riskPct"),
    rr: pick("rr"),
    fastEma: pick("fastEma"),
    slowEma: pick("slowEma"),
    lookback: pick("lookback"),
    volMult: pick("volMult"),
    atrMult: pick("atrMult"),
    scalpFast: pick("scalpFast"),
    scalpSlow: pick("scalpSlow"),
    stochPeriod: pick("stochPeriod"),
    stochSmooth: pick("stochSmooth"),
    stochLow: pick("stochLow"),
    stochHigh: pick("stochHigh"),
    bbPeriod: pick("bbPeriod"),
    bbStd: pick("bbStd"),
    rsiPeriod: pick("rsiPeriod"),
    rsiLow: pick("rsiLow"),
    rsiHigh: pick("rsiHigh"),
    adxPeriod: pick("adxPeriod"),
    adxMin: pick("adxMin"),
    trendFast: pick("trendFast"),
    trendSlow: pick("trendSlow"),
    macdFast: pick("macdFast"),
    macdSlow: pick("macdSlow"),
    macdSignal: pick("macdSignal"),
    fibLow: pick("fibLow"),
    fibHigh: pick("fibHigh"),
    newsAtrMult: pick("newsAtrMult"),
  };

  if (out.scalpFast >= out.scalpSlow) out.scalpFast = out.scalpSlow - 1;
  if (out.fastEma >= out.slowEma) out.fastEma = out.slowEma - 1;
  if (out.stochLow >= out.stochHigh) {
    out.stochLow = 20;
    out.stochHigh = 80;
  }
  if (out.rsiLow >= out.rsiHigh) {
    out.rsiLow = 30;
    out.rsiHigh = 70;
  }
  if (out.trendFast >= out.trendSlow) out.trendFast = out.trendSlow - 1;
  if (out.macdFast >= out.macdSlow) out.macdFast = out.macdSlow - 1;
  if (out.fibLow >= out.fibHigh) {
    out.fibLow = 0.5;
    out.fibHigh = 0.618;
  }
  return out;
}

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

export function calculateBacktestLots(
  balance: number,
  riskPct: number,
  stopDistance: number
) {
  if (
    !Number.isFinite(balance) ||
    !Number.isFinite(riskPct) ||
    !Number.isFinite(stopDistance) ||
    balance <= 0 ||
    riskPct <= 0 ||
    stopDistance <= 0
  ) {
    return 0;
  }
  const rawLots = (balance * (riskPct / 100)) / (stopDistance * CONTRACT);
  const lots = Math.floor((rawLots + 1e-9) * 100) / 100;
  return lots < MIN_LOTS ? 0 : Math.min(MAX_LOTS, lots);
}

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
  {
    id: "emastoch",
    name: "Scalping EMA 5/13 + Stoch",
    tagline: "cross + oversold/overbought",
    blurb:
      "Cross EMA 5/13 dikonfirmasi stochastic keluar dari oversold/overbought. Hanya sesi likuid, stop di swing terakhir, target minimal 3 pip. Filter spike berita berupa proksi volatilitas, bukan kalender berita.",
  },
  {
    id: "orderblock",
    name: "Price Action Order Block",
    tagline: "SMC · displacement · retest",
    blurb:
      "Menandai order block terakhir sebelum displacement, menunggu retrace ke zona di timeframe eksekusi, lalu entry hanya saat pin bar/engulfing muncul. Stop di luar zona, target likuiditas berikutnya.",
  },
  {
    id: "bbmr",
    name: "Bollinger + RSI Mean Reversion",
    tagline: "BB 20/2 · RSI ekstrem · ADX",
    blurb:
      "Entry saat harga menyentuh band luar Bollinger(20,2) dengan RSI ekstrem dan pasar tidak sedang trending kuat (ADX di bawah batas). Stop di luar wick, target middle band.",
  },
  {
    id: "volbreakout",
    name: "Breakout Momentum + Volume",
    tagline: "range sempit · body besar · tick volume",
    blurb:
      "Menunggu konsolidasi sempit, breakout dengan body dominan dan lonjakan volume, lalu entry pada retest level breakout. Stop di seberang range, target lebar range dikali R:R.",
  },
  {
    id: "trendpullback",
    name: "Trend Pullback EMA 50/200",
    tagline: "tren besar · pullback ke EMA50",
    blurb:
      "Arah tren dari EMA50 vs EMA200, entry saat pullback ke EMA50 dengan candle konfirmasi. Stop di swing terakhir, target 1:2. Lemah saat sideways karena tren tidak tegas.",
  },
  {
    id: "srreversal",
    name: "Reversal Candle di S/R",
    tagline: "support/resistance · pin/engulfing",
    blurb:
      "Menandai level swing signifikan, menunggu pin bar/engulfing di level tersebut, dan memfilter dengan bias timeframe lebih tinggi. Stop di luar wick, target level S/R berikutnya.",
  },
  {
    id: "macdtrend",
    name: "MACD Momentum + Filter HTF",
    tagline: "MACD cross · bias 4× TF",
    blurb:
      "Bias dari EMA timeframe 4× lebih tinggi, entry saat histogram MACD cross searah bias. Stop di swing, target 1:2. Mengurangi sinyal lawan arah tren utama.",
  },
  {
    id: "fibconfluence",
    name: "Fibonacci Confluence",
    tagline: "50–61.8% · EMA · S/R",
    blurb:
      "Menarik Fibonacci dari swing terakhir dan mencari retracement 50–61.8% yang berimpit EMA/S/R. Entry setelah candle reversal, stop di luar 78.6%, target swing 0% atau extension.",
  },
  {
    id: "topdown",
    name: "Top-Down Multi-Timeframe",
    tagline: "HTF bias · zona 15m · timing TF kecil",
    blurb:
      "Timeframe tinggi menentukan bias, zona S/R/order block dari 15m menjadi area entry, dan timeframe eksekusi memberi konfirmasi. Stop ketat mengikuti struktur eksekusi, target level HTF.",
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

export const TF_MS: Record<Timeframe, number> = {
  "1m": 60_000,
  "5m": 300_000,
  "15m": 900_000,
  "1h": 3_600_000,
};

/**
 * Remove bar rusak sebelum indikator dihitung. Feed eksternal bisa
 * mengembalikan harga NaN, high < low, atau timestamp ganda saat retry;
 * satu bar seperti itu tidak boleh meracuni seluruh rangkaian EMA/ATR.
 */
export function sanitizeCandles(input: Candle[]): Candle[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<number>();
  const out: Candle[] = [];
  for (const c of input) {
    if (!c || typeof c !== "object") continue;
    const { t, o, h, l, c: close, v } = c;
    if (
      !Number.isFinite(t) ||
      !Number.isFinite(o) ||
      !Number.isFinite(h) ||
      !Number.isFinite(l) ||
      !Number.isFinite(close) ||
      o <= 0 ||
      h <= 0 ||
      l <= 0 ||
      close <= 0 ||
      h < l ||
      h < Math.max(o, close) ||
      l > Math.min(o, close) ||
      seen.has(t)
    )
      continue;
    seen.add(t);
    out.push({
      t,
      o,
      h,
      l,
      c: close,
      v: Number.isFinite(v) && v >= 0 ? v : 0,
    });
  }
  return out.sort((a, b) => a.t - b.t);
}

/** EMA yang melewati NaN di awal rangkaian (mis. MACD signal line). */
function emaFinite(values: number[], period: number): number[] {
  const out = new Array<number>(values.length).fill(NaN);
  const start = values.findIndex(Number.isFinite);
  if (start < 0 || period <= 0) return out;
  const compact = values.slice(start);
  const series = ema(compact, Math.max(2, Math.round(period)));
  for (let i = 0; i < series.length; i++) out[start + i] = series[i];
  return out;
}

/** Wilder RSI; range datar menghasilkan 50, bukan NaN. */
export function rsi(values: number[], period = 14): number[] {
  const n = values.length;
  const out = new Array<number>(n).fill(NaN);
  const p = Math.max(2, Math.round(period));
  if (n <= p) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= p; i++) {
    const diff = values[i] - values[i - 1];
    if (!Number.isFinite(diff)) return out;
    if (diff > 0) gain += diff;
    else loss -= diff;
  }
  let avgGain = gain / p;
  let avgLoss = loss / p;
  const value = () =>
    avgLoss === 0 ? (avgGain === 0 ? 50 : 100) : 100 - 100 / (1 + avgGain / avgLoss);
  out[p] = value();
  for (let i = p + 1; i < n; i++) {
    const diff = values[i] - values[i - 1];
    if (!Number.isFinite(diff)) continue;
    const up = diff > 0 ? diff : 0;
    const down = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (p - 1) + up) / p;
    avgLoss = (avgLoss * (p - 1) + down) / p;
    out[i] = value();
  }
  return out;
}

function smoothValid(values: number[], period: number): number[] {
  const n = values.length;
  const out = new Array<number>(n).fill(NaN);
  const p = Math.max(1, Math.round(period));
  for (let i = p - 1; i < n; i++) {
    let sum = 0;
    let ok = true;
    for (let j = i - p + 1; j <= i; j++) {
      if (!Number.isFinite(values[j])) {
        ok = false;
        break;
      }
      sum += values[j];
    }
    if (ok) out[i] = sum / p;
  }
  return out;
}

/** Stochastic %K/%D yang dihaluskan; range high-low nol dinetralkan ke 50. */
export function stochastic(
  candles: Candle[],
  period = 14,
  smooth = 3
): { k: number[]; d: number[] } {
  const n = candles.length;
  const raw = new Array<number>(n).fill(NaN);
  const p = Math.max(2, Math.round(period));
  for (let i = p - 1; i < n; i++) {
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = i - p + 1; j <= i; j++) {
      hi = Math.max(hi, candles[j].h);
      lo = Math.min(lo, candles[j].l);
    }
    const range = hi - lo;
    raw[i] = range > 0 ? ((candles[i].c - lo) / range) * 100 : 50;
  }
  const k = smoothValid(raw, smooth);
  const d = smoothValid(k, smooth);
  return { k, d };
}

export function bollinger(values: number[], period = 20, mult = 2) {
  const n = values.length;
  const p = Math.max(2, Math.round(period));
  const dev = Math.max(0.1, mult);
  const mid = sma(values, p);
  const upper = new Array<number>(n).fill(NaN);
  const lower = new Array<number>(n).fill(NaN);
  for (let i = p - 1; i < n; i++) {
    if (!Number.isFinite(mid[i])) continue;
    let variance = 0;
    for (let j = i - p + 1; j <= i; j++) {
      const diff = values[j] - mid[i];
      variance += diff * diff;
    }
    const sd = Math.sqrt(variance / p);
    upper[i] = mid[i] + dev * sd;
    lower[i] = mid[i] - dev * sd;
  }
  return { mid, upper, lower };
}

/** Wilder ADX; dipakai untuk menolak mean reversion saat tren terlalu kuat. */
export function adx(candles: Candle[], period = 14): number[] {
  const n = candles.length;
  const out = new Array<number>(n).fill(NaN);
  const p = Math.max(2, Math.round(period));
  if (n <= p * 2) return out;
  const tr = new Array<number>(n).fill(0);
  const plusDm = new Array<number>(n).fill(0);
  const minusDm = new Array<number>(n).fill(0);
  for (let i = 1; i < n; i++) {
    const c = candles[i];
    const prev = candles[i - 1];
    tr[i] = Math.max(c.h - c.l, Math.abs(c.h - prev.c), Math.abs(c.l - prev.c));
    const up = c.h - prev.h;
    const down = prev.l - c.l;
    plusDm[i] = up > down && up > 0 ? up : 0;
    minusDm[i] = down > up && down > 0 ? down : 0;
  }
  let trSum = 0;
  let plusSum = 0;
  let minusSum = 0;
  for (let i = 1; i <= p; i++) {
    trSum += tr[i];
    plusSum += plusDm[i];
    minusSum += minusDm[i];
  }
  const dx = new Array<number>(n).fill(NaN);
  const recordDx = (i: number) => {
    const plusDi = trSum > 0 ? (100 * plusSum) / trSum : 0;
    const minusDi = trSum > 0 ? (100 * minusSum) / trSum : 0;
    const sum = plusDi + minusDi;
    dx[i] = sum > 0 ? (100 * Math.abs(plusDi - minusDi)) / sum : 0;
  };
  recordDx(p);
  for (let i = p + 1; i < n; i++) {
    trSum = trSum - trSum / p + tr[i];
    plusSum = plusSum - plusSum / p + plusDm[i];
    minusSum = minusSum - minusSum / p + minusDm[i];
    recordDx(i);
  }
  const start = 2 * p - 1;
  if (start >= n) return out;
  let sum = 0;
  for (let i = p; i <= start; i++) sum += dx[i];
  let prev = sum / p;
  out[start] = prev;
  for (let i = start + 1; i < n; i++) {
    prev = (prev * (p - 1) + dx[i]) / p;
    out[i] = prev;
  }
  return out;
}

export function macd(
  values: number[],
  fast = 12,
  slow = 26,
  signalPeriod = 9
) {
  const n = values.length;
  const fastLine = ema(values, Math.max(2, Math.round(fast)));
  const slowLine = ema(values, Math.max(3, Math.round(slow)));
  const line = new Array<number>(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    if (Number.isFinite(fastLine[i]) && Number.isFinite(slowLine[i]))
      line[i] = fastLine[i] - slowLine[i];
  }
  const signal = emaFinite(line, Math.max(2, Math.round(signalPeriod)));
  const histogram = new Array<number>(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    if (Number.isFinite(line[i]) && Number.isFinite(signal[i]))
      histogram[i] = line[i] - signal[i];
  }
  return { line, signal, histogram };
}

export function resampleCandles(candles: Candle[], bucketMs: number): Candle[] {
  if (!Number.isFinite(bucketMs) || bucketMs <= 0) return [];
  const map = new Map<number, Candle>();
  for (const c of candles) {
    const key = Math.floor(c.t / bucketMs) * bucketMs;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, { t: key, o: c.o, h: c.h, l: c.l, c: c.c, v: c.v });
    } else {
      prev.h = Math.max(prev.h, c.h);
      prev.l = Math.min(prev.l, c.l);
      prev.c = c.c;
      prev.v += c.v;
    }
  }
  return [...map.values()].sort((a, b) => a.t - b.t);
}

function biasFromEma(
  candles: Candle[],
  values: number[],
  index: number
): Bias {
  if (index < 3 || !Number.isFinite(values[index])) return "neutral";
  const look = 3;
  if (!Number.isFinite(values[index - look])) return "neutral";
  const slope = values[index] - values[index - look];
  const material = Math.abs(slope) >= Math.max(0.01, candles[index].c * 0.0002);
  if (candles[index].c > values[index] && slope > 0 && material)
    return "bullish";
  if (candles[index].c < values[index] && slope < 0 && material)
    return "bearish";
  return "neutral";
}

/**
 * Bias per bar dari timeframe lebih tinggi. Bar HTF yang masih berjalan
 * sengaja tidak dipakai supaya backtest tidak melihat masa depan.
 * Jika data HTF belum cukup, fallback ke EMA pada rangkaian dasar dengan
 * periode adaptif agar strategi tidak mati total pada sampel pendek.
 */
function htfBiasSeries(
  candles: Candle[],
  bucketMs: number,
  emaPeriod: number
): Bias[] {
  const n = candles.length;
  const out = new Array<Bias>(n).fill("neutral");
  if (n === 0) return out;
  const htf = resampleCandles(candles, bucketMs);
  if (htf.length >= 10) {
    const closes = htf.map(c => c.c);
    const period = Math.min(
      Math.max(10, Math.round(emaPeriod)),
      Math.max(5, Math.floor(htf.length * 0.6))
    );
    const e = emaFinite(closes, period);
    const biasAt = htf.map((_, j) => biasFromEma(htf, e, j));
    let j = -1;
    for (let i = 0; i < n; i++) {
      while (j + 1 < htf.length && htf[j + 1].t + bucketMs <= candles[i].t) j++;
      if (j >= 0) out[i] = biasAt[j];
    }
    return out;
  }
  const closes = candles.map(c => c.c);
  const period = Math.min(
    Math.max(20, Math.round(emaPeriod)),
    Math.max(5, Math.floor(n * 0.6))
  );
  const e = emaFinite(closes, period);
  for (let i = 0; i < n; i++) out[i] = biasFromEma(candles, e, i);
  return out;
}

function rollingHighLow(candles: Candle[], lookback: number) {
  const n = candles.length;
  const look = Math.max(1, Math.round(lookback));
  const highs = new Array<number>(n).fill(NaN);
  const lows = new Array<number>(n).fill(NaN);
  for (let i = look; i < n; i++) {
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = i - look; j < i; j++) {
      hi = Math.max(hi, candles[j].h);
      lo = Math.min(lo, candles[j].l);
    }
    highs[i] = hi;
    lows[i] = lo;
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
  /**
   * Jika true, simulator memakai target level strategi (middle band, S/R,
   * fibonacci) alih-alih menghitung ulang R:R dari fill. Auto-trade memang
   * sudah memakai target ini; flag menjaga backtest dan live konsisten.
   */
  exactTarget?: boolean;
};

type Bias = "bullish" | "bearish" | "neutral";

const MIN_RISK = 0.02;
const MAX_RISK_FRACTION = 0.03;

/**
 * Semua sinyal baru melewati gerbang ini. Sinyal dengan harga NaN, stop di
 * sisi yang salah, target terlalu dekat, atau stop absurd (>3% harga) dibuang
 * agar sizing di auto-trade tidak pernah membagi dengan risk nol/ekstrem.
 */
function safeSignal(
  side: Side,
  ref: number,
  stop: number,
  target: number,
  reason: string,
  exactTarget = true
): StrategySignal | null {
  if (![ref, stop, target].every(v => Number.isFinite(v) && v > 0))
    return null;
  const risk = side === "buy" ? ref - stop : stop - ref;
  const reward = side === "buy" ? target - ref : ref - target;
  if (!Number.isFinite(risk) || !Number.isFinite(reward)) return null;
  if (risk < MIN_RISK || reward < MIN_RISK) return null;
  if (risk > ref * MAX_RISK_FRACTION) return null;
  return { side, stop, target, reason, ref, exactTarget };
}

function candleRange(c: Candle) {
  return c.h - c.l;
}

function bullPin(c: Candle) {
  const range = candleRange(c);
  if (range <= 0) return false;
  const body = Math.abs(c.c - c.o);
  const lowerWick = Math.min(c.o, c.c) - c.l;
  return (
    lowerWick >= Math.max(body * 2, range * 0.5) &&
    c.c >= c.l + range * 0.6
  );
}

function bearPin(c: Candle) {
  const range = candleRange(c);
  if (range <= 0) return false;
  const body = Math.abs(c.c - c.o);
  const upperWick = c.h - Math.max(c.o, c.c);
  return (
    upperWick >= Math.max(body * 2, range * 0.5) &&
    c.c <= c.l + range * 0.4
  );
}

function bullEngulf(c: Candle, prev: Candle) {
  return (
    c.c > c.o &&
    prev.c < prev.o &&
    c.c >= prev.o &&
    c.o <= prev.c
  );
}

function bearEngulf(c: Candle, prev: Candle) {
  return (
    c.c < c.o &&
    prev.c > prev.o &&
    c.c <= prev.o &&
    c.o >= prev.c
  );
}

function bullishReversal(c: Candle, prev: Candle | undefined) {
  const range = candleRange(c);
  if (range <= 0) return false;
  const strongClose =
    c.c > c.o && c.c >= c.l + range * 0.6 && (c.c - c.o) / range >= 0.45;
  return bullPin(c) || (prev ? bullEngulf(c, prev) : false) || strongClose;
}

function bearishReversal(c: Candle, prev: Candle | undefined) {
  const range = candleRange(c);
  if (range <= 0) return false;
  const strongClose =
    c.c < c.o && c.c <= c.l + range * 0.4 && (c.o - c.c) / range >= 0.45;
  return bearPin(c) || (prev ? bearEngulf(c, prev) : false) || strongClose;
}

/** London + New York, Senin–Jumat UTC; menghindari weekend dan rollover. */
function isLiquidSession(timestamp: number) {
  const date = new Date(timestamp);
  const day = date.getUTCDay();
  if (day === 0 || day === 6) return false;
  const hour = date.getUTCHours() + date.getUTCMinutes() / 60;
  return hour >= 7 && hour < 21;
}

/**
 * Proksi rilis berita: candle dengan range jauh di atas ATR. Ini bukan
 * kalender ekonomi; berita berdurasi panjang tetap harus dihindari manual.
 */
function isNewsSpike(
  bar: Candle,
  atrNow: number,
  mult: number
) {
  if (!Number.isFinite(atrNow) || atrNow <= 0 || mult <= 0) return false;
  return candleRange(bar) > atrNow * mult;
}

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
  candles = sanitizeCandles(candles);
  const n = candles.length;
  const signals = new Array<StrategySignal | null>(n).fill(null);
  // Unknown ids (mis. record database lama/rusak) fail closed. Sebelumnya
  // semua id tak dikenal jatuh ke cabang SNR dan bisa mengirim order nyata.
  if (!isStrategyId(cfg.strategy)) return signals;
  const p = normalizeParams(cfg.params);
  const atrSeries = atr(candles, 14);
  const closes = candles.map(c => c.c);
  const baseMs = TF_MS[cfg.interval] ?? 300_000;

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

  if (cfg.strategy === "emastoch") {
    const fast = ema(closes, Math.max(2, p.scalpFast));
    const slow = ema(closes, Math.max(3, p.scalpSlow));
    const stoch = stochastic(candles, p.stochPeriod, p.stochSmooth);
    const look = Math.max(3, Math.round(p.lookback));
    for (let i = Math.max(1, look); i < n; i++) {
      const bar = candles[i];
      const a = atrSeries[i];
      if (
        !Number.isFinite(a) ||
        a <= 0 ||
        !Number.isFinite(fast[i]) ||
        !Number.isFinite(slow[i]) ||
        !Number.isFinite(fast[i - 1]) ||
        !Number.isFinite(slow[i - 1]) ||
        !Number.isFinite(stoch.k[i]) ||
        !Number.isFinite(stoch.k[i - 1]) ||
        !Number.isFinite(stoch.d[i])
      )
        continue;
      if (!isLiquidSession(bar.t)) continue;
      if (isNewsSpike(bar, a, p.newsAtrMult)) continue;

      const crossedUp = fast[i - 1] <= slow[i - 1] && fast[i] > slow[i];
      const crossedDown = fast[i - 1] >= slow[i - 1] && fast[i] < slow[i];
      const stochUp =
        stoch.k[i] > stoch.d[i] &&
        stoch.k[i] > stoch.k[i - 1] &&
        stoch.k[i] < p.stochHigh &&
        (stoch.k[i - 1] < p.stochLow || stoch.k[i] < 50);
      const stochDown =
        stoch.k[i] < stoch.d[i] &&
        stoch.k[i] < stoch.k[i - 1] &&
        stoch.k[i] > p.stochLow &&
        (stoch.k[i - 1] > p.stochHigh || stoch.k[i] > 50);

      if (crossedUp && stochUp) {
        let swingLow = Infinity;
        for (let j = i - look; j < i; j++)
          swingLow = Math.min(swingLow, candles[j].l);
        if (!Number.isFinite(swingLow)) continue;
        const entry = bar.c;
        const stop = Math.min(swingLow, bar.l) - a * 0.15;
        const risk = entry - stop;
        if (risk <= 0) continue;
        // Target minimal 3 pip ($0.30 bila 1 pip = $0.10), tetap menghormati R:R.
        const target = entry + Math.max(risk * p.rr, 0.3);
        const signal = safeSignal(
          "buy",
          entry,
          stop,
          target,
          `EMA ${p.scalpFast}/${p.scalpSlow} cross up + stoch ${stoch.k[i].toFixed(0)}`
        );
        if (signal) signals[i] = signal;
      } else if (crossedDown && stochDown) {
        let swingHigh = -Infinity;
        for (let j = i - look; j < i; j++)
          swingHigh = Math.max(swingHigh, candles[j].h);
        if (!Number.isFinite(swingHigh)) continue;
        const entry = bar.c;
        const stop = Math.max(swingHigh, bar.h) + a * 0.15;
        const risk = stop - entry;
        if (risk <= 0) continue;
        const target = entry - Math.max(risk * p.rr, 0.3);
        const signal = safeSignal(
          "sell",
          entry,
          stop,
          target,
          `EMA ${p.scalpFast}/${p.scalpSlow} cross down + stoch ${stoch.k[i].toFixed(0)}`
        );
        if (signal) signals[i] = signal;
      }
    }
    return signals;
  }

  if (cfg.strategy === "orderblock") {
    const look = Math.max(5, Math.round(p.lookback));
    // Displacement cukup memecah struktur lokal; memakai seluruh lookback
    // membuat zona baru gagal terdeteksi setelah impuls sebelumnya.
    const structureLook = Math.max(3, Math.min(8, Math.round(look / 2)));
    const { highs, lows } = rollingHighLow(candles, structureLook);
    const bias = htfBiasSeries(candles, baseMs * 4, p.trendSlow);
    const maxWait = Math.max(12, Math.min(40, look * 2));
    type Zone = {
      side: Side;
      lo: number;
      hi: number;
      born: number;
      targetRef: number;
    };
    const zones: Zone[] = [];
    for (let i = look; i < n; i++) {
      const bar = candles[i];
      const a = atrSeries[i];
      if (!Number.isFinite(a) || a <= 0) continue;

      for (let z = zones.length - 1; z >= 0; z--) {
        const zone = zones[z];
        if (i - zone.born > maxWait) {
          zones.splice(z, 1);
          continue;
        }
        const touched =
          zone.side === "buy"
            ? bar.l <= zone.hi && bar.h >= zone.lo
            : bar.h >= zone.lo && bar.l <= zone.hi;
        if (!touched) {
          const invalid =
            zone.side === "buy"
              ? bar.c < zone.lo - a * 0.6
              : bar.c > zone.hi + a * 0.6;
          if (invalid) zones.splice(z, 1);
          continue;
        }
        if (signals[i]) continue;
        const confirmed =
          zone.side === "buy"
            ? bullishReversal(bar, candles[i - 1]) && bar.c >= zone.lo
            : bearishReversal(bar, candles[i - 1]) && bar.c <= zone.hi;
        if (!confirmed) continue;
        const entry = bar.c;
        const stop =
          zone.side === "buy"
            ? Math.min(zone.lo, bar.l) - a * 0.2
            : Math.max(zone.hi, bar.h) + a * 0.2;
        const risk =
          zone.side === "buy" ? entry - stop : stop - entry;
        if (risk <= 0) continue;
        const target =
          zone.side === "buy"
            ? Math.max(zone.targetRef, entry + risk * p.rr * 0.8)
            : Math.min(zone.targetRef, entry - risk * p.rr * 0.8);
        const signal = safeSignal(
          zone.side,
          entry,
          stop,
          target,
          `${zone.side === "buy" ? "Bullish" : "Bearish"} order block retest + ${bullPin(bar) || bearPin(bar) ? "pin bar" : "engulfing/close"}`
        );
        if (signal) {
          signals[i] = signal;
          zones.splice(z, 1);
        }
      }

      const body = Math.abs(bar.c - bar.o);
      const displacement = body >= a * 0.6;
      const bull = displacement && bar.c > bar.o && bar.c > highs[i];
      const bear = displacement && bar.c < bar.o && bar.c < lows[i];
      if (!bull && !bear) continue;
      if (bias[i] !== "neutral" && bias[i] !== (bull ? "bullish" : "bearish"))
        continue;

      let obIndex = -1;
      for (let j = i - 1; j >= Math.max(0, i - 6); j--) {
        if (bull ? candles[j].c < candles[j].o : candles[j].c > candles[j].o) {
          obIndex = j;
          break;
        }
      }
      if (obIndex < 0) continue;
      const ob = candles[obIndex];
      const lo = bull ? ob.l : Math.min(ob.o, ob.c);
      const hi = bull ? Math.max(ob.o, ob.c) : ob.h;
      if (!(hi > lo)) continue;
      const mid = (lo + hi) / 2;
      if (
        zones.some(
          zone =>
            zone.side === (bull ? "buy" : "sell") &&
            Math.abs((zone.lo + zone.hi) / 2 - mid) < a * 0.5
        )
      )
        continue;
      zones.push({
        side: bull ? "buy" : "sell",
        lo,
        hi,
        born: i,
        targetRef: bull ? highs[i] + a * 0.75 : lows[i] - a * 0.75,
      });
      if (zones.length > 6) zones.shift();
    }
    return signals;
  }

  if (cfg.strategy === "bbmr") {
    const bands = bollinger(closes, p.bbPeriod, p.bbStd);
    const rsiSeries = rsi(closes, p.rsiPeriod);
    const adxSeries = adx(candles, p.adxPeriod);
    const start = Math.max(p.bbPeriod, p.rsiPeriod, p.adxPeriod * 2) + 1;
    for (let i = start; i < n; i++) {
      const bar = candles[i];
      const a = atrSeries[i];
      if (
        !Number.isFinite(a) ||
        a <= 0 ||
        !Number.isFinite(bands.mid[i]) ||
        !Number.isFinite(bands.upper[i]) ||
        !Number.isFinite(bands.lower[i]) ||
        !Number.isFinite(rsiSeries[i]) ||
        !Number.isFinite(adxSeries[i])
      )
        continue;
      // Mean reversion dilarang saat tren kuat.
      if (adxSeries[i] > p.adxMin) continue;
      if (isNewsSpike(bar, a, p.newsAtrMult)) continue;

      if (
        bar.l <= bands.lower[i] &&
        bar.c > bands.lower[i] &&
        rsiSeries[i] < p.rsiLow
      ) {
        const entry = bar.c;
        const stop = Math.min(bar.l, bands.lower[i]) - a * 0.2;
        const risk = entry - stop;
        if (risk <= 0) continue;
        const target =
          bands.mid[i] > entry + risk * 0.5
            ? bands.mid[i]
            : entry + risk * p.rr;
        const signal = safeSignal(
          "buy",
          entry,
          stop,
          target,
          `BB lower + RSI ${rsiSeries[i].toFixed(0)} · ADX ${adxSeries[i].toFixed(0)}`
        );
        if (signal) signals[i] = signal;
      } else if (
        bar.h >= bands.upper[i] &&
        bar.c < bands.upper[i] &&
        rsiSeries[i] > p.rsiHigh
      ) {
        const entry = bar.c;
        const stop = Math.max(bar.h, bands.upper[i]) + a * 0.2;
        const risk = stop - entry;
        if (risk <= 0) continue;
        const target =
          bands.mid[i] < entry - risk * 0.5
            ? bands.mid[i]
            : entry - risk * p.rr;
        const signal = safeSignal(
          "sell",
          entry,
          stop,
          target,
          `BB upper + RSI ${rsiSeries[i].toFixed(0)} · ADX ${adxSeries[i].toFixed(0)}`
        );
        if (signal) signals[i] = signal;
      }
    }
    return signals;
  }

  if (cfg.strategy === "volbreakout") {
    const look = Math.max(5, Math.round(p.lookback));
    const { highs, lows } = rollingHighLow(candles, look);
    const volAvg = sma(
      candles.map(c => c.v),
      look
    );
    const rollingRanges = new Array<number>(n).fill(NaN);
    for (let i = look; i < n; i++) {
      if (Number.isFinite(highs[i]) && Number.isFinite(lows[i]))
        rollingRanges[i] = highs[i] - lows[i];
    }
    const maxWait = 10;
    type Setup = {
      side: Side;
      level: number;
      range: number;
      stop: number;
      born: number;
    };
    const setups: Setup[] = [];
    for (let i = look; i < n; i++) {
      const bar = candles[i];
      const a = atrSeries[i];
      if (!Number.isFinite(a) || a <= 0) continue;
      if (!isLiquidSession(bar.t)) continue;

      for (let s = setups.length - 1; s >= 0; s--) {
        const setup = setups[s];
        if (i - setup.born > maxWait) {
          setups.splice(s, 1);
          continue;
        }
        if (signals[i]) continue;
        const retest =
          setup.side === "buy"
            ? bar.l <= setup.level + a * 0.1 && bar.c >= setup.level
            : bar.h >= setup.level - a * 0.1 && bar.c <= setup.level;
        if (!retest) {
          const failed =
            setup.side === "buy"
              ? bar.c < setup.level - setup.range / 2
              : bar.c > setup.level + setup.range / 2;
          if (failed) setups.splice(s, 1);
          continue;
        }
        const entry = bar.c;
        const risk =
          setup.side === "buy" ? entry - setup.stop : setup.stop - entry;
        if (risk <= 0) continue;
        const target =
          setup.side === "buy"
            ? entry + setup.range * p.rr
            : entry - setup.range * p.rr;
        const signal = safeSignal(
          setup.side,
          entry,
          setup.stop,
          target,
          `Breakout ${look}b + volume retest`
        );
        if (signal) {
          signals[i] = signal;
          setups.splice(s, 1);
        }
      }

      if (
        !Number.isFinite(highs[i]) ||
        !Number.isFinite(lows[i]) ||
        !Number.isFinite(volAvg[i]) ||
        volAvg[i] <= 0
      )
        continue;
      const range = rollingRanges[i];
      let baseline = 0;
      let samples = 0;
      for (let j = Math.max(look, i - 100); j < i; j++) {
        if (!Number.isFinite(rollingRanges[j])) continue;
        baseline += rollingRanges[j];
        samples++;
      }
      const avgRange = samples > 0 ? baseline / samples : NaN;
      if (
        !Number.isFinite(range) ||
        range <= 0 ||
        range > a * 3 ||
        (Number.isFinite(avgRange) && range > avgRange * 1.05)
      )
        continue;
      const body = Math.abs(bar.c - bar.o);
      const candleRange = bar.h - bar.l;
      const bodyRatio = candleRange > 0 ? body / candleRange : 0;
      if (bodyRatio < 0.55 || body < range * 0.25) continue;
      if (bar.v < volAvg[i] * p.volMult) continue;
      if (bar.c > highs[i] && bar.c > bar.o) {
        setups.push({
          side: "buy",
          level: highs[i],
          range,
          stop: lows[i] - a * 0.15,
          born: i,
        });
      } else if (bar.c < lows[i] && bar.c < bar.o) {
        setups.push({
          side: "sell",
          level: lows[i],
          range,
          stop: highs[i] + a * 0.15,
          born: i,
        });
      }
      if (setups.length > 6) setups.shift();
    }
    return signals;
  }

  if (cfg.strategy === "trendpullback") {
    const fast = ema(closes, p.trendFast);
    const slow = ema(closes, p.trendSlow);
    const look = Math.max(3, Math.min(12, Math.round(p.lookback)));
    const start = Math.max(p.trendSlow + 10, look + 1);
    for (let i = start; i < n; i++) {
      const bar = candles[i];
      const a = atrSeries[i];
      if (
        !Number.isFinite(a) ||
        a <= 0 ||
        !Number.isFinite(fast[i]) ||
        !Number.isFinite(slow[i]) ||
        !Number.isFinite(slow[i - 10])
      )
        continue;
      const separation = fast[i] - slow[i];
      const up =
        separation > 0 &&
        separation >= fast[i] * 0.0005 &&
        slow[i] > slow[i - 10];
      const down =
        separation < 0 &&
        -separation >= fast[i] * 0.0005 &&
        slow[i] < slow[i - 10];
      if (!up && !down) continue;

      if (up && bar.l <= fast[i] + a * 0.15 && bar.c >= fast[i]) {
        let swingLow = bar.l;
        for (let j = i - look; j < i; j++)
          swingLow = Math.min(swingLow, candles[j].l);
        const entry = bar.c;
        const stop = swingLow - a * 0.2;
        const risk = entry - stop;
        if (risk <= 0) continue;
        const signal = safeSignal(
          "buy",
          entry,
          stop,
          entry + risk * p.rr,
          `Pullback EMA ${p.trendFast} uptrend`
        );
        if (signal && !signals[i]) signals[i] = signal;
      } else if (down && bar.h >= fast[i] - a * 0.15 && bar.c <= fast[i]) {
        let swingHigh = bar.h;
        for (let j = i - look; j < i; j++)
          swingHigh = Math.max(swingHigh, candles[j].h);
        const entry = bar.c;
        const stop = swingHigh + a * 0.2;
        const risk = stop - entry;
        if (risk <= 0) continue;
        const signal = safeSignal(
          "sell",
          entry,
          stop,
          entry - risk * p.rr,
          `Pullback EMA ${p.trendFast} downtrend`
        );
        if (signal && !signals[i]) signals[i] = signal;
      }
    }
    return signals;
  }

  if (cfg.strategy === "srreversal") {
    const { highs, lows } = pivots(candles, 3);
    const bias = htfBiasSeries(candles, baseMs * 4, p.trendSlow);
    const maxAge = 300;
    type Level = {
      price: number;
      kind: "res" | "sup";
      born: number;
      usedAt: number;
    };
    const levels: Level[] = [];
    let hp = 0;
    let lp = 0;
    for (let i = 1; i < n; i++) {
      const bar = candles[i];
      const a = atrSeries[i];
      while (hp < highs.length && highs[hp] + 3 <= i) {
        const price = candles[highs[hp]].h;
        if (
          !levels.some(
            level =>
              level.kind === "res" &&
              Number.isFinite(a) &&
              Math.abs(level.price - price) <= a * 0.5
          )
        )
          levels.push({
            price,
            kind: "res",
            born: highs[hp],
            usedAt: -9999,
          });
        hp++;
      }
      while (lp < lows.length && lows[lp] + 3 <= i) {
        const price = candles[lows[lp]].l;
        if (
          !levels.some(
            level =>
              level.kind === "sup" &&
              Number.isFinite(a) &&
              Math.abs(level.price - price) <= a * 0.5
          )
        )
          levels.push({
            price,
            kind: "sup",
            born: lows[lp],
            usedAt: -9999,
          });
        lp++;
      }
      for (let l = levels.length - 1; l >= 0; l--) {
        if (i - levels[l].born > maxAge) levels.splice(l, 1);
      }
      if (levels.length > 24) levels.splice(0, levels.length - 24);
      if (!Number.isFinite(a) || a <= 0 || signals[i]) continue;
      if (isNewsSpike(bar, a, p.newsAtrMult)) continue;

      for (const level of levels) {
        if (i - level.usedAt < 20) continue;
        if (Math.abs(bar.c - level.price) > a * 0.35) continue;
        if (
          level.kind === "sup" &&
          bias[i] !== "bearish" &&
          bar.l <= level.price + a * 0.1 &&
          bar.c > level.price &&
          bullishReversal(bar, candles[i - 1])
        ) {
          const entry = bar.c;
          const stop = Math.min(level.price, bar.l) - a * 0.2;
          const risk = entry - stop;
          if (risk <= 0) continue;
          let target = entry + risk * p.rr;
          let nearest = Infinity;
          for (const other of levels) {
            if (
              other.kind === "res" &&
              other.price > entry + a * 0.2 &&
              other.price < nearest
            )
              nearest = other.price;
          }
          if (Number.isFinite(nearest)) target = nearest;
          const signal = safeSignal(
            "buy",
            entry,
            stop,
            target,
            `Bullish reversal di support ${level.price.toFixed(2)}`
          );
          if (signal) {
            signals[i] = signal;
            level.usedAt = i;
            break;
          }
        } else if (
          level.kind === "res" &&
          bias[i] !== "bullish" &&
          bar.h >= level.price - a * 0.1 &&
          bar.c < level.price &&
          bearishReversal(bar, candles[i - 1])
        ) {
          const entry = bar.c;
          const stop = Math.max(level.price, bar.h) + a * 0.2;
          const risk = stop - entry;
          if (risk <= 0) continue;
          let target = entry - risk * p.rr;
          let nearest = -Infinity;
          for (const other of levels) {
            if (
              other.kind === "sup" &&
              other.price < entry - a * 0.2 &&
              other.price > nearest
            )
              nearest = other.price;
          }
          if (Number.isFinite(nearest)) target = nearest;
          const signal = safeSignal(
            "sell",
            entry,
            stop,
            target,
            `Bearish reversal di resistance ${level.price.toFixed(2)}`
          );
          if (signal) {
            signals[i] = signal;
            level.usedAt = i;
            break;
          }
        }
      }
    }
    return signals;
  }

  if (cfg.strategy === "macdtrend") {
    const line = macd(closes, p.macdFast, p.macdSlow, p.macdSignal);
    const bias = htfBiasSeries(candles, baseMs * 4, p.trendSlow);
    const look = Math.max(3, Math.min(12, Math.round(p.lookback)));
    const start = p.macdSlow + p.macdSignal + 2;
    for (let i = start; i < n; i++) {
      const bar = candles[i];
      const a = atrSeries[i];
      if (
        !Number.isFinite(a) ||
        a <= 0 ||
        !Number.isFinite(line.histogram[i]) ||
        !Number.isFinite(line.histogram[i - 1])
      )
        continue;
      const crossUp = line.histogram[i - 1] <= 0 && line.histogram[i] > 0;
      const crossDown = line.histogram[i - 1] >= 0 && line.histogram[i] < 0;
      if (crossUp && bias[i] === "bullish") {
        let swingLow = bar.l;
        for (let j = i - look; j < i; j++)
          swingLow = Math.min(swingLow, candles[j].l);
        const entry = bar.c;
        const stop = swingLow - a * 0.2;
        const risk = entry - stop;
        if (risk <= 0) continue;
        const signal = safeSignal(
          "buy",
          entry,
          stop,
          entry + risk * p.rr,
          `MACD histogram cross up + bias HTF bullish`
        );
        if (signal) signals[i] = signal;
      } else if (crossDown && bias[i] === "bearish") {
        let swingHigh = bar.h;
        for (let j = i - look; j < i; j++)
          swingHigh = Math.max(swingHigh, candles[j].h);
        const entry = bar.c;
        const stop = swingHigh + a * 0.2;
        const risk = stop - entry;
        if (risk <= 0) continue;
        const signal = safeSignal(
          "sell",
          entry,
          stop,
          entry - risk * p.rr,
          `MACD histogram cross down + bias HTF bearish`
        );
        if (signal) signals[i] = signal;
      }
    }
    return signals;
  }

  if (cfg.strategy === "fibconfluence") {
    const fast = ema(closes, p.trendFast);
    const slow = ema(closes, p.trendSlow);
    const look = Math.max(10, Math.round(p.lookback));
    const { highs, lows } = rollingHighLow(candles, look);
    const start = Math.max(look + 1, p.trendSlow + 1);
    for (let i = start; i < n; i++) {
      const bar = candles[i];
      const a = atrSeries[i];
      if (
        !Number.isFinite(a) ||
        a <= 0 ||
        !Number.isFinite(fast[i]) ||
        !Number.isFinite(slow[i]) ||
        !Number.isFinite(highs[i]) ||
        !Number.isFinite(lows[i])
      )
        continue;
      const range = highs[i] - lows[i];
      if (range < a * 2) continue;
      const up = fast[i] > slow[i] && slow[i] > slow[i - 10];
      const down = fast[i] < slow[i] && slow[i] < slow[i - 10];
      if (!up && !down) continue;
      const { bsl, ssl } = liquidityLevels(candles, i, look);
      const inZone = (level: number, lo: number, hi: number) =>
        Number.isFinite(level) &&
        level >= lo - a * 0.25 &&
        level <= hi + a * 0.25;
      const psych = psychologicalLevels(bar.c, 50);

      if (up) {
        const zoneLo = highs[i] - p.fibHigh * range;
        const zoneHi = highs[i] - p.fibLow * range;
        const touched = bar.l <= zoneHi && bar.h >= zoneLo;
        const confluence =
          inZone(fast[i], zoneLo, zoneHi) ||
          inZone(bsl, zoneLo, zoneHi) ||
          inZone(ssl, zoneLo, zoneHi) ||
          psych.some(level => inZone(level, zoneLo, zoneHi));
        if (
          touched &&
          bar.c >= zoneLo &&
          bullishReversal(bar, candles[i - 1]) &&
          confluence
        ) {
          const entry = bar.c;
          const stop = highs[i] - 0.786 * range - a * 0.15;
          const risk = entry - stop;
          if (risk <= 0 || risk > a * 2.5) continue;
          const target =
            highs[i] >= entry + risk * 1.2
              ? highs[i]
              : highs[i] + 0.27 * range;
          const signal = safeSignal(
            "buy",
            entry,
            stop,
            target,
            `Fib ${(p.fibLow * 100).toFixed(0)}–${(p.fibHigh * 100).toFixed(0)}% confluence`
          );
          if (signal) signals[i] = signal;
        }
      } else {
        const zoneLo = lows[i] + p.fibLow * range;
        const zoneHi = lows[i] + p.fibHigh * range;
        const touched = bar.h >= zoneLo && bar.l <= zoneHi;
        const confluence =
          inZone(fast[i], zoneLo, zoneHi) ||
          inZone(bsl, zoneLo, zoneHi) ||
          inZone(ssl, zoneLo, zoneHi) ||
          psych.some(level => inZone(level, zoneLo, zoneHi));
        if (
          touched &&
          bar.c <= zoneHi &&
          bearishReversal(bar, candles[i - 1]) &&
          confluence
        ) {
          const entry = bar.c;
          const stop = lows[i] + 0.786 * range + a * 0.15;
          const risk = stop - entry;
          if (risk <= 0 || risk > a * 2.5) continue;
          const target =
            lows[i] <= entry - risk * 1.2
              ? lows[i]
              : lows[i] - 0.27 * range;
          const signal = safeSignal(
            "sell",
            entry,
            stop,
            target,
            `Fib ${(p.fibLow * 100).toFixed(0)}–${(p.fibHigh * 100).toFixed(0)}% confluence`
          );
          if (signal) signals[i] = signal;
        }
      }
    }
    return signals;
  }

  if (cfg.strategy === "topdown") {
    const htf1Ms = Math.max(baseMs, 15 * 60_000);
    const htf2Ms = Math.max(htf1Ms * 4, 60 * 60_000);
    const htf1 = resampleCandles(candles, htf1Ms);
    const bias = htfBiasSeries(candles, htf2Ms, p.trendSlow);
    const swings = pivots(htf1, 2);
    type Level = {
      price: number;
      kind: "res" | "sup";
      confirmedAt: number;
      usedAt: number;
    };
    const levels: Level[] = [];
    for (const idx of swings.highs) {
      const confirmed = htf1[idx + 2];
      if (!confirmed) continue;
      levels.push({
        price: htf1[idx].h,
        kind: "res",
        confirmedAt: confirmed.t + htf1Ms,
        usedAt: -9999,
      });
    }
    for (const idx of swings.lows) {
      const confirmed = htf1[idx + 2];
      if (!confirmed) continue;
      levels.push({
        price: htf1[idx].l,
        kind: "sup",
        confirmedAt: confirmed.t + htf1Ms,
        usedAt: -9999,
      });
    }
    levels.sort((x, y) => x.confirmedAt - y.confirmedAt);
    const active: Level[] = [];
    let ptr = 0;
    for (let i = 0; i < n; i++) {
      const bar = candles[i];
      const a = atrSeries[i];
      while (ptr < levels.length && levels[ptr].confirmedAt <= bar.t) {
        active.push(levels[ptr]);
        ptr++;
      }
      if (active.length > 30) active.splice(0, active.length - 30);
      if (
        !Number.isFinite(a) ||
        a <= 0 ||
        signals[i] ||
        bias[i] === "neutral"
      )
        continue;
      if (isNewsSpike(bar, a, p.newsAtrMult)) continue;

      if (bias[i] === "bullish") {
        let support = -Infinity;
        for (const level of active) {
          if (
            level.kind === "sup" &&
            level.price <= bar.h + a * 0.1 &&
            level.price > support &&
            i - level.usedAt >= 30
          )
            support = level.price;
        }
        if (!Number.isFinite(support)) continue;
        const zoneLo = support - a * 0.15;
        const zoneHi = support + a * 0.15;
        if (
          bar.l > zoneHi ||
          bar.h < zoneLo ||
          bar.c < support ||
          !bullishReversal(bar, candles[i - 1])
        )
          continue;
        const entry = bar.c;
        const stop = Math.min(zoneLo, bar.l) - a * 0.2;
        const risk = entry - stop;
        if (risk <= 0) continue;
        let target = entry + risk * p.rr;
        let nearest = Infinity;
        for (const level of active) {
          if (
            level.kind === "res" &&
            level.price > entry + a * 0.2 &&
            level.price < nearest
          )
            nearest = level.price;
        }
        if (Number.isFinite(nearest)) target = nearest;
        const signal = safeSignal(
          "buy",
          entry,
          stop,
          target,
          `Top-down bullish · zona HTF ${support.toFixed(2)}`
        );
        if (signal) {
          signals[i] = signal;
          for (const level of active)
            if (level.kind === "sup" && level.price === support)
              level.usedAt = i;
        }
      } else {
        let resistance = Infinity;
        for (const level of active) {
          if (
            level.kind === "res" &&
            level.price >= bar.l - a * 0.1 &&
            level.price < resistance &&
            i - level.usedAt >= 30
          )
            resistance = level.price;
        }
        if (!Number.isFinite(resistance)) continue;
        const zoneLo = resistance - a * 0.15;
        const zoneHi = resistance + a * 0.15;
        if (
          bar.h < zoneLo ||
          bar.l > zoneHi ||
          bar.c > resistance ||
          !bearishReversal(bar, candles[i - 1])
        )
          continue;
        const entry = bar.c;
        const stop = Math.max(zoneHi, bar.h) + a * 0.2;
        const risk = stop - entry;
        if (risk <= 0) continue;
        let target = entry - risk * p.rr;
        let nearest = -Infinity;
        for (const level of active) {
          if (
            level.kind === "sup" &&
            level.price < entry - a * 0.2 &&
            level.price > nearest
          )
            nearest = level.price;
        }
        if (Number.isFinite(nearest)) target = nearest;
        const signal = safeSignal(
          "sell",
          entry,
          stop,
          target,
          `Top-down bearish · zona HTF ${resistance.toFixed(2)}`
        );
        if (signal) {
          signals[i] = signal;
          for (const level of active)
            if (level.kind === "res" && level.price === resistance)
              level.usedAt = i;
        }
      }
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
  candles = sanitizeCandles(candles);
  const params = normalizeParams(config.params);
  const cfg: BacktestConfig = { ...config, params };
  const n = candles.length;
  const signals = buildStrategySignals(candles, cfg);
  const spread = Math.max(0, cfg.spread);
  const commission = Math.max(0, cfg.commissionPerLot);

  let balance = cfg.balance;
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
    exactTarget?: boolean;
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
        const rrTarget = isBuy
          ? entry + rawRisk * params.rr
          : entry - rawRisk * params.rr;
        // Level target (middle band, S/R, fibonacci) hanya dipakai jika masih
        // di sisi entry yang benar dan reward-nya masuk akal. Fill gap tidak
        // boleh membuat TP berada di belakang entry.
        let tp = rrTarget;
        if (pending.exactTarget) {
          const reward = isBuy ? pending.target - entry : entry - pending.target;
          if (
            Number.isFinite(reward) &&
            reward >= Math.max(MIN_RISK, rawRisk * 0.25) &&
            reward <= rawRisk * 50
          )
            tp = pending.target;
        }
        const lots = calculateBacktestLots(
          balance,
          params.riskPct,
          rawRisk
        );
        const marginNeeded = (lots * CONTRACT * entry) / 100;
        if (lots > 0 && marginNeeded <= balance * 0.9) {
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
    cfg.balance,
    cfg.interval,
    barsInMarket,
    candles.map(c => c.t)
  );

  return { config: cfg, trades, bars, equity, metrics, candles, startedAt };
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
