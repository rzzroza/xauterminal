// server/_core/apiApp.ts
import "dotenv/config";
import express from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";

// shared/const.ts
var COOKIE_NAME = "webdev_app_session";
var ONE_YEAR_MS = 1e3 * 60 * 60 * 24 * 365;
var SESSION_TTL_MS = 1e3 * 60 * 60 * 12;
var AXIOS_TIMEOUT_MS = 3e4;
var UNAUTHED_ERR_MSG = "Please login (10001)";
var NOT_ADMIN_ERR_MSG = "You do not have required permission (10002)";
var decodeOAuthState = (state) => {
  let decoded;
  try {
    decoded = atob(state);
  } catch {
    return { redirectUri: "" };
  }
  try {
    const parsed = JSON.parse(decoded);
    if (parsed && typeof parsed.redirectUri === "string") return parsed;
  } catch {
  }
  return { redirectUri: decoded };
};

// server/routers.ts
import { z as z2 } from "zod";
import { TRPCError as TRPCError3 } from "@trpc/server";

// client/src/lib/engine.ts
var STRATEGY_IDS = [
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
  "topdown"
];
function isStrategyId(value) {
  return typeof value === "string" && STRATEGY_IDS.includes(value);
}
var DEFAULT_PARAMS = {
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
  newsAtrMult: 2.5
};
var PARAM_DEFS = {
  riskPct: { label: "Risiko / trade", hint: "%", min: 0.1, max: 100 },
  rr: { label: "Risk : Reward", hint: "R", min: 0.5, max: 20 },
  fastEma: { label: "EMA cepat", min: 2, max: 400, integer: true },
  slowEma: { label: "EMA lambat", min: 3, max: 400, integer: true },
  lookback: { label: "Lookback", hint: "bar", min: 3, max: 240, integer: true },
  volMult: { label: "Filter volume", hint: "\xD7", min: 0.2, max: 10 },
  atrMult: { label: "ATR stop", hint: "\xD7ATR", min: 0.2, max: 10 },
  scalpFast: { label: "EMA scalp cepat", min: 2, max: 50, integer: true },
  scalpSlow: { label: "EMA scalp lambat", min: 3, max: 100, integer: true },
  stochPeriod: {
    label: "Periode stochastic",
    hint: "bar",
    min: 2,
    max: 100,
    integer: true
  },
  stochSmooth: {
    label: "Smoothing stochastic",
    hint: "bar",
    min: 1,
    max: 20,
    integer: true
  },
  stochLow: { label: "Stoch oversold", hint: "%", min: 1, max: 49 },
  stochHigh: { label: "Stoch overbought", hint: "%", min: 51, max: 99 },
  bbPeriod: {
    label: "Periode Bollinger",
    hint: "bar",
    min: 5,
    max: 100,
    integer: true
  },
  bbStd: { label: "Bollinger deviasi", hint: "\u03C3", min: 0.5, max: 5 },
  rsiPeriod: {
    label: "Periode RSI",
    hint: "bar",
    min: 2,
    max: 100,
    integer: true
  },
  rsiLow: { label: "RSI oversold", hint: "%", min: 1, max: 49 },
  rsiHigh: { label: "RSI overbought", hint: "%", min: 51, max: 99 },
  adxPeriod: {
    label: "Periode ADX",
    hint: "bar",
    min: 2,
    max: 100,
    integer: true
  },
  adxMin: { label: "Batas ADX trending", hint: "ADX", min: 5, max: 60 },
  trendFast: {
    label: "EMA tren cepat",
    hint: "bar",
    min: 5,
    max: 200,
    integer: true
  },
  trendSlow: {
    label: "EMA tren lambat",
    hint: "bar",
    min: 20,
    max: 400,
    integer: true
  },
  macdFast: { label: "MACD cepat", min: 2, max: 100, integer: true },
  macdSlow: { label: "MACD lambat", min: 3, max: 200, integer: true },
  macdSignal: {
    label: "MACD signal",
    hint: "bar",
    min: 2,
    max: 100,
    integer: true
  },
  fibLow: { label: "Fib retrace atas", hint: "rasio", min: 0.1, max: 0.9 },
  fibHigh: { label: "Fib retrace bawah", hint: "rasio", min: 0.1, max: 0.95 },
  newsAtrMult: {
    label: "Filter spike berita",
    hint: "\xD7ATR",
    min: 0,
    max: 10
  }
};
var PARAM_KEYS = Object.keys(PARAM_DEFS);
var clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
function normalizeParams(input) {
  const src = input ?? {};
  const pick = (key) => {
    const def = PARAM_DEFS[key];
    const raw = Number(src[key]);
    const fallback = DEFAULT_PARAMS[key];
    const value = Number.isFinite(raw) ? raw : fallback;
    const bounded = clamp(value, def.min, def.max);
    return def.integer ? Math.round(bounded) : bounded;
  };
  const out = {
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
    newsAtrMult: pick("newsAtrMult")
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
var BARS_PER_YEAR = {
  "1m": 525600 * (5 / 7),
  "5m": 105120 * (5 / 7),
  "15m": 35040 * (5 / 7),
  "1h": 8760 * (5 / 7)
};
function ema(values, period) {
  const out = new Array(values.length).fill(NaN);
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
function sma(values, period) {
  const out = new Array(values.length).fill(NaN);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}
function atr(candles, period = 14) {
  const out = new Array(candles.length).fill(NaN);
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
function pivots(candles, k = 2) {
  const highs = [];
  const lows = [];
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
var TF_MS = {
  "1m": 6e4,
  "5m": 3e5,
  "15m": 9e5,
  "1h": 36e5
};
function sanitizeCandles(input) {
  if (!Array.isArray(input)) return [];
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const c of input) {
    if (!c || typeof c !== "object") continue;
    const { t: t2, o, h, l, c: close, v } = c;
    if (!Number.isFinite(t2) || !Number.isFinite(o) || !Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(close) || o <= 0 || h <= 0 || l <= 0 || close <= 0 || h < l || h < Math.max(o, close) || l > Math.min(o, close) || seen.has(t2))
      continue;
    seen.add(t2);
    out.push({
      t: t2,
      o,
      h,
      l,
      c: close,
      v: Number.isFinite(v) && v >= 0 ? v : 0
    });
  }
  return out.sort((a, b) => a.t - b.t);
}
function emaFinite(values, period) {
  const out = new Array(values.length).fill(NaN);
  const start = values.findIndex(Number.isFinite);
  if (start < 0 || period <= 0) return out;
  const compact = values.slice(start);
  const series = ema(compact, Math.max(2, Math.round(period)));
  for (let i = 0; i < series.length; i++) out[start + i] = series[i];
  return out;
}
function rsi(values, period = 14) {
  const n = values.length;
  const out = new Array(n).fill(NaN);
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
  const value = () => avgLoss === 0 ? avgGain === 0 ? 50 : 100 : 100 - 100 / (1 + avgGain / avgLoss);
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
function smoothValid(values, period) {
  const n = values.length;
  const out = new Array(n).fill(NaN);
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
function stochastic(candles, period = 14, smooth = 3) {
  const n = candles.length;
  const raw = new Array(n).fill(NaN);
  const p = Math.max(2, Math.round(period));
  for (let i = p - 1; i < n; i++) {
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = i - p + 1; j <= i; j++) {
      hi = Math.max(hi, candles[j].h);
      lo = Math.min(lo, candles[j].l);
    }
    const range = hi - lo;
    raw[i] = range > 0 ? (candles[i].c - lo) / range * 100 : 50;
  }
  const k = smoothValid(raw, smooth);
  const d = smoothValid(k, smooth);
  return { k, d };
}
function bollinger(values, period = 20, mult = 2) {
  const n = values.length;
  const p = Math.max(2, Math.round(period));
  const dev = Math.max(0.1, mult);
  const mid = sma(values, p);
  const upper = new Array(n).fill(NaN);
  const lower = new Array(n).fill(NaN);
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
function adx(candles, period = 14) {
  const n = candles.length;
  const out = new Array(n).fill(NaN);
  const p = Math.max(2, Math.round(period));
  if (n <= p * 2) return out;
  const tr = new Array(n).fill(0);
  const plusDm = new Array(n).fill(0);
  const minusDm = new Array(n).fill(0);
  for (let i = 1; i < n; i++) {
    const c = candles[i];
    const prev2 = candles[i - 1];
    tr[i] = Math.max(c.h - c.l, Math.abs(c.h - prev2.c), Math.abs(c.l - prev2.c));
    const up = c.h - prev2.h;
    const down = prev2.l - c.l;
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
  const dx = new Array(n).fill(NaN);
  const recordDx = (i) => {
    const plusDi = trSum > 0 ? 100 * plusSum / trSum : 0;
    const minusDi = trSum > 0 ? 100 * minusSum / trSum : 0;
    const sum2 = plusDi + minusDi;
    dx[i] = sum2 > 0 ? 100 * Math.abs(plusDi - minusDi) / sum2 : 0;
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
function macd(values, fast = 12, slow = 26, signalPeriod = 9) {
  const n = values.length;
  const fastLine = ema(values, Math.max(2, Math.round(fast)));
  const slowLine = ema(values, Math.max(3, Math.round(slow)));
  const line = new Array(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    if (Number.isFinite(fastLine[i]) && Number.isFinite(slowLine[i]))
      line[i] = fastLine[i] - slowLine[i];
  }
  const signal = emaFinite(line, Math.max(2, Math.round(signalPeriod)));
  const histogram = new Array(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    if (Number.isFinite(line[i]) && Number.isFinite(signal[i]))
      histogram[i] = line[i] - signal[i];
  }
  return { line, signal, histogram };
}
function resampleCandles(candles, bucketMs) {
  if (!Number.isFinite(bucketMs) || bucketMs <= 0) return [];
  const map = /* @__PURE__ */ new Map();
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
function biasFromEma(candles, values, index2) {
  if (index2 < 3 || !Number.isFinite(values[index2])) return "neutral";
  const look = 3;
  if (!Number.isFinite(values[index2 - look])) return "neutral";
  const slope = values[index2] - values[index2 - look];
  const material = Math.abs(slope) >= Math.max(0.01, candles[index2].c * 2e-4);
  if (candles[index2].c > values[index2] && slope > 0 && material)
    return "bullish";
  if (candles[index2].c < values[index2] && slope < 0 && material)
    return "bearish";
  return "neutral";
}
function htfBiasSeries(candles, bucketMs, emaPeriod) {
  const n = candles.length;
  const out = new Array(n).fill("neutral");
  if (n === 0) return out;
  const htf = resampleCandles(candles, bucketMs);
  if (htf.length >= 10) {
    const closes2 = htf.map((c) => c.c);
    const period2 = Math.min(
      Math.max(10, Math.round(emaPeriod)),
      Math.max(5, Math.floor(htf.length * 0.6))
    );
    const e2 = emaFinite(closes2, period2);
    const biasAt = htf.map((_, j2) => biasFromEma(htf, e2, j2));
    let j = -1;
    for (let i = 0; i < n; i++) {
      while (j + 1 < htf.length && htf[j + 1].t + bucketMs <= candles[i].t) j++;
      if (j >= 0) out[i] = biasAt[j];
    }
    return out;
  }
  const closes = candles.map((c) => c.c);
  const period = Math.min(
    Math.max(20, Math.round(emaPeriod)),
    Math.max(5, Math.floor(n * 0.6))
  );
  const e = emaFinite(closes, period);
  for (let i = 0; i < n; i++) out[i] = biasFromEma(candles, e, i);
  return out;
}
function rollingHighLow(candles, lookback) {
  const n = candles.length;
  const look = Math.max(1, Math.round(lookback));
  const highs = new Array(n).fill(NaN);
  const lows = new Array(n).fill(NaN);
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
var MIN_RISK = 0.02;
var MAX_RISK_FRACTION = 0.03;
function safeSignal(side, ref, stop, target, reason, exactTarget = true) {
  if (![ref, stop, target].every((v) => Number.isFinite(v) && v > 0))
    return null;
  const risk = side === "buy" ? ref - stop : stop - ref;
  const reward = side === "buy" ? target - ref : ref - target;
  if (!Number.isFinite(risk) || !Number.isFinite(reward)) return null;
  if (risk < MIN_RISK || reward < MIN_RISK) return null;
  if (risk > ref * MAX_RISK_FRACTION) return null;
  return { side, stop, target, reason, ref, exactTarget };
}
function candleRange(c) {
  return c.h - c.l;
}
function bullPin(c) {
  const range = candleRange(c);
  if (range <= 0) return false;
  const body = Math.abs(c.c - c.o);
  const lowerWick = Math.min(c.o, c.c) - c.l;
  return lowerWick >= Math.max(body * 2, range * 0.5) && c.c >= c.l + range * 0.6;
}
function bearPin(c) {
  const range = candleRange(c);
  if (range <= 0) return false;
  const body = Math.abs(c.c - c.o);
  const upperWick = c.h - Math.max(c.o, c.c);
  return upperWick >= Math.max(body * 2, range * 0.5) && c.c <= c.l + range * 0.4;
}
function bullEngulf(c, prev) {
  return c.c > c.o && prev.c < prev.o && c.c >= prev.o && c.o <= prev.c;
}
function bearEngulf(c, prev) {
  return c.c < c.o && prev.c > prev.o && c.c <= prev.o && c.o >= prev.c;
}
function bullishReversal(c, prev) {
  const range = candleRange(c);
  if (range <= 0) return false;
  const strongClose = c.c > c.o && c.c >= c.l + range * 0.6 && (c.c - c.o) / range >= 0.45;
  return bullPin(c) || (prev ? bullEngulf(c, prev) : false) || strongClose;
}
function bearishReversal(c, prev) {
  const range = candleRange(c);
  if (range <= 0) return false;
  const strongClose = c.c < c.o && c.c <= c.l + range * 0.4 && (c.o - c.c) / range >= 0.45;
  return bearPin(c) || (prev ? bearEngulf(c, prev) : false) || strongClose;
}
function isLiquidSession(timestamp2) {
  const date = new Date(timestamp2);
  const day = date.getUTCDay();
  if (day === 0 || day === 6) return false;
  const hour = date.getUTCHours() + date.getUTCMinutes() / 60;
  return hour >= 7 && hour < 21;
}
function isNewsSpike(bar, atrNow, mult) {
  if (!Number.isFinite(atrNow) || atrNow <= 0 || mult <= 0) return false;
  return candleRange(bar) > atrNow * mult;
}
function sessionId(timestamp2) {
  const hour = new Date(timestamp2).getUTCHours();
  const day = new Date(timestamp2).toISOString().slice(0, 10);
  if (hour >= 0 && hour < 7) return `${day}:asia`;
  if (hour >= 7 && hour < 13) return `${day}:london`;
  if (hour >= 13 && hour < 21) return `${day}:newyork`;
  return `${day}:off`;
}
function higherTimeframeBias(candles, end) {
  if (end < 8) return "neutral";
  const duration = Math.max(
    6e4,
    candles[Math.min(end, candles.length - 1)].t - candles[Math.max(0, end - 1)].t
  );
  const bucketMs = duration <= 5 * 6e4 ? 15 * 6e4 : 60 * 6e4;
  const closes = /* @__PURE__ */ new Map();
  for (let i = 0; i < end; i++)
    closes.set(Math.floor(candles[i].t / bucketMs), candles[i].c);
  const values = [...closes.values()];
  if (values.length < 4) return "neutral";
  const recent = values.slice(-4);
  const slope = Math.abs(recent[3] - recent[0]) / Math.max(1, Math.abs(recent[0]));
  const material = slope >= 15e-4;
  const up = material && recent[3] > recent[2] && recent[2] >= recent[1] && recent[1] >= recent[0];
  const down = material && recent[3] < recent[2] && recent[2] <= recent[1] && recent[1] <= recent[0];
  return up ? "bullish" : down ? "bearish" : "neutral";
}
function psychologicalLevels(price, step = 50) {
  const base = Math.floor(price / step) * step;
  return [base, base + step, base - step];
}
function liquidityLevels(candles, i, look) {
  const from = Math.max(0, i - look);
  let swingHigh = -Infinity;
  let swingLow = Infinity;
  for (let j = from; j < i; j++) {
    swingHigh = Math.max(swingHigh, candles[j].h);
    swingLow = Math.min(swingLow, candles[j].l);
  }
  const highs = [];
  const lows = [];
  for (let j = from; j < i; j++) {
    if (Math.abs(candles[j].h - swingHigh) <= Math.max(0.08, swingHigh * 15e-5))
      highs.push(candles[j].h);
    if (Math.abs(candles[j].l - swingLow) <= Math.max(0.08, swingLow * 15e-5))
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
    ...psych.filter((level) => level > candles[i].c)
  );
  const ssl = Math.min(
    swingLow,
    ...lows,
    sessionLow,
    previousSessionLow,
    ...psych.filter((level) => level < candles[i].c)
  );
  return { bsl, ssl };
}
function buildStrategySignals(candles, cfg) {
  candles = sanitizeCandles(candles);
  const n = candles.length;
  const signals = new Array(n).fill(null);
  if (!isStrategyId(cfg.strategy)) return signals;
  const p = normalizeParams(cfg.params);
  const atrSeries = atr(candles, 14);
  const closes = candles.map((c) => c.c);
  const baseMs = TF_MS[cfg.interval] ?? 3e5;
  if (cfg.strategy === "emacross") {
    const fast = ema(closes, Math.max(2, p.fastEma));
    const slow = ema(closes, Math.max(3, p.slowEma));
    for (let i = 1; i < n; i++) {
      if (!Number.isFinite(fast[i]) || !Number.isFinite(slow[i]) || !Number.isFinite(atrSeries[i]))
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
          ref: candles[i].c
        };
      if (crossedDown)
        signals[i] = {
          side: "sell",
          stop: candles[i].c + risk,
          target: candles[i].c - risk * p.rr,
          reason: "EMA cross down",
          ref: candles[i].c
        };
    }
    return signals;
  }
  if (cfg.strategy === "orderflow") {
    const look = Math.max(5, Math.round(p.lookback));
    const volAvg = sma(
      candles.map((c) => c.v),
      look
    );
    const highest = new Array(n).fill(NaN);
    const lowest = new Array(n).fill(NaN);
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
      if (range <= 0 || !Number.isFinite(volAvg[i]) || !Number.isFinite(atrSeries[i]))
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
          ref: c.c
        };
      } else if (c.c < lowest[i] && volumeOk && closePos < 0.4) {
        signals[i] = {
          side: "sell",
          stop: c.c + risk,
          target: c.c - risk * p.rr,
          reason: `Breakdown ${look}b + volume ${(c.v / volAvg[i]).toFixed(1)}x`,
          ref: c.c
        };
      }
    }
    return signals;
  }
  if (cfg.strategy === "liquidity") {
    const look = Math.max(8, Math.round(p.lookback));
    const structureLook = Math.max(3, Math.min(8, Math.round(look / 2)));
    const maxWait = Math.min(12, Math.max(4, Math.round(p.atrMult * 8)));
    const sweeps = [];
    for (let i = look; i < n; i++) {
      const c = candles[i];
      const atrNow = atrSeries[i];
      if (!Number.isFinite(atrNow) || atrNow <= 0) continue;
      const { bsl, ssl } = liquidityLevels(candles, i, look);
      const range = c.h - c.l;
      if (range <= 0) continue;
      const closePos = (c.c - c.l) / range;
      const rejectionBuffer = atrNow * 0.08;
      if (Number.isFinite(ssl) && c.l < ssl - rejectionBuffer && c.c > ssl && closePos >= 0.45) {
        sweeps.push({
          side: "buy",
          index: i,
          extreme: c.l,
          level: ssl,
          bias: higherTimeframeBias(candles, i)
        });
      } else if (Number.isFinite(bsl) && c.h > bsl + rejectionBuffer && c.c < bsl && closePos <= 0.55) {
        sweeps.push({
          side: "sell",
          index: i,
          extreme: c.h,
          level: bsl,
          bias: higherTimeframeBias(candles, i)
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
          structure = sweep.side === "buy" ? Math.max(structure, candles[j].h) : Math.min(structure, candles[j].l);
        }
        if (sweep.mssIndex && i > sweep.mssIndex) {
          const entry2 = sweep.entry;
          const touched = sweep.side === "buy" ? bar.l <= sweep.zoneHi && bar.h >= sweep.zoneLo && bar.c >= entry2 : bar.h >= sweep.zoneLo && bar.l <= sweep.zoneHi && bar.c <= entry2;
          if (touched) {
            signals[i] = {
              side: sweep.side,
              stop: sweep.stop,
              target: sweep.target,
              reason: `${sweep.side === "buy" ? "SSL" : "BSL"} sweep \u2192 ${sweep.side === "buy" ? "bullish" : "bearish"} MSS + displacement \u2192 ${sweep.hasFvg ? "FVG" : "order block"} retrace`,
              ref: entry2
            };
            sweeps.splice(s, 1);
          }
          continue;
        }
        const body = Math.abs(bar.c - bar.o);
        const displacement = body >= atrNow * 0.5 && (sweep.side === "buy" ? bar.c > bar.o : bar.c < bar.o);
        const mss = sweep.side === "buy" ? bar.c > structure : bar.c < structure;
        const biasAllows = sweep.bias === "neutral" || (sweep.side === "buy" ? sweep.bias === "bullish" : sweep.bias === "bearish");
        if (!mss || !displacement || !biasAllows) continue;
        const fvgLo = sweep.side === "buy" && i >= 2 ? candles[i - 2].h : sweep.side === "sell" && i >= 2 ? candles[i].h : NaN;
        const fvgHi = sweep.side === "buy" && i >= 2 ? candles[i].l : sweep.side === "sell" && i >= 2 ? candles[i - 2].l : NaN;
        const hasFvg = Number.isFinite(fvgLo) && Number.isFinite(fvgHi) && fvgHi > fvgLo;
        const zoneLo = hasFvg ? Math.min(fvgLo, fvgHi) : Math.min(bar.o, bar.c);
        const zoneHi = hasFvg ? Math.max(fvgLo, fvgHi) : Math.max(bar.o, bar.c);
        if (!Number.isFinite(zoneLo) || !Number.isFinite(zoneHi) || zoneHi <= zoneLo)
          continue;
        const entry = (zoneLo + zoneHi) / 2;
        const stop = sweep.side === "buy" ? sweep.extreme - atrNow * 0.25 : sweep.extreme + atrNow * 0.25;
        const risk = Math.abs(entry - stop);
        if (risk <= 0 || !Number.isFinite(risk)) continue;
        const { bsl: bsl2, ssl: ssl2 } = liquidityLevels(candles, sweep.index, look * 2);
        const liquidityTarget = sweep.side === "buy" ? bsl2 : ssl2;
        const target = sweep.side === "buy" && liquidityTarget > entry + risk ? liquidityTarget : sweep.side === "sell" && liquidityTarget < entry - risk ? liquidityTarget : sweep.side === "buy" ? entry + risk * p.rr : entry - risk * p.rr;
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
      candles.map((c) => c.v),
      look
    );
    for (let i = look; i < n; i++) {
      const c = candles[i];
      const range = c.h - c.l;
      const body = Math.abs(c.c - c.o);
      if (range <= 0 || !Number.isFinite(volAvg[i]) || !Number.isFinite(atrSeries[i]))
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
        const stop = priorHigh - atrSeries[i] * Math.max(0.35, p.atrMult * 0.35);
        const risk = c.c - stop;
        if (risk > 0) {
          signals[i] = {
            side: "buy",
            stop,
            target: c.c + risk * p.rr,
            reason: `Bullish breakout ${look}b \xB7 body ${(bodyRatio * 100).toFixed(0)}%`,
            ref: c.c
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
            reason: `Bearish breakout ${look}b \xB7 body ${(bodyRatio * 100).toFixed(0)}%`,
            ref: c.c
          };
        }
      }
    }
    return signals;
  }
  if (cfg.strategy === "imbalance") {
    const gaps = [];
    const maxAge = Math.max(10, Math.round(p.lookback)) * 2;
    for (let i = 2; i < n; i++) {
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
              ref: entry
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
              ref: entry
            };
          }
          gaps.splice(g, 1);
          continue;
        }
        if (gap.side === "buy" && bar.c < gap.lo || gap.side === "sell" && bar.c > gap.hi)
          gaps.splice(g, 1);
      }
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
      if (!Number.isFinite(a) || a <= 0 || !Number.isFinite(fast[i]) || !Number.isFinite(slow[i]) || !Number.isFinite(fast[i - 1]) || !Number.isFinite(slow[i - 1]) || !Number.isFinite(stoch.k[i]) || !Number.isFinite(stoch.k[i - 1]) || !Number.isFinite(stoch.d[i]))
        continue;
      if (!isLiquidSession(bar.t)) continue;
      if (isNewsSpike(bar, a, p.newsAtrMult)) continue;
      const crossedUp = fast[i - 1] <= slow[i - 1] && fast[i] > slow[i];
      const crossedDown = fast[i - 1] >= slow[i - 1] && fast[i] < slow[i];
      const stochUp = stoch.k[i] > stoch.d[i] && stoch.k[i] > stoch.k[i - 1] && stoch.k[i] < p.stochHigh && (stoch.k[i - 1] < p.stochLow || stoch.k[i] < 50);
      const stochDown = stoch.k[i] < stoch.d[i] && stoch.k[i] < stoch.k[i - 1] && stoch.k[i] > p.stochLow && (stoch.k[i - 1] > p.stochHigh || stoch.k[i] > 50);
      if (crossedUp && stochUp) {
        let swingLow = Infinity;
        for (let j = i - look; j < i; j++)
          swingLow = Math.min(swingLow, candles[j].l);
        if (!Number.isFinite(swingLow)) continue;
        const entry = bar.c;
        const stop = Math.min(swingLow, bar.l) - a * 0.15;
        const risk = entry - stop;
        if (risk <= 0) continue;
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
    const structureLook = Math.max(3, Math.min(8, Math.round(look / 2)));
    const { highs: highs2, lows: lows2 } = rollingHighLow(candles, structureLook);
    const bias = htfBiasSeries(candles, baseMs * 4, p.trendSlow);
    const maxWait = Math.max(12, Math.min(40, look * 2));
    const zones = [];
    for (let i = look; i < n; i++) {
      const bar = candles[i];
      const a = atrSeries[i];
      if (!Number.isFinite(a) || a <= 0) continue;
      for (let z3 = zones.length - 1; z3 >= 0; z3--) {
        const zone = zones[z3];
        if (i - zone.born > maxWait) {
          zones.splice(z3, 1);
          continue;
        }
        const touched = zone.side === "buy" ? bar.l <= zone.hi && bar.h >= zone.lo : bar.h >= zone.lo && bar.l <= zone.hi;
        if (!touched) {
          const invalid = zone.side === "buy" ? bar.c < zone.lo - a * 0.6 : bar.c > zone.hi + a * 0.6;
          if (invalid) zones.splice(z3, 1);
          continue;
        }
        if (signals[i]) continue;
        const confirmed = zone.side === "buy" ? bullishReversal(bar, candles[i - 1]) && bar.c >= zone.lo : bearishReversal(bar, candles[i - 1]) && bar.c <= zone.hi;
        if (!confirmed) continue;
        const entry = bar.c;
        const stop = zone.side === "buy" ? Math.min(zone.lo, bar.l) - a * 0.2 : Math.max(zone.hi, bar.h) + a * 0.2;
        const risk = zone.side === "buy" ? entry - stop : stop - entry;
        if (risk <= 0) continue;
        const target = zone.side === "buy" ? Math.max(zone.targetRef, entry + risk * p.rr * 0.8) : Math.min(zone.targetRef, entry - risk * p.rr * 0.8);
        const signal = safeSignal(
          zone.side,
          entry,
          stop,
          target,
          `${zone.side === "buy" ? "Bullish" : "Bearish"} order block retest + ${bullPin(bar) || bearPin(bar) ? "pin bar" : "engulfing/close"}`
        );
        if (signal) {
          signals[i] = signal;
          zones.splice(z3, 1);
        }
      }
      const body = Math.abs(bar.c - bar.o);
      const displacement = body >= a * 0.6;
      const bull = displacement && bar.c > bar.o && bar.c > highs2[i];
      const bear = displacement && bar.c < bar.o && bar.c < lows2[i];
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
      if (zones.some(
        (zone) => zone.side === (bull ? "buy" : "sell") && Math.abs((zone.lo + zone.hi) / 2 - mid) < a * 0.5
      ))
        continue;
      zones.push({
        side: bull ? "buy" : "sell",
        lo,
        hi,
        born: i,
        targetRef: bull ? highs2[i] + a * 0.75 : lows2[i] - a * 0.75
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
      if (!Number.isFinite(a) || a <= 0 || !Number.isFinite(bands.mid[i]) || !Number.isFinite(bands.upper[i]) || !Number.isFinite(bands.lower[i]) || !Number.isFinite(rsiSeries[i]) || !Number.isFinite(adxSeries[i]))
        continue;
      if (adxSeries[i] > p.adxMin) continue;
      if (isNewsSpike(bar, a, p.newsAtrMult)) continue;
      if (bar.l <= bands.lower[i] && bar.c > bands.lower[i] && rsiSeries[i] < p.rsiLow) {
        const entry = bar.c;
        const stop = Math.min(bar.l, bands.lower[i]) - a * 0.2;
        const risk = entry - stop;
        if (risk <= 0) continue;
        const target = bands.mid[i] > entry + risk * 0.5 ? bands.mid[i] : entry + risk * p.rr;
        const signal = safeSignal(
          "buy",
          entry,
          stop,
          target,
          `BB lower + RSI ${rsiSeries[i].toFixed(0)} \xB7 ADX ${adxSeries[i].toFixed(0)}`
        );
        if (signal) signals[i] = signal;
      } else if (bar.h >= bands.upper[i] && bar.c < bands.upper[i] && rsiSeries[i] > p.rsiHigh) {
        const entry = bar.c;
        const stop = Math.max(bar.h, bands.upper[i]) + a * 0.2;
        const risk = stop - entry;
        if (risk <= 0) continue;
        const target = bands.mid[i] < entry - risk * 0.5 ? bands.mid[i] : entry - risk * p.rr;
        const signal = safeSignal(
          "sell",
          entry,
          stop,
          target,
          `BB upper + RSI ${rsiSeries[i].toFixed(0)} \xB7 ADX ${adxSeries[i].toFixed(0)}`
        );
        if (signal) signals[i] = signal;
      }
    }
    return signals;
  }
  if (cfg.strategy === "volbreakout") {
    const look = Math.max(5, Math.round(p.lookback));
    const { highs: highs2, lows: lows2 } = rollingHighLow(candles, look);
    const volAvg = sma(
      candles.map((c) => c.v),
      look
    );
    const rollingRanges = new Array(n).fill(NaN);
    for (let i = look; i < n; i++) {
      if (Number.isFinite(highs2[i]) && Number.isFinite(lows2[i]))
        rollingRanges[i] = highs2[i] - lows2[i];
    }
    const maxWait = 10;
    const setups = [];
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
        const retest = setup.side === "buy" ? bar.l <= setup.level + a * 0.1 && bar.c >= setup.level : bar.h >= setup.level - a * 0.1 && bar.c <= setup.level;
        if (!retest) {
          const failed = setup.side === "buy" ? bar.c < setup.level - setup.range / 2 : bar.c > setup.level + setup.range / 2;
          if (failed) setups.splice(s, 1);
          continue;
        }
        const entry = bar.c;
        const risk = setup.side === "buy" ? entry - setup.stop : setup.stop - entry;
        if (risk <= 0) continue;
        const target = setup.side === "buy" ? entry + setup.range * p.rr : entry - setup.range * p.rr;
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
      if (!Number.isFinite(highs2[i]) || !Number.isFinite(lows2[i]) || !Number.isFinite(volAvg[i]) || volAvg[i] <= 0)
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
      if (!Number.isFinite(range) || range <= 0 || range > a * 3 || Number.isFinite(avgRange) && range > avgRange * 1.05)
        continue;
      const body = Math.abs(bar.c - bar.o);
      const candleRange2 = bar.h - bar.l;
      const bodyRatio = candleRange2 > 0 ? body / candleRange2 : 0;
      if (bodyRatio < 0.55 || body < range * 0.25) continue;
      if (bar.v < volAvg[i] * p.volMult) continue;
      if (bar.c > highs2[i] && bar.c > bar.o) {
        setups.push({
          side: "buy",
          level: highs2[i],
          range,
          stop: lows2[i] - a * 0.15,
          born: i
        });
      } else if (bar.c < lows2[i] && bar.c < bar.o) {
        setups.push({
          side: "sell",
          level: lows2[i],
          range,
          stop: highs2[i] + a * 0.15,
          born: i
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
      if (!Number.isFinite(a) || a <= 0 || !Number.isFinite(fast[i]) || !Number.isFinite(slow[i]) || !Number.isFinite(slow[i - 10]))
        continue;
      const separation = fast[i] - slow[i];
      const up = separation > 0 && separation >= fast[i] * 5e-4 && slow[i] > slow[i - 10];
      const down = separation < 0 && -separation >= fast[i] * 5e-4 && slow[i] < slow[i - 10];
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
    const { highs: highs2, lows: lows2 } = pivots(candles, 3);
    const bias = htfBiasSeries(candles, baseMs * 4, p.trendSlow);
    const maxAge = 300;
    const levels2 = [];
    let hp = 0;
    let lp = 0;
    for (let i = 1; i < n; i++) {
      const bar = candles[i];
      const a = atrSeries[i];
      while (hp < highs2.length && highs2[hp] + 3 <= i) {
        const price = candles[highs2[hp]].h;
        if (!levels2.some(
          (level) => level.kind === "res" && Number.isFinite(a) && Math.abs(level.price - price) <= a * 0.5
        ))
          levels2.push({
            price,
            kind: "res",
            born: highs2[hp],
            usedAt: -9999
          });
        hp++;
      }
      while (lp < lows2.length && lows2[lp] + 3 <= i) {
        const price = candles[lows2[lp]].l;
        if (!levels2.some(
          (level) => level.kind === "sup" && Number.isFinite(a) && Math.abs(level.price - price) <= a * 0.5
        ))
          levels2.push({
            price,
            kind: "sup",
            born: lows2[lp],
            usedAt: -9999
          });
        lp++;
      }
      for (let l = levels2.length - 1; l >= 0; l--) {
        if (i - levels2[l].born > maxAge) levels2.splice(l, 1);
      }
      if (levels2.length > 24) levels2.splice(0, levels2.length - 24);
      if (!Number.isFinite(a) || a <= 0 || signals[i]) continue;
      if (isNewsSpike(bar, a, p.newsAtrMult)) continue;
      for (const level of levels2) {
        if (i - level.usedAt < 20) continue;
        if (Math.abs(bar.c - level.price) > a * 0.35) continue;
        if (level.kind === "sup" && bias[i] !== "bearish" && bar.l <= level.price + a * 0.1 && bar.c > level.price && bullishReversal(bar, candles[i - 1])) {
          const entry = bar.c;
          const stop = Math.min(level.price, bar.l) - a * 0.2;
          const risk = entry - stop;
          if (risk <= 0) continue;
          let target = entry + risk * p.rr;
          let nearest = Infinity;
          for (const other of levels2) {
            if (other.kind === "res" && other.price > entry + a * 0.2 && other.price < nearest)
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
        } else if (level.kind === "res" && bias[i] !== "bullish" && bar.h >= level.price - a * 0.1 && bar.c < level.price && bearishReversal(bar, candles[i - 1])) {
          const entry = bar.c;
          const stop = Math.max(level.price, bar.h) + a * 0.2;
          const risk = stop - entry;
          if (risk <= 0) continue;
          let target = entry - risk * p.rr;
          let nearest = -Infinity;
          for (const other of levels2) {
            if (other.kind === "sup" && other.price < entry - a * 0.2 && other.price > nearest)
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
      if (!Number.isFinite(a) || a <= 0 || !Number.isFinite(line.histogram[i]) || !Number.isFinite(line.histogram[i - 1]))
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
    const { highs: highs2, lows: lows2 } = rollingHighLow(candles, look);
    const start = Math.max(look + 1, p.trendSlow + 1);
    for (let i = start; i < n; i++) {
      const bar = candles[i];
      const a = atrSeries[i];
      if (!Number.isFinite(a) || a <= 0 || !Number.isFinite(fast[i]) || !Number.isFinite(slow[i]) || !Number.isFinite(highs2[i]) || !Number.isFinite(lows2[i]))
        continue;
      const range = highs2[i] - lows2[i];
      if (range < a * 2) continue;
      const up = fast[i] > slow[i] && slow[i] > slow[i - 10];
      const down = fast[i] < slow[i] && slow[i] < slow[i - 10];
      if (!up && !down) continue;
      const { bsl, ssl } = liquidityLevels(candles, i, look);
      const inZone = (level, lo, hi) => Number.isFinite(level) && level >= lo - a * 0.25 && level <= hi + a * 0.25;
      const psych = psychologicalLevels(bar.c, 50);
      if (up) {
        const zoneLo = highs2[i] - p.fibHigh * range;
        const zoneHi = highs2[i] - p.fibLow * range;
        const touched = bar.l <= zoneHi && bar.h >= zoneLo;
        const confluence = inZone(fast[i], zoneLo, zoneHi) || inZone(bsl, zoneLo, zoneHi) || inZone(ssl, zoneLo, zoneHi) || psych.some((level) => inZone(level, zoneLo, zoneHi));
        if (touched && bar.c >= zoneLo && bullishReversal(bar, candles[i - 1]) && confluence) {
          const entry = bar.c;
          const stop = highs2[i] - 0.786 * range - a * 0.15;
          const risk = entry - stop;
          if (risk <= 0 || risk > a * 2.5) continue;
          const target = highs2[i] >= entry + risk * 1.2 ? highs2[i] : highs2[i] + 0.27 * range;
          const signal = safeSignal(
            "buy",
            entry,
            stop,
            target,
            `Fib ${(p.fibLow * 100).toFixed(0)}\u2013${(p.fibHigh * 100).toFixed(0)}% confluence`
          );
          if (signal) signals[i] = signal;
        }
      } else {
        const zoneLo = lows2[i] + p.fibLow * range;
        const zoneHi = lows2[i] + p.fibHigh * range;
        const touched = bar.h >= zoneLo && bar.l <= zoneHi;
        const confluence = inZone(fast[i], zoneLo, zoneHi) || inZone(bsl, zoneLo, zoneHi) || inZone(ssl, zoneLo, zoneHi) || psych.some((level) => inZone(level, zoneLo, zoneHi));
        if (touched && bar.c <= zoneHi && bearishReversal(bar, candles[i - 1]) && confluence) {
          const entry = bar.c;
          const stop = lows2[i] + 0.786 * range + a * 0.15;
          const risk = stop - entry;
          if (risk <= 0 || risk > a * 2.5) continue;
          const target = lows2[i] <= entry - risk * 1.2 ? lows2[i] : lows2[i] - 0.27 * range;
          const signal = safeSignal(
            "sell",
            entry,
            stop,
            target,
            `Fib ${(p.fibLow * 100).toFixed(0)}\u2013${(p.fibHigh * 100).toFixed(0)}% confluence`
          );
          if (signal) signals[i] = signal;
        }
      }
    }
    return signals;
  }
  if (cfg.strategy === "topdown") {
    const htf1Ms = Math.max(baseMs, 15 * 6e4);
    const htf2Ms = Math.max(htf1Ms * 4, 60 * 6e4);
    const htf1 = resampleCandles(candles, htf1Ms);
    const bias = htfBiasSeries(candles, htf2Ms, p.trendSlow);
    const swings = pivots(htf1, 2);
    const levels2 = [];
    for (const idx of swings.highs) {
      const confirmed = htf1[idx + 2];
      if (!confirmed) continue;
      levels2.push({
        price: htf1[idx].h,
        kind: "res",
        confirmedAt: confirmed.t + htf1Ms,
        usedAt: -9999
      });
    }
    for (const idx of swings.lows) {
      const confirmed = htf1[idx + 2];
      if (!confirmed) continue;
      levels2.push({
        price: htf1[idx].l,
        kind: "sup",
        confirmedAt: confirmed.t + htf1Ms,
        usedAt: -9999
      });
    }
    levels2.sort((x, y) => x.confirmedAt - y.confirmedAt);
    const active = [];
    let ptr = 0;
    for (let i = 0; i < n; i++) {
      const bar = candles[i];
      const a = atrSeries[i];
      while (ptr < levels2.length && levels2[ptr].confirmedAt <= bar.t) {
        active.push(levels2[ptr]);
        ptr++;
      }
      if (active.length > 30) active.splice(0, active.length - 30);
      if (!Number.isFinite(a) || a <= 0 || signals[i] || bias[i] === "neutral")
        continue;
      if (isNewsSpike(bar, a, p.newsAtrMult)) continue;
      if (bias[i] === "bullish") {
        let support = -Infinity;
        for (const level of active) {
          if (level.kind === "sup" && level.price <= bar.h + a * 0.1 && level.price > support && i - level.usedAt >= 30)
            support = level.price;
        }
        if (!Number.isFinite(support)) continue;
        const zoneLo = support - a * 0.15;
        const zoneHi = support + a * 0.15;
        if (bar.l > zoneHi || bar.h < zoneLo || bar.c < support || !bullishReversal(bar, candles[i - 1]))
          continue;
        const entry = bar.c;
        const stop = Math.min(zoneLo, bar.l) - a * 0.2;
        const risk = entry - stop;
        if (risk <= 0) continue;
        let target = entry + risk * p.rr;
        let nearest = Infinity;
        for (const level of active) {
          if (level.kind === "res" && level.price > entry + a * 0.2 && level.price < nearest)
            nearest = level.price;
        }
        if (Number.isFinite(nearest)) target = nearest;
        const signal = safeSignal(
          "buy",
          entry,
          stop,
          target,
          `Top-down bullish \xB7 zona HTF ${support.toFixed(2)}`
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
          if (level.kind === "res" && level.price >= bar.l - a * 0.1 && level.price < resistance && i - level.usedAt >= 30)
            resistance = level.price;
        }
        if (!Number.isFinite(resistance)) continue;
        const zoneLo = resistance - a * 0.15;
        const zoneHi = resistance + a * 0.15;
        if (bar.h < zoneLo || bar.l > zoneHi || bar.c > resistance || !bearishReversal(bar, candles[i - 1]))
          continue;
        const entry = bar.c;
        const stop = Math.max(zoneHi, bar.h) + a * 0.2;
        const risk = stop - entry;
        if (risk <= 0) continue;
        let target = entry - risk * p.rr;
        let nearest = -Infinity;
        for (const level of active) {
          if (level.kind === "sup" && level.price < entry - a * 0.2 && level.price > nearest)
            nearest = level.price;
        }
        if (Number.isFinite(nearest)) target = nearest;
        const signal = safeSignal(
          "sell",
          entry,
          stop,
          target,
          `Top-down bearish \xB7 zona HTF ${resistance.toFixed(2)}`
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
  const { highs, lows } = pivots(candles, 2);
  const levels = [];
  let hiPtr = 0;
  let loPtr = 0;
  const tolerance = 6e-4;
  for (let i = 1; i < n; i++) {
    const bar = candles[i];
    while (hiPtr < highs.length && highs[hiPtr] < i - 1) {
      levels.push({
        price: candles[highs[hiPtr]].h,
        kind: "res",
        broken: false,
        born: highs[hiPtr],
        tested: false
      });
      hiPtr++;
    }
    while (loPtr < lows.length && lows[loPtr] < i - 1) {
      levels.push({
        price: candles[lows[loPtr]].l,
        kind: "sup",
        broken: false,
        born: lows[loPtr],
        tested: false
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
        } else if (lv.broken && !lv.tested && bar.l <= lv.price * (1 + tolerance) && bar.c > lv.price && near) {
          lv.tested = true;
          if (!signals[i] && Number.isFinite(atrSeries[i])) {
            const stop = lv.price - atrSeries[i] * Math.max(0.6, p.atrMult * 0.5);
            signals[i] = {
              side: "buy",
              stop,
              target: lv.price + (lv.price - stop) * p.rr,
              reason: `Retest resistance ${lv.price.toFixed(2)}`,
              ref: lv.price
            };
          }
        }
      } else {
        if (!lv.broken && bar.c < lv.price * (1 - tolerance)) {
          lv.broken = true;
          lv.tested = false;
        } else if (lv.broken && !lv.tested && bar.h >= lv.price * (1 - tolerance) && bar.c < lv.price && near) {
          lv.tested = true;
          if (!signals[i] && Number.isFinite(atrSeries[i])) {
            const stop = lv.price + atrSeries[i] * Math.max(0.6, p.atrMult * 0.5);
            signals[i] = {
              side: "sell",
              stop,
              target: lv.price - (stop - lv.price) * p.rr,
              reason: `Retest support ${lv.price.toFixed(2)}`,
              ref: lv.price
            };
          }
        }
      }
    }
  }
  return signals;
}

// server/_core/cookies.ts
function getSessionCookieOptions(req) {
  const forwarded = req.headers?.["x-forwarded-proto"];
  const forwardedProto = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(",")[0]?.trim();
  const secure = req.secure === true || req.protocol === "https" || forwardedProto === "https";
  return { httpOnly: true, path: "/", sameSite: "lax", secure };
}

// shared/_core/errors.ts
var HttpError = class extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
    this.name = "HttpError";
  }
};
var ForbiddenError = (msg) => new HttpError(403, msg);

// server/_core/sdk.ts
import axios from "axios";
import { parse as parseCookieHeader } from "cookie";
import { SignJWT, jwtVerify } from "jose";

// server/db.ts
import { and, desc, eq, lt, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";

// drizzle/schema.ts
import {
  bigint,
  boolean,
  double,
  index,
  int,
  mediumtext,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  uniqueIndex,
  varchar
} from "drizzle-orm/mysql-core";
var users = mysqlTable("users", {
  /**
   * Surrogate primary key. Auto-incremented numeric value managed by the database.
   * Use this for relations between users.
   */
  id: int("id").autoincrement().primaryKey(),
  /** Manus OAuth identifier (openId) returned from the OAuth callback. Unique per user. */
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  username: varchar("username", { length: 32 }).unique(),
  passwordHash: varchar("passwordHash", { length: 255 }),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  sessionVersion: int("sessionVersion").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull()
});
var authLoginAttempts = mysqlTable("auth_login_attempts", {
  bucketKey: varchar("bucketKey", { length: 64 }).primaryKey(),
  attempts: int("attempts").notNull().default(0),
  windowStartedAt: bigint("windowStartedAt", { mode: "number" }).notNull()
});
var terminalStates = mysqlTable(
  "terminal_states",
  {
    id: int("id").autoincrement().primaryKey(),
    clientId: varchar("clientId", { length: 64 }).notNull().unique(),
    state: mediumtext("state").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
  },
  (table) => [index("terminal_states_client_idx").on(table.clientId)]
);
var backtestRuns = mysqlTable(
  "backtest_runs",
  {
    id: int("id").autoincrement().primaryKey(),
    clientId: varchar("clientId", { length: 64 }).notNull(),
    strategy: varchar("strategy", { length: 48 }).notNull(),
    strategyLabel: varchar("strategyLabel", { length: 96 }).notNull(),
    timeframe: varchar("timeframe", { length: 8 }).notNull(),
    bars: int("bars").notNull(),
    params: mediumtext("params").notNull(),
    metrics: mediumtext("metrics").notNull(),
    trades: mediumtext("trades").notNull(),
    equity: mediumtext("equity").notNull(),
    netProfit: int("netProfit").notNull().default(0),
    winRate: int("winRate").notNull().default(0),
    createdAt: timestamp("createdAt").defaultNow().notNull()
  },
  (table) => [
    index("backtest_runs_client_idx").on(table.clientId, table.createdAt)
  ]
);
var exchangeAccounts = mysqlTable(
  "exchange_accounts",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("userId", { length: 64 }).notNull(),
    exchange: varchar("exchange", { length: 32 }).notNull().default("mexc"),
    environment: mysqlEnum("environment", ["live"]).notNull(),
    label: varchar("label", { length: 96 }).notNull(),
    apiKeySealed: text("apiKeySealed").notNull(),
    apiSecretSealed: text("apiSecretSealed").notNull(),
    keyFingerprint: varchar("keyFingerprint", { length: 32 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
  },
  (table) => [
    uniqueIndex("exchange_accounts_user_env_idx").on(
      table.userId,
      table.exchange,
      table.environment
    )
  ]
);
var directAutoConfigs = mysqlTable(
  "direct_auto_configs",
  {
    id: varchar("id", { length: 80 }).primaryKey(),
    userId: varchar("userId", { length: 64 }).notNull(),
    exchange: varchar("exchange", { length: 32 }).notNull().default("mexc"),
    environment: mysqlEnum("environment", ["live"]).notNull(),
    symbol: varchar("symbol", { length: 32 }).notNull(),
    timeframe: varchar("timeframe", { length: 8 }).notNull(),
    strategy: varchar("strategy", { length: 32 }).notNull(),
    params: text("params").notNull(),
    bars: int("bars").notNull(),
    balance: double("balance").notNull(),
    spread: double("spread").notNull().default(0),
    commissionPerLot: double("commissionPerLot").notNull().default(0),
    maxSpread: double("maxSpread").notNull(),
    maxPositions: int("maxPositions").notNull(),
    dailyLossPct: double("dailyLossPct").notNull(),
    riskPct: double("riskPct").notNull(),
    state: mysqlEnum("state", ["running", "stopped"]).notNull().default("stopped"),
    dayKey: varchar("dayKey", { length: 10 }),
    dayStartEquity: double("dayStartEquity"),
    lastProcessedBar: bigint("lastProcessedBar", { mode: "number" }),
    needsReconciliation: boolean("needsReconciliation").default(false).notNull(),
    orderCount: int("orderCount").notNull().default(0),
    lastOrderAt: bigint("lastOrderAt", { mode: "number" }),
    lastTickAt: bigint("lastTickAt", { mode: "number" }),
    /** Short-lived cross-instance lease; expiry allows recovery after a crash. */
    leaseUntil: bigint("leaseUntil", { mode: "number" }),
    leaseToken: varchar("leaseToken", { length: 64 }),
    lastReason: varchar("lastReason", { length: 255 }),
    lastError: varchar("lastError", { length: 500 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
  },
  (table) => [
    index("direct_auto_configs_user_idx").on(table.userId),
    index("direct_auto_configs_state_idx").on(table.state)
  ]
);
var directOrderLogs = mysqlTable(
  "direct_order_logs",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("userId", { length: 64 }).notNull(),
    configId: varchar("configId", { length: 80 }),
    environment: mysqlEnum("environment", ["live"]).notNull(),
    symbol: varchar("symbol", { length: 32 }).notNull(),
    side: varchar("side", { length: 8 }).notNull(),
    qty: double("qty").notNull(),
    stopLoss: double("stopLoss"),
    takeProfit: double("takeProfit"),
    exchangeOrderId: varchar("exchangeOrderId", { length: 64 }),
    orderLinkId: varchar("orderLinkId", { length: 32 }),
    reconciliationOutcome: mysqlEnum("reconciliationOutcome", [
      "matched",
      "not_found",
      "rejected"
    ]),
    status: varchar("status", { length: 32 }).notNull(),
    message: varchar("message", { length: 500 }),
    createdAt: timestamp("createdAt").defaultNow().notNull()
  },
  (table) => [
    index("direct_order_logs_user_idx").on(table.userId, table.createdAt),
    uniqueIndex("direct_order_logs_order_link_idx").on(table.orderLinkId)
  ]
);

// server/_core/env.ts
import { randomBytes } from "node:crypto";
var devFallbackSecret = null;
var warnedAboutDevSecret = false;
function sessionSigningSecret() {
  const configured = process.env.MANUS_JWT_SECRET ?? "";
  if (configured) return configured;
  if (process.env.NODE_ENV === "production") return "";
  if (!devFallbackSecret) {
    devFallbackSecret = randomBytes(32).toString("base64url");
    if (!warnedAboutDevSecret) {
      warnedAboutDevSecret = true;
      console.warn(
        "[Auth] MANUS_JWT_SECRET is not set; using an ephemeral development secret. Sessions reset on restart."
      );
    }
  }
  return devFallbackSecret;
}
var ENV = {
  // Legacy OAuth modules remain isolated and are no longer registered by the API.
  get appId() {
    return process.env.MANUS_PROJECT_ID ?? "";
  },
  get cookieSecret() {
    return process.env.MANUS_JWT_SECRET ?? "";
  },
  get databaseUrl() {
    return process.env.DATABASE_URL ?? "";
  },
  get oAuthServerUrl() {
    return process.env.MANUS_OAUTH_API_URL ?? "";
  },
  // Preserve the legacy hint when supplied; otherwise roles remain application data.
  get ownerOpenId() {
    return process.env.OWNER_OPEN_ID ?? "";
  },
  get isProduction() {
    return process.env.NODE_ENV === "production";
  },
  get autoTradeWorkerEnabled() {
    return process.env.AUTO_TRADE_WORKER_ENABLED === "true";
  },
  get autoTradePollMs() {
    const value = Number(process.env.AUTO_TRADE_POLL_MS ?? 15e3);
    return Number.isFinite(value) && value >= 1e3 ? value : 15e3;
  },
  /** Base64-encoded 32-byte key used to seal exchange API keys at rest. */
  get exchangeEncryptionKey() {
    return process.env.EXCHANGE_ENCRYPTION_KEY ?? "";
  },
  /** Live (mainnet) direct orders stay disabled unless this is explicitly true. */
  get directLiveEnabled() {
    return process.env.DIRECT_LIVE_ENABLED === "true";
  },
  /** Hard ceiling for a single direct order, in USDT notional. */
  get directMaxNotionalUsdt() {
    const value = Number(process.env.DIRECT_MAX_NOTIONAL_USDT ?? 100);
    return Number.isFinite(value) && value > 0 ? value : 100;
  },
  /** Shared secret for the scheduler endpoint that ticks direct auto-trade. */
  get automationSecret() {
    return process.env.AUTOMATION_SECRET ?? "";
  }
};
function productionConfigIssues(env = process.env) {
  if (env.NODE_ENV !== "production") return [];
  const issues = [];
  if (!env.DATABASE_URL?.trim()) {
    issues.push("DATABASE_URL is required");
  } else {
    try {
      const url = new URL(env.DATABASE_URL);
      if (!(["mysql:", "mysql2:"].includes(url.protocol) && url.hostname))
        issues.push("DATABASE_URL must be a valid MySQL URL");
    } catch {
      issues.push("DATABASE_URL must be a valid MySQL URL");
    }
  }
  if (Buffer.byteLength(env.MANUS_JWT_SECRET ?? "") < 32) {
    issues.push("MANUS_JWT_SECRET must contain at least 32 bytes");
  }
  if (env.AUTO_TRADE_WORKER_ENABLED === "true" && env.AUTO_TRADE_PERSISTENT_RUNTIME !== "true") {
    issues.push(
      "AUTO_TRADE_WORKER_ENABLED requires AUTO_TRADE_PERSISTENT_RUNTIME=true"
    );
  }
  const liveEnabled = env.DIRECT_LIVE_ENABLED === "true";
  const automationSecret = env.AUTOMATION_SECRET ?? "";
  if ((automationSecret || liveEnabled) && Buffer.byteLength(automationSecret) < 32) {
    issues.push(
      liveEnabled ? "AUTOMATION_SECRET must contain at least 32 bytes when live trading is enabled" : "AUTOMATION_SECRET must contain at least 32 bytes when configured"
    );
  }
  const exchangeKey = env.EXCHANGE_ENCRYPTION_KEY ?? "";
  if ((liveEnabled || exchangeKey) && Buffer.from(exchangeKey, "base64").length !== 32) {
    issues.push(
      "EXCHANGE_ENCRYPTION_KEY must be a Base64-encoded 32-byte key"
    );
  }
  return issues;
}
function assertProductionConfig(env = process.env) {
  const issues = productionConfigIssues(env);
  if (issues.length > 0) {
    throw new Error(`Production configuration invalid: ${issues.join("; ")}`);
  }
}

// server/db.ts
var IDLE_TIMEOUT_MS = 24e4;
var AUTH_ATTEMPT_RETENTION_MS = 24 * 60 * 60 * 1e3;
var nextAuthAttemptCleanupAt = 0;
var CONNECTION_LOST_CODES = /* @__PURE__ */ new Set([
  "PROTOCOL_CONNECTION_LOST",
  "ECONNRESET",
  "EPIPE"
]);
function isConnectionLost(error) {
  const code = error?.code;
  return typeof code === "string" && CONNECTION_LOST_CODES.has(code);
}
function isReadStatement(query) {
  const sql3 = typeof query === "string" ? query : query?.sql;
  return typeof sql3 === "string" && /^\s*(select|show)\b/i.test(sql3);
}
function createDb(uri) {
  const pool = mysql.createPool({
    uri,
    connectionLimit: 10,
    // mysql2 closes idle connections only when maxIdle is below connectionLimit.
    maxIdle: 5,
    idleTimeout: IDLE_TIMEOUT_MS
  });
  for (const method of ["query", "execute"]) {
    const run = pool[method].bind(pool);
    const runWithRetry = async (...args) => {
      try {
        return await run(...args);
      } catch (error) {
        if (!isReadStatement(args[0]) || !isConnectionLost(error)) throw error;
        return run(...args);
      }
    };
    Object.assign(pool, { [method]: runWithRetry });
  }
  return drizzle(pool);
}
var _db = null;
async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = createDb(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}
async function checkDatabase() {
  const db = await getDb();
  if (!db) return false;
  await db.execute(sql`select 1`);
  await db.execute(sql`select sessionVersion from users limit 0`);
  await db.execute(sql`select username, passwordHash from users limit 0`);
  await db.execute(sql`select bucketKey from auth_login_attempts limit 0`);
  await db.execute(
    sql`select needsReconciliation from direct_auto_configs limit 0`
  );
  await db.execute(sql`select orderLinkId from direct_order_logs limit 0`);
  await db.execute(
    sql`select reconciliationOutcome from direct_order_logs limit 0`
  );
  const indexResult = await db.execute(sql`
    select
      count(*) as columnCount,
      sum(column_name = 'orderLinkId') as orderLinkColumnCount,
      max(non_unique) as nonUnique
    from information_schema.statistics
    where table_schema = database()
      and table_name = 'direct_order_logs'
      and index_name = 'direct_order_logs_order_link_idx'
  `);
  const orderLinkIndex = indexResult[0]?.[0];
  if (Number(orderLinkIndex?.columnCount ?? 0) !== 1 || Number(orderLinkIndex?.orderLinkColumnCount ?? 0) !== 1 || Number(orderLinkIndex?.nonUnique ?? 1) !== 0) {
    throw new Error("Required unique order-link index is missing.");
  }
  return true;
}
async function upsertUser(user) {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }
  const db = await getDb();
  if (!db) {
    throw new Error("Database is not available");
  }
  try {
    const values = {
      openId: user.openId
    };
    const updateSet = {};
    const textFields = ["name", "email", "loginMethod"];
    const assignNullable = (field) => {
      const value = user[field];
      if (value === void 0) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };
    textFields.forEach(assignNullable);
    if (user.lastSignedIn !== void 0) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== void 0) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = "admin";
      updateSet.role = "admin";
    }
    if (!values.lastSignedIn) {
      values.lastSignedIn = /* @__PURE__ */ new Date();
    }
    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = /* @__PURE__ */ new Date();
    }
    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}
async function getUserByOpenId(openId) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return void 0;
  }
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result.length > 0 ? result[0] : void 0;
}
async function getUserByUsername(username) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const result = await db.select().from(users).where(eq(users.username, username)).limit(1);
  return result[0];
}
async function createLocalUser(user) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.insert(users).values(user);
  return getUserByOpenId(user.openId);
}
async function consumeAuthAttempt(bucketKey, windowMs) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const now = Date.now();
  if (now >= nextAuthAttemptCleanupAt) {
    nextAuthAttemptCleanupAt = now + 6e4;
    try {
      await db.delete(authLoginAttempts).where(
        lt(
          authLoginAttempts.windowStartedAt,
          now - AUTH_ATTEMPT_RETENTION_MS
        )
      );
    } catch (error) {
      console.warn("[Auth] Failed to prune expired rate-limit buckets", {
        code: error?.code ?? "unknown"
      });
    }
  }
  const windowExpired = sql`${authLoginAttempts.windowStartedAt} <= ${now - windowMs}`;
  await db.insert(authLoginAttempts).values({
    bucketKey,
    attempts: 1,
    windowStartedAt: now
  }).onDuplicateKeyUpdate({
    set: {
      attempts: sql`IF(${windowExpired}, 1, ${authLoginAttempts.attempts} + 1)`,
      windowStartedAt: sql`IF(${windowExpired}, ${now}, ${authLoginAttempts.windowStartedAt})`
    }
  });
  const result = await db.select().from(authLoginAttempts).where(eq(authLoginAttempts.bucketKey, bucketKey)).limit(1);
  return result[0] ?? { attempts: 1, windowStartedAt: now };
}
async function clearAuthAttempt(bucketKey) {
  const db = await getDb();
  if (!db) return;
  await db.delete(authLoginAttempts).where(eq(authLoginAttempts.bucketKey, bucketKey));
}
async function revokeUserSessions(openId) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.update(users).set({ sessionVersion: sql`${users.sessionVersion} + 1` }).where(eq(users.openId, openId));
}
async function saveBacktestRun(run) {
  const db = await getDb();
  if (!db) return null;
  const result = await db.insert(backtestRuns).values(run);
  return Number(result[0]?.insertId ?? 0);
}
async function listBacktestRuns(clientId, limit = 12) {
  const db = await getDb();
  if (!db) return [];
  return db.select({
    id: backtestRuns.id,
    strategy: backtestRuns.strategy,
    strategyLabel: backtestRuns.strategyLabel,
    timeframe: backtestRuns.timeframe,
    bars: backtestRuns.bars,
    params: backtestRuns.params,
    metrics: backtestRuns.metrics,
    equity: backtestRuns.equity,
    netProfit: backtestRuns.netProfit,
    winRate: backtestRuns.winRate,
    createdAt: backtestRuns.createdAt
  }).from(backtestRuns).where(eq(backtestRuns.clientId, clientId)).orderBy(desc(backtestRuns.createdAt)).limit(limit);
}
async function deleteBacktestRun(clientId, id) {
  const db = await getDb();
  if (!db) return false;
  await db.delete(backtestRuns).where(and(eq(backtestRuns.clientId, clientId), eq(backtestRuns.id, id)));
  return true;
}

// server/_core/sdk.ts
var isNonEmptyString = (value) => typeof value === "string" && value.length > 0;
var EXCHANGE_TOKEN_PATH = `/webdev.v1.WebDevAuthPublicService/ExchangeToken`;
var GET_USER_INFO_PATH = `/webdev.v1.WebDevAuthPublicService/GetUserInfo`;
var GET_USER_INFO_WITH_JWT_PATH = `/webdev.v1.WebDevAuthPublicService/GetUserInfoWithJwt`;
var OAuthService = class {
  constructor(client) {
    this.client = client;
    if (!ENV.oAuthServerUrl) {
      console.error("[OAuth] Provider configuration is unavailable.");
    }
  }
  decodeState(state) {
    return decodeOAuthState(state).redirectUri;
  }
  async getTokenByCode(code, state) {
    const payload = {
      clientId: ENV.appId,
      grantType: "authorization_code",
      code,
      redirectUri: this.decodeState(state)
    };
    const { data } = await this.client.post(
      EXCHANGE_TOKEN_PATH,
      payload
    );
    return data;
  }
  async getUserInfoByToken(token) {
    const { data } = await this.client.post(
      GET_USER_INFO_PATH,
      {
        accessToken: token.accessToken
      }
    );
    return data;
  }
};
var createOAuthHttpClient = () => axios.create({
  baseURL: ENV.oAuthServerUrl,
  timeout: AXIOS_TIMEOUT_MS
});
var SDKServer = class {
  client;
  oauthService;
  constructor(client = createOAuthHttpClient()) {
    this.client = client;
    this.oauthService = new OAuthService(this.client);
  }
  deriveLoginMethod(platforms, fallback) {
    if (fallback && fallback.length > 0) return fallback;
    if (!Array.isArray(platforms) || platforms.length === 0) return null;
    const set = new Set(
      platforms.filter((p) => typeof p === "string")
    );
    if (set.has("REGISTERED_PLATFORM_EMAIL")) return "email";
    if (set.has("REGISTERED_PLATFORM_GOOGLE")) return "google";
    if (set.has("REGISTERED_PLATFORM_APPLE")) return "apple";
    if (set.has("REGISTERED_PLATFORM_MICROSOFT") || set.has("REGISTERED_PLATFORM_AZURE"))
      return "microsoft";
    if (set.has("REGISTERED_PLATFORM_GITHUB")) return "github";
    const first = Array.from(set)[0];
    return first ? first.toLowerCase() : null;
  }
  /**
   * Exchange OAuth authorization code for access token
   * @example
   * const tokenResponse = await sdk.exchangeCodeForToken(code, state);
   */
  async exchangeCodeForToken(code, state) {
    return this.oauthService.getTokenByCode(code, state);
  }
  /**
   * Get user information using access token
   * @example
   * const userInfo = await sdk.getUserInfo(tokenResponse.accessToken);
   */
  async getUserInfo(accessToken) {
    const data = await this.oauthService.getUserInfoByToken({
      accessToken
    });
    const loginMethod = this.deriveLoginMethod(
      data?.platforms,
      data?.platform ?? data.platform ?? null
    );
    return {
      ...data,
      platform: loginMethod,
      loginMethod
    };
  }
  parseCookies(cookieHeader) {
    if (!cookieHeader) {
      return /* @__PURE__ */ new Map();
    }
    const parsed = parseCookieHeader(cookieHeader);
    return new Map(Object.entries(parsed));
  }
  getSessionSecret() {
    const secret = sessionSigningSecret();
    if (!secret) throw new Error("Session signing is unavailable");
    return new TextEncoder().encode(secret);
  }
  /**
   * Create a session token for a Manus user openId
   * @example
   * const sessionToken = await sdk.createSessionToken(userInfo.openId);
   */
  async createSessionToken(openId, options = {}) {
    return this.signSession(
      {
        openId,
        appId: ENV.appId,
        name: options.name || "",
        sessionVersion: options.sessionVersion ?? 0
      },
      options
    );
  }
  async signSession(payload, options = {}) {
    const issuedAt = Date.now();
    const expiresInMs = options.expiresInMs ?? SESSION_TTL_MS;
    const expirationSeconds = Math.floor((issuedAt + expiresInMs) / 1e3);
    const secretKey = this.getSessionSecret();
    return new SignJWT({
      openId: payload.openId,
      appId: payload.appId,
      name: payload.name,
      sessionVersion: payload.sessionVersion ?? 0
    }).setProtectedHeader({ alg: "HS256", typ: "JWT" }).setIssuedAt(Math.floor(issuedAt / 1e3)).setExpirationTime(expirationSeconds).sign(secretKey);
  }
  async verifySession(cookieValue) {
    if (!cookieValue) {
      console.warn("[Auth] Missing session cookie");
      return null;
    }
    try {
      const secretKey = this.getSessionSecret();
      const { payload } = await jwtVerify(cookieValue, secretKey, {
        algorithms: ["HS256"]
      });
      const { openId, appId, name } = payload;
      const sessionVersion = Number(payload.sessionVersion ?? 0);
      if (!isNonEmptyString(openId) || // Local-first deployments may not configure MANUS_PROJECT_ID. In that
      // case the session carries an empty appId and must still verify.
      typeof appId !== "string" || appId !== ENV.appId || typeof name !== "string" || !Number.isSafeInteger(sessionVersion) || sessionVersion < 0) {
        console.warn("[Auth] Session payload missing required fields");
        return null;
      }
      return {
        openId,
        appId,
        name,
        sessionVersion
      };
    } catch (error) {
      console.warn("[Auth] Session verification failed", String(error));
      return null;
    }
  }
  async getUserInfoWithJwt(jwtToken) {
    const payload = {
      jwtToken,
      projectId: ENV.appId
    };
    const { data } = await this.client.post(
      GET_USER_INFO_WITH_JWT_PATH,
      payload
    );
    const loginMethod = this.deriveLoginMethod(
      data?.platforms,
      data?.platform ?? data.platform ?? null
    );
    return {
      ...data,
      platform: loginMethod,
      loginMethod
    };
  }
  async authenticateRequest(req) {
    const cookies = this.parseCookies(req.headers.cookie);
    let sessionToken = cookies.get(COOKIE_NAME);
    if (!sessionToken && req.path.startsWith("/api/scheduled/")) {
      const ticket = cookies.get("app_session_id");
      const identity = await this.verifySession(ticket);
      if (identity?.openId.startsWith(CRON_OPEN_ID_PREFIX))
        sessionToken = ticket;
    }
    if (!sessionToken) {
      const authHeader = req.headers.authorization;
      if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
        sessionToken = authHeader.slice(7);
      }
    }
    const session = await this.verifySession(sessionToken);
    if (!session) {
      throw ForbiddenError("Invalid session cookie");
    }
    if (session.openId.startsWith(CRON_OPEN_ID_PREFIX)) {
      const userInfo = await this.getUserInfoWithJwt(sessionToken ?? "");
      const taskUid = userInfo.taskUid ?? null;
      if (!taskUid) {
        throw ForbiddenError("Cron session missing task_uid");
      }
      return buildCronUser(userInfo);
    }
    const sessionUserId = session.openId;
    const signedInAt = /* @__PURE__ */ new Date();
    let user = await getUserByOpenId(sessionUserId);
    if (user && user.sessionVersion !== session.sessionVersion) {
      throw ForbiddenError("Session has been revoked");
    }
    if (!user) {
      try {
        const userInfo = await this.getUserInfoWithJwt(sessionToken ?? "");
        await upsertUser({
          openId: userInfo.openId,
          name: userInfo.name || null,
          email: userInfo.email ?? null,
          loginMethod: userInfo.loginMethod ?? userInfo.platform ?? null,
          lastSignedIn: signedInAt
        });
        user = await getUserByOpenId(userInfo.openId);
        if (user && user.sessionVersion !== session.sessionVersion) {
          throw ForbiddenError("Session has been revoked");
        }
      } catch (error) {
        console.error("[Auth] Failed to sync user from OAuth:", error);
        throw ForbiddenError("Failed to sync user info");
      }
    }
    if (!user) {
      throw ForbiddenError("User not found");
    }
    await upsertUser({
      openId: user.openId,
      lastSignedIn: signedInAt
    });
    return user;
  }
};
var CRON_OPEN_ID_PREFIX = "cron_";
function buildCronUser(userInfo) {
  const now = /* @__PURE__ */ new Date();
  return {
    id: -1,
    openId: userInfo.openId,
    name: userInfo.name || "Manus Scheduled Task",
    email: null,
    loginMethod: null,
    role: "user",
    createdAt: now,
    updatedAt: now,
    lastSignedIn: now,
    taskUid: userInfo.taskUid ?? void 0,
    isCron: true
  };
}
var sdk = new SDKServer();

// server/_core/localAuth.ts
import {
  createHmac,
  randomBytes as randomBytes2,
  randomUUID,
  scrypt as scryptCallback,
  timingSafeEqual
} from "node:crypto";
import { TRPCError } from "@trpc/server";
var SCRYPT_N = 1 << 15;
var SCRYPT_R = 8;
var SCRYPT_P = 1;
var KEY_LENGTH = 64;
var LOGIN_WINDOW_MS = 15 * 60 * 1e3;
var LOGIN_MAX_ATTEMPTS = 10;
var REGISTER_WINDOW_MS = 60 * 60 * 1e3;
var REGISTER_MAX_ATTEMPTS = 5;
var DUMMY_SALT = Buffer.from("xauterm-local-auth-dummy-salt", "utf8");
function deriveKey(password, salt) {
  return new Promise((resolve, reject) => {
    scryptCallback(
      password,
      salt,
      KEY_LENGTH,
      {
        N: SCRYPT_N,
        r: SCRYPT_R,
        p: SCRYPT_P,
        maxmem: 64 * 1024 * 1024
      },
      (error, key) => error ? reject(error) : resolve(key)
    );
  });
}
function normalizeUsername(value) {
  return value.trim().toLowerCase();
}
function validateUsername(value) {
  return /^[a-z0-9][a-z0-9._-]{2,31}$/.test(value);
}
async function hashPassword(password) {
  const salt = randomBytes2(16);
  const hash = await deriveKey(password, salt);
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString("hex")}$${hash.toString("hex")}`;
}
async function verifyPassword(password, encoded) {
  if (!encoded) {
    await deriveKey(password, DUMMY_SALT);
    return false;
  }
  const [scheme, n, r, p, saltHex, expectedHex] = encoded.split("$");
  if (scheme !== "scrypt" || n !== String(SCRYPT_N) || r !== String(SCRYPT_R) || p !== String(SCRYPT_P) || !saltHex || !expectedHex || !/^[a-f0-9]{32}$/.test(saltHex) || !/^[a-f0-9]{128}$/.test(expectedHex))
    return false;
  const expected = Buffer.from(expectedHex, "hex");
  const actual = await deriveKey(password, Buffer.from(saltHex, "hex"));
  return timingSafeEqual(actual, expected);
}
function getRateLimitKey(scope, ip) {
  const secret = sessionSigningSecret();
  if (!secret) throw new Error("Session signing is unavailable");
  return createHmac("sha256", secret).update(`${scope}:${ip}`).digest("hex");
}
function getClientIp(req) {
  const forwarded = process.env.VERCEL === "1" ? req.headers["x-vercel-forwarded-for"] : process.env.TRUST_PROXY === "true" ? req.headers["x-forwarded-for"] : void 0;
  const candidate = typeof forwarded === "string" ? forwarded.split(",")[0] : Array.isArray(forwarded) ? forwarded[0] : req.socket?.remoteAddress;
  return (candidate ?? req.socket?.remoteAddress ?? "unknown").trim().slice(0, 128) || "unknown";
}
async function enforceRateLimit(scope, ip) {
  const windowMs = scope === "login" ? LOGIN_WINDOW_MS : REGISTER_WINDOW_MS;
  const maxAttempts = scope === "login" ? LOGIN_MAX_ATTEMPTS : REGISTER_MAX_ATTEMPTS;
  const result = await consumeAuthAttempt(
    getRateLimitKey(scope, ip),
    windowMs
  );
  if (result.attempts > maxAttempts) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((result.windowStartedAt + windowMs - Date.now()) / 1e3)
    );
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: `Terlalu banyak percobaan. Coba lagi dalam ${retryAfterSeconds} detik.`
    });
  }
}
async function clearLoginRateLimit(ip) {
  await clearAuthAttempt(getRateLimitKey("login", ip));
}
async function createLocalAccount(username, password) {
  const normalized = normalizeUsername(username);
  if (!validateUsername(normalized)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Username harus 3\u201332 karakter: huruf, angka, titik, garis bawah, atau tanda hubung."
    });
  }
  if (password.length < 10 || password.length > 128) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Password harus terdiri dari 10\u2013128 karakter."
    });
  }
  const passwordHash = await hashPassword(password);
  try {
    const user = await createLocalUser({
      openId: `local_${randomUUID().replaceAll("-", "")}`,
      username: normalized,
      name: normalized,
      passwordHash,
      loginMethod: "local-password",
      lastSignedIn: /* @__PURE__ */ new Date(),
      role: "user"
    });
    if (!user)
      throw new Error("Account record could not be read after creation");
    return user;
  } catch (error) {
    let cause = error;
    let duplicate = false;
    let databaseCode;
    const visited = /* @__PURE__ */ new Set();
    while (cause && typeof cause === "object" && !visited.has(cause)) {
      visited.add(cause);
      const record = cause;
      if (typeof record.code === "string") databaseCode ??= record.code;
      if (record.code === "ER_DUP_ENTRY" || Number(record.errno) === 1062) {
        duplicate = true;
        break;
      }
      cause = record.cause;
    }
    if (duplicate) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "Username sudah terdaftar. Pilih Masuk untuk memakai akun ini."
      });
    }
    console.error("[Auth] Local account registration failed", {
      code: databaseCode ?? "unknown"
    });
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Pendaftaran belum berhasil karena gangguan penyimpanan. Coba lagi nanti atau pilih Masuk jika akun sudah pernah dibuat."
    });
  }
}

// server/_core/trpc.ts
import { initTRPC, TRPCError as TRPCError2 } from "@trpc/server";
import superjson from "superjson";
var t = initTRPC.context().create({
  transformer: superjson
});
var router = t.router;
var publicProcedure = t.procedure;
var requireUser = t.middleware(async (opts) => {
  const { ctx, next } = opts;
  if (!ctx.user) {
    throw new TRPCError2({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }
  return next({
    ctx: {
      ...ctx,
      user: ctx.user
    }
  });
});
var protectedProcedure = t.procedure.use(requireUser);
var adminProcedure = t.procedure.use(
  t.middleware(async (opts) => {
    const { ctx, next } = opts;
    if (!ctx.user || ctx.user.role !== "admin") {
      throw new TRPCError2({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }
    return next({
      ctx: {
        ...ctx,
        user: ctx.user
      }
    });
  })
);

// server/market.ts
var BINANCE_HOSTS = [
  "https://data-api.binance.vision",
  "https://api.binance.com"
];
var PAXG = "PAXGUSDT";
var UA = "Mozilla/5.0 (compatible; XAUTerminal/1.0)";
var SPOT_TTL = 2e4;
var TICK_TTL = 800;
var CANDLE_TTL = 15e3;
var MAX_SPOT_AGE = 12e4;
var BROKER_SPREAD = 0.2;
async function fetchJson(url, timeout = 7e3) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": UA, Accept: "application/json" }
    });
    if (!res.ok) throw new Error("Market provider unavailable");
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}
function cached(ttl, loader) {
  let value = null;
  let fetchedAt = 0;
  let inflight = null;
  return async () => {
    const now = Date.now();
    if (value !== null && now - fetchedAt < ttl)
      return { value, fetchedAt, stale: false };
    if (!inflight) {
      const request = loader().then((v) => {
        value = v;
        fetchedAt = Date.now();
        return v;
      }).finally(() => {
        inflight = null;
      });
      inflight = request;
    }
    try {
      const fresh = await inflight;
      return { value: fresh, fetchedAt, stale: false };
    } catch (error) {
      if (value !== null) return { value, fetchedAt, stale: true };
      throw error;
    }
  };
}
var loadSpot = cached(SPOT_TTL, async () => {
  const data = await fetchJson("https://api.gold-api.com/price/XAU");
  if (!data?.price || !Number.isFinite(data.price))
    throw new Error("Market payload invalid");
  return {
    price: data.price,
    updatedAt: new Date(data.updatedAt).getTime() || Date.now()
  };
});
var loadTicker = cached(TICK_TTL, async () => {
  let lastError = null;
  for (const host of BINANCE_HOSTS) {
    try {
      const data = await fetchJson(
        `${host}/api/v3/ticker/24hr?symbol=${PAXG}`,
        5e3
      );
      const last = Number(data.lastPrice);
      if (!Number.isFinite(last) || last <= 0)
        throw new Error("ticker: bad price");
      return {
        last,
        bid: Number(data.bidPrice) || last,
        ask: Number(data.askPrice) || last,
        open: Number(data.openPrice) || last,
        high: Number(data.highPrice) || last,
        low: Number(data.lowPrice) || last,
        volume: Number(data.volume) || 0,
        at: data.closeTime || Date.now(),
        host
      };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError ?? new Error("ticker unavailable");
});
async function getQuote() {
  const [spotResult, tickerResult] = await Promise.allSettled([
    loadSpot(),
    loadTicker()
  ]);
  const tickerEntry = tickerResult.status === "fulfilled" ? tickerResult.value : null;
  const spotEntry = spotResult.status === "fulfilled" ? spotResult.value : null;
  const ticker = tickerEntry?.value ?? null;
  const spot = spotEntry?.value ?? null;
  if (!tickerEntry || !ticker) {
    if (!spotEntry || !spot) throw new Error("Market data unavailable");
    const price2 = round2(spot.price);
    return {
      symbol: "XAU/USD",
      price: price2,
      bid: round2(price2 - BROKER_SPREAD / 2),
      ask: round2(price2 + BROKER_SPREAD / 2),
      spread: BROKER_SPREAD,
      feedSpread: BROKER_SPREAD,
      change: 0,
      changePct: 0,
      open: price2,
      high: price2,
      low: price2,
      volume: 0,
      spot: price2,
      ratio: 1,
      updatedAt: Math.min(spotEntry.fetchedAt, spot.updatedAt),
      source: "degraded"
    };
  }
  const now = Date.now();
  const spotCurrent = !!spot && !!spotEntry && !spotEntry.stale && spot.updatedAt <= now + 1e4 && now - spot.updatedAt <= MAX_SPOT_AGE;
  const tickerCurrent = !tickerEntry.stale && ticker.at <= now + 1e4 && now - ticker.at <= MAX_SPOT_AGE;
  const ratio = spotCurrent && spot ? spot.price / ticker.last : 1;
  const scale = (n) => round2(n * ratio);
  const price = scale(ticker.last);
  const feedSpread = Math.max(0.01, scale(ticker.ask) - scale(ticker.bid));
  const bid = round2(price - BROKER_SPREAD / 2);
  const ask = round2(price + BROKER_SPREAD / 2);
  const open = scale(ticker.open);
  return {
    symbol: "XAU/USD",
    price,
    bid,
    ask,
    spread: BROKER_SPREAD,
    feedSpread: round2(feedSpread),
    change: round2(price - open),
    changePct: open > 0 ? round2((price - open) / open * 100) : 0,
    open,
    high: scale(ticker.high),
    low: scale(ticker.low),
    volume: Math.round(ticker.volume),
    spot: spotCurrent && spot ? round2(spot.price) : price,
    ratio: round6(ratio),
    updatedAt: Math.min(
      tickerEntry.fetchedAt,
      ticker.at,
      spotCurrent && spotEntry && spot ? spotEntry.fetchedAt : now,
      spotCurrent && spot ? spot.updatedAt : now
    ),
    source: spotCurrent && tickerCurrent && !tickerEntry.stale ? "live" : "degraded"
  };
}
async function binanceKlines(interval, limit, endTime) {
  let lastError = null;
  for (const host of BINANCE_HOSTS) {
    try {
      const url = `${host}/api/v3/klines?symbol=${PAXG}&interval=${interval}&limit=${limit}` + (endTime ? `&endTime=${endTime}` : "");
      const rows = await fetchJson(url);
      return rows.map((r) => ({
        t: Number(r[0]),
        o: Number(r[1]),
        h: Number(r[2]),
        l: Number(r[3]),
        c: Number(r[4]),
        v: Number(r[5])
      })).filter((c) => Number.isFinite(c.t) && Number.isFinite(c.c));
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError ?? new Error("klines unavailable");
}
async function loadRawCandles(interval, limit) {
  const wanted = Math.min(Math.max(limit, 60), 3e3);
  const out = [];
  let endTime;
  while (out.length < wanted) {
    const batch = Math.min(1e3, wanted - out.length);
    const rows = await binanceKlines(interval, batch, endTime);
    if (rows.length === 0) break;
    out.unshift(...rows);
    endTime = rows[0].t - 1;
    if (rows.length < batch) break;
  }
  const seen = /* @__PURE__ */ new Set();
  return out.filter((c) => seen.has(c.t) ? false : (seen.add(c.t), true)).sort((a, b) => a.t - b.t).slice(-wanted);
}
var candleCache = /* @__PURE__ */ new Map();
var candleInflight = /* @__PURE__ */ new Map();
var MAX_CANDLE_CACHE_ENTRIES = 24;
function normalizedCandleLimit(limit) {
  return Math.min(3e3, Math.max(60, Math.ceil(limit / 100) * 100));
}
function isCandleClosed(candle, interval, now = Date.now()) {
  return Number.isFinite(candle.t) && candle.t + timeframeMs[interval] <= now;
}
async function getCandles(interval, limit, closedOnly = false) {
  const requested = Math.min(Math.max(Math.round(limit), 60), 3e3);
  const cacheLimit = normalizedCandleLimit(requested);
  const key = `${interval}:${cacheLimit}`;
  const take = (series) => {
    const candles = closedOnly ? series.candles.filter((candle) => isCandleClosed(candle, interval)) : series.candles;
    return { ...series, candles: candles.slice(-requested) };
  };
  const hit = candleCache.get(key);
  if (hit && Date.now() - hit.at < CANDLE_TTL) {
    return take(hit.series);
  }
  const existing = candleInflight.get(key);
  if (existing) {
    const series = await existing;
    return take(series);
  }
  const load = (async () => {
    const [raw, quote] = await Promise.all([
      loadRawCandles(interval, cacheLimit),
      getQuote().catch(() => null)
    ]);
    const ratio = quote ? quote.ratio : 1;
    const scale = (n) => round2(n * ratio);
    const candles = raw.map((c) => ({
      t: c.t,
      o: scale(c.o),
      h: scale(c.h),
      l: scale(c.l),
      c: scale(c.c),
      v: Math.round(c.v * 100) / 100
    }));
    const series = {
      interval,
      candles,
      ratio: round6(ratio),
      source: "Binance PAXG/USDT \u2192 XAU/USD",
      fetchedAt: Date.now()
    };
    candleCache.set(key, { at: Date.now(), series });
    while (candleCache.size > MAX_CANDLE_CACHE_ENTRIES) {
      const oldest = [...candleCache.entries()].sort(
        (a, b) => a[1].at - b[1].at
      )[0]?.[0];
      if (!oldest) break;
      candleCache.delete(oldest);
    }
    return series;
  })();
  candleInflight.set(key, load);
  try {
    const series = await load;
    return take(series);
  } finally {
    candleInflight.delete(key);
  }
}
function round2(n) {
  return Math.round(n * 100) / 100;
}
function round6(n) {
  return Math.round(n * 1e6) / 1e6;
}
var timeframeMs = {
  "1m": 6e4,
  "5m": 3e5,
  "15m": 9e5,
  "1h": 36e5
};
function isTimeframe(value) {
  return typeof value === "string" && value in timeframeMs;
}

// server/direct/mexc.ts
import { createHmac as createHmac2 } from "node:crypto";
import { z } from "zod";
var BASE_URL = "https://api.mexc.com";
var RECV_WINDOW = "10000";
var MEXCError = class extends Error {
  constructor(message, code, mexcCode) {
    super(message);
    this.code = code;
    this.mexcCode = mexcCode;
    this.name = "MEXCError";
  }
};
function mexcSignature(secret, timestamp2, accessKey, parameterString) {
  return createHmac2("sha256", secret).update(`${accessKey}${timestamp2}${parameterString}`).digest("hex");
}
function toNumber(value) {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : NaN;
}
function roundToStep(value, step) {
  if (!Number.isFinite(value) || !Number.isFinite(step) || step <= 0)
    return NaN;
  const decimals = decimalsForStep(step);
  return Number((Math.floor(value / step + 1e-9) * step).toFixed(decimals));
}
function decimalsForStep(step) {
  const text2 = String(step);
  if (!Number.isFinite(step) || step <= 0) return 0;
  if (text2.includes("e-")) return Number(text2.split("e-")[1]);
  return Math.max(0, (text2.split(".")[1] ?? "").length);
}
var envelope = z.object({
  success: z.boolean(),
  code: z.number().int(),
  data: z.unknown().nullable().optional(),
  message: z.string().optional()
});
function sortedQuery(query) {
  return Object.entries(query).filter(([, value]) => value !== null && value !== void 0).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${key}=${value}`).join("&");
}
async function send(method, path, query = {}, body, credentials) {
  const queryString = sortedQuery(query);
  const bodyString = body ? JSON.stringify(body) : "";
  const parameterString = body ? bodyString : queryString;
  const url = `${BASE_URL}${path}${queryString ? `?${queryString}` : ""}`;
  const headers = {
    Accept: "application/json",
    Language: "English"
  };
  if (body) {
    headers["Content-Type"] = "application/json";
  }
  if (credentials) {
    const timestamp2 = Date.now().toString();
    headers.ApiKey = credentials.apiKey;
    headers["Request-Time"] = timestamp2;
    headers["Recv-Window"] = RECV_WINDOW;
    headers.Signature = mexcSignature(
      credentials.apiSecret,
      timestamp2,
      credentials.apiKey,
      parameterString
    );
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12e3);
  try {
    const response = await fetch(url, {
      method,
      headers,
      body: body ? bodyString : void 0,
      signal: controller.signal
    });
    if (!response.ok) {
      let detail = "";
      try {
        const parsedError = envelope.safeParse(await response.json());
        if (parsedError.success) {
          detail = ` kode=${parsedError.data.code} (${parsedError.data.message ?? "unknown"})`;
        }
      } catch {
        detail = await response.text().catch(() => "");
      }
      throw new MEXCError(
        `MEXC menolak request (HTTP ${response.status}).${detail}`,
        `MEXC_HTTP_${response.status}`
      );
    }
    const parsed = envelope.safeParse(await response.json());
    if (!parsed.success)
      throw new MEXCError("Respons MEXC tidak valid.", "MEXC_INVALID_RESPONSE");
    if (!parsed.data.success || parsed.data.code !== 0) {
      throw new MEXCError(
        `MEXC: ${parsed.data.message ?? "request ditolak"}`,
        "MEXC_REJECTED",
        parsed.data.code
      );
    }
    return parsed.data.data;
  } catch (error) {
    if (error instanceof MEXCError) throw error;
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new MEXCError(
        "MEXC timeout; status order tidak dapat dipastikan.",
        "MEXC_TIMEOUT"
      );
    }
    throw new MEXCError(
      "MEXC tidak dapat dihubungi; status request tidak dapat dipastikan.",
      "MEXC_UNAVAILABLE"
    );
  } finally {
    clearTimeout(timer);
  }
}
var SYMBOLS = {
  XAUT_USDT: "xau",
  PAXG_USDT: "xau",
  BTC_USDT: "btc"
};
var SYMBOL_ALIASES = {
  XAUTUSDT: "XAUT_USDT",
  PAXGUSDT: "PAXG_USDT",
  BTCUSDT: "BTC_USDT"
};
var SUPPORTED_DIRECT_SYMBOLS = Object.keys(SYMBOLS);
function normalizeMexcSymbol(symbol) {
  return SYMBOL_ALIASES[symbol] ?? symbol;
}
var detailSchema = z.object({
  symbol: z.string(),
  state: z.union([z.string(), z.number()]),
  contractSize: z.union([z.string(), z.number()]),
  priceUnit: z.union([z.string(), z.number()]),
  volUnit: z.union([z.string(), z.number()]),
  takerFeeRate: z.union([z.string(), z.number()]),
  apiAllowed: z.boolean(),
  minVol: z.union([z.string(), z.number()]),
  maxVol: z.union([z.string(), z.number()])
});
var tickerSchema = z.object({
  bid1: z.union([z.string(), z.number()]).optional(),
  ask1: z.union([z.string(), z.number()]).optional(),
  lastPrice: z.union([z.string(), z.number()]).optional(),
  fairPrice: z.union([z.string(), z.number()]).optional()
});
var INSTRUMENT_CACHE_MS = 6e3;
var INSTRUMENT_STALE_MS = 6e4;
var instrumentCache = null;
var instrumentInflight = null;
async function loadDirectInstruments() {
  const details = await send("GET", "/api/v1/contract/detail");
  const list = z.array(z.unknown()).safeParse(details);
  if (!list.success)
    throw new MEXCError(
      "Data contract MEXC tidak valid.",
      "MEXC_INVALID_INSTRUMENTS"
    );
  const supported = list.data.filter((item) => {
    const parsed = detailSchema.safeParse(item);
    return parsed.success && parsed.data.symbol in SYMBOLS;
  });
  return Promise.all(
    supported.map(async (raw) => {
      const item = detailSchema.parse(raw);
      let ticker;
      try {
        ticker = await send("GET", "/api/v1/contract/ticker", {
          symbol: item.symbol
        });
      } catch {
        ticker = null;
      }
      const price = tickerSchema.safeParse(ticker);
      return {
        symbol: item.symbol,
        assetClass: SYMBOLS[item.symbol],
        status: !item.apiAllowed ? "API_DISABLED" : String(item.state).toLowerCase() === "0" || String(item.state).toLowerCase() === "enabled" ? "Trading" : String(item.state),
        tickSize: toNumber(item.priceUnit),
        contractSize: toNumber(item.contractSize),
        takerFeeRate: toNumber(item.takerFeeRate),
        qtyStep: toNumber(item.volUnit),
        minQty: toNumber(item.minVol),
        maxQty: toNumber(item.maxVol),
        bid: price.success ? toNumber(price.data.bid1) : null,
        ask: price.success ? toNumber(price.data.ask1) : null,
        last: price.success ? toNumber(price.data.lastPrice) : null,
        mark: price.success ? toNumber(price.data.fairPrice) : null
      };
    })
  );
}
async function getDirectInstruments() {
  const now = Date.now();
  if (instrumentCache && now - instrumentCache.at < INSTRUMENT_CACHE_MS) {
    return instrumentCache.value;
  }
  if (instrumentInflight) return instrumentInflight;
  const load = loadDirectInstruments();
  instrumentInflight = load;
  try {
    const value = await load;
    instrumentCache = { at: Date.now(), value };
    return value;
  } catch (error) {
    if (instrumentCache && Date.now() - instrumentCache.at < INSTRUMENT_STALE_MS) {
      return instrumentCache.value;
    }
    throw error;
  } finally {
    instrumentInflight = null;
  }
}
var INTERVAL = {
  "1m": "Min1",
  "5m": "Min5",
  "15m": "Min15",
  "1h": "Min60"
};
async function getDirectCandles(symbol, timeframe, limit = 240) {
  const result = await send(
    "GET",
    `/api/v1/contract/kline/${normalizeMexcSymbol(symbol)}`,
    {
      interval: INTERVAL[timeframe] ?? "Min5",
      // Anchor the window explicitly: without start/end MEXC returns the 2000
      // bars closest to now, but pinning `end` keeps that guarantee obvious
      // and stable if the default window ever changes.
      end: String(Math.floor(Date.now() / 1e3))
    }
  );
  const object = z.object({
    time: z.array(z.number()),
    open: z.array(z.union([z.string(), z.number()])),
    high: z.array(z.union([z.string(), z.number()])),
    low: z.array(z.union([z.string(), z.number()])),
    close: z.array(z.union([z.string(), z.number()])),
    vol: z.array(z.union([z.string(), z.number()]))
  }).safeParse(result);
  if (!object.success)
    throw new MEXCError(
      "Data candle MEXC tidak valid.",
      "MEXC_INVALID_CANDLES"
    );
  return object.data.time.map((time, i) => ({
    t: time * (time < 1e10 ? 1e3 : 1),
    o: toNumber(object.data.open[i]),
    h: toNumber(object.data.high[i]),
    l: toNumber(object.data.low[i]),
    c: toNumber(object.data.close[i]),
    v: toNumber(object.data.vol[i])
  })).filter((row) => [row.t, row.o, row.h, row.l, row.c].every(Number.isFinite)).slice(-Math.min(1e3, Math.max(3, limit))).sort((a, b) => a.t - b.t);
}
async function getDirectAccount(credentials) {
  const result = await send(
    "GET",
    "/api/v1/private/account/assets",
    { currency: "USDT" },
    void 0,
    credentials
  );
  const parsed = z.array(z.record(z.string(), z.unknown())).safeParse(result);
  if (!parsed.success || !parsed.data[0])
    throw new MEXCError("Data akun MEXC tidak valid.", "MEXC_INVALID_ACCOUNT");
  const row = parsed.data[0];
  const equity = toNumber(row.equity ?? row.cashBalance ?? row.walletBalance);
  const wallet = toNumber(row.cashBalance ?? row.walletBalance ?? row.equity);
  const available = toNumber(row.availableBalance ?? row.availableCash);
  return {
    environment: credentials.environment,
    equity,
    walletBalance: wallet,
    availableBalance: available,
    usdt: wallet
  };
}
function parseDirectPositions(result) {
  const parsed = z.array(z.record(z.string(), z.unknown())).safeParse(result);
  if (!parsed.success)
    throw new MEXCError(
      "Data posisi MEXC tidak valid.",
      "MEXC_INVALID_POSITIONS"
    );
  return parsed.data.map((row) => {
    const positionType = Number(row.positionType);
    const pnl = row.unRealizedPnl ?? row.unrealizedPnl ?? row.unrealisedPnl ?? row.unrealisedProfit;
    return {
      symbol: String(row.symbol),
      side: positionType === 2 ? "sell" : "buy",
      size: toNumber(row.holdVol),
      entryPrice: toNumber(row.openAvgPrice),
      markPrice: toNumber(row.fairPrice ?? row.markPrice),
      unrealisedPnl: toNumber(pnl),
      stopLoss: toNumber(row.stopLossPrice) || null,
      takeProfit: toNumber(row.takeProfitPrice) || null
    };
  }).filter((row) => row.size > 0);
}
async function getDirectPositions(credentials, symbol) {
  const result = await send(
    "GET",
    "/api/v1/private/position/open_positions",
    symbol ? { symbol: normalizeMexcSymbol(symbol) } : {},
    void 0,
    credentials
  );
  return parseDirectPositions(result);
}
function mexcOrderSide(side, reduceOnly = false) {
  if (reduceOnly) return side === "buy" ? 2 : 4;
  return side === "buy" ? 1 : 3;
}
async function placeDirectOrder(credentials, order) {
  const mexcSymbol = normalizeMexcSymbol(order.symbol);
  const body = {
    symbol: mexcSymbol,
    price: 0,
    vol: String(order.qty),
    side: mexcOrderSide(order.side, order.reduceOnly),
    type: 5,
    openType: 2,
    externalOid: order.orderLinkId,
    positionMode: 2
  };
  if (order.reduceOnly) body.reduceOnly = true;
  if (!order.reduceOnly && order.stopLoss)
    body.stopLossPrice = String(order.stopLoss);
  if (!order.reduceOnly && order.takeProfit)
    body.takeProfitPrice = String(order.takeProfit);
  const result = await send(
    "POST",
    "/api/v1/private/order/create",
    {},
    body,
    credentials
  );
  const parsed = z.object({ orderId: z.union([z.string(), z.number()]) }).safeParse(result);
  if (!parsed.success)
    throw new MEXCError(
      "Respons order MEXC tidak valid.",
      "MEXC_INVALID_ORDER"
    );
  return {
    orderId: String(parsed.data.orderId),
    orderLinkId: order.orderLinkId,
    symbol: order.symbol,
    side: order.side,
    qty: order.qty
  };
}

// server/direct/service.ts
import { createHash as createHash2, randomUUID as randomUUID2 } from "node:crypto";

// server/direct/store.ts
import { and as and2, desc as desc2, eq as eq2, inArray, isNull, lt as lt2, or, sql as sql2 } from "drizzle-orm";

// server/direct/crypto.ts
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes as randomBytes3
} from "node:crypto";
var VERSION = "v1";
var SecretBoxError = class extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
    this.name = "SecretBoxError";
  }
};
function encryptionKey() {
  const raw = ENV.exchangeEncryptionKey;
  if (!raw) {
    throw new SecretBoxError(
      "Penyimpanan aman belum siap dikonfigurasi.",
      "KEY_NOT_CONFIGURED"
    );
  }
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new SecretBoxError(
      "Konfigurasi penyimpanan aman tidak valid.",
      "KEY_INVALID"
    );
  }
  return key;
}
function sealSecret(plain, associatedData) {
  const iv = randomBytes3(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from(associatedData, "utf8"));
  const encrypted = Buffer.concat([
    cipher.update(plain, "utf8"),
    cipher.final()
  ]);
  const tag = cipher.getAuthTag();
  return [
    VERSION,
    iv.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url")
  ].join(".");
}
function openSecret(sealed, associatedData) {
  const parts = sealed.split(".");
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new SecretBoxError(
      "Format secret tersimpan tidak valid.",
      "SECRET_INVALID"
    );
  }
  const [, ivPart, tagPart, dataPart] = parts;
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      encryptionKey(),
      Buffer.from(ivPart, "base64url")
    );
    decipher.setAAD(Buffer.from(associatedData, "utf8"));
    decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(dataPart, "base64url")),
      decipher.final()
    ]);
    return plain.toString("utf8");
  } catch {
    throw new SecretBoxError(
      "Secret exchange tidak dapat dibuka (key salah atau data berubah).",
      "SECRET_UNREADABLE"
    );
  }
}
function keyFingerprint(apiKey) {
  return createHash("sha256").update(apiKey).digest("hex").slice(0, 12);
}

// server/direct/store.ts
var DirectStoreError = class extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
    this.name = "DirectStoreError";
  }
};
function hasBlockingAutoConfig(configs, currentId) {
  return configs.some(
    (config) => config.id !== currentId && (config.state === "running" || config.needsReconciliation)
  );
}
function ownsAutoConfigLease(config, token) {
  return config?.leaseToken === token;
}
function validateReconciliationEvidence(input) {
  if (input.outcome === "matched" && !input.exchangeOrderId?.trim()) {
    throw new DirectStoreError(
      "ID order MEXC wajib dicatat jika order ditemukan.",
      "RECONCILIATION_EVIDENCE_REQUIRED"
    );
  }
  if (input.outcome !== "matched" && input.exchangeOrderId) {
    throw new DirectStoreError(
      "ID order MEXC hanya boleh dicatat untuk hasil order ditemukan.",
      "INVALID_RECONCILIATION_EVIDENCE"
    );
  }
}
async function requireDb() {
  const db = await getDb();
  if (!db) {
    throw new DirectStoreError(
      "Penyimpanan akun belum tersedia; direct trading tidak dapat dijalankan.",
      "DATABASE_REQUIRED"
    );
  }
  return db;
}
function aad(userId, exchange, environment) {
  return `${userId}:${exchange}:${environment}`;
}
async function saveExchangeAccount(input) {
  const db = await requireDb();
  const bound = aad(input.userId, input.exchange, input.environment);
  const apiKeySealed = sealSecret(input.apiKey, bound);
  const apiSecretSealed = sealSecret(input.apiSecret, bound);
  const fingerprint = keyFingerprint(input.apiKey);
  await db.insert(exchangeAccounts).values({
    userId: input.userId,
    exchange: input.exchange,
    environment: input.environment,
    label: input.label,
    apiKeySealed,
    apiSecretSealed,
    keyFingerprint: fingerprint
  }).onDuplicateKeyUpdate({
    set: {
      label: input.label,
      apiKeySealed,
      apiSecretSealed,
      keyFingerprint: fingerprint
    }
  });
  return {
    label: input.label,
    keyFingerprint: fingerprint,
    environment: input.environment
  };
}
async function getExchangeAccount(userId, environment) {
  const db = await requireDb();
  const rows = await db.select().from(exchangeAccounts).where(
    and2(
      eq2(exchangeAccounts.userId, userId),
      eq2(exchangeAccounts.exchange, "mexc"),
      eq2(exchangeAccounts.environment, environment)
    )
  ).limit(1);
  const row = rows[0];
  if (!row) return null;
  const bound = aad(
    row.userId,
    row.exchange,
    row.environment
  );
  return {
    id: row.id,
    userId: row.userId,
    exchange: row.exchange,
    environment: row.environment,
    label: row.label,
    keyFingerprint: row.keyFingerprint,
    apiKey: openSecret(row.apiKeySealed, bound),
    apiSecret: openSecret(row.apiSecretSealed, bound)
  };
}
async function listExchangeAccounts(userId) {
  const db = await requireDb();
  return db.select({
    environment: exchangeAccounts.environment,
    label: exchangeAccounts.label,
    keyFingerprint: exchangeAccounts.keyFingerprint,
    updatedAt: exchangeAccounts.updatedAt
  }).from(exchangeAccounts).where(eq2(exchangeAccounts.userId, userId));
}
async function deleteExchangeAccount(userId, environment) {
  const db = await requireDb();
  await db.delete(exchangeAccounts).where(
    and2(
      eq2(exchangeAccounts.userId, userId),
      eq2(exchangeAccounts.exchange, "mexc"),
      eq2(exchangeAccounts.environment, environment)
    )
  );
}
async function upsertAutoConfig(values) {
  const db = await requireDb();
  await db.transaction(async (tx) => {
    const accountRows = await tx.select({ id: exchangeAccounts.id }).from(exchangeAccounts).where(
      and2(
        eq2(exchangeAccounts.userId, values.userId),
        eq2(exchangeAccounts.exchange, values.exchange ?? "mexc"),
        eq2(exchangeAccounts.environment, values.environment)
      )
    ).limit(1).for("update");
    if (!accountRows.length) {
      throw new DirectStoreError(
        "Akun exchange tidak lagi terhubung.",
        "ACCOUNT_NOT_CONNECTED"
      );
    }
    const existingConfigs = await tx.select({
      id: directAutoConfigs.id,
      state: directAutoConfigs.state,
      needsReconciliation: directAutoConfigs.needsReconciliation
    }).from(directAutoConfigs).where(
      and2(
        eq2(directAutoConfigs.userId, values.userId),
        eq2(directAutoConfigs.exchange, values.exchange ?? "mexc"),
        eq2(directAutoConfigs.environment, values.environment)
      )
    ).for("update");
    if (hasBlockingAutoConfig(existingConfigs, values.id)) {
      throw new DirectStoreError(
        "Hanya satu konfigurasi auto-trade boleh aktif per akun exchange. Hentikan dan rekonsiliasi konfigurasi lain terlebih dahulu.",
        "OVERLAPPING_AUTOTRADE"
      );
    }
    const rows = await tx.select().from(directAutoConfigs).where(eq2(directAutoConfigs.id, values.id)).limit(1).for("update");
    const current = rows[0];
    if (!current) {
      await tx.insert(directAutoConfigs).values(values);
      return;
    }
    if (current.leaseUntil !== null && current.leaseUntil > Date.now()) {
      throw new DirectStoreError(
        "Auto-trade sedang diproses; tunggu lease habis sebelum mengubah konfigurasi.",
        "AUTO_CONFIG_BUSY"
      );
    }
    if (current.needsReconciliation) {
      throw new DirectStoreError(
        "Order sebelumnya belum direkonsiliasi; selesaikan rekonsiliasi sebelum START.",
        "RECONCILIATION_REQUIRED"
      );
    }
    const unresolved = await tx.select({ id: directOrderLogs.id }).from(directOrderLogs).where(
      and2(
        eq2(directOrderLogs.configId, values.id),
        inArray(directOrderLogs.status, ["pending", "unknown"])
      )
    ).limit(1);
    if (unresolved.length) {
      throw new DirectStoreError(
        "Ada order yang belum dipastikan; selesaikan rekonsiliasi sebelum START.",
        "RECONCILIATION_REQUIRED"
      );
    }
    await tx.update(directAutoConfigs).set({
      ...values,
      lastProcessedBar: current.lastProcessedBar,
      dayKey: current.dayKey,
      dayStartEquity: current.dayStartEquity,
      orderCount: current.orderCount,
      lastOrderAt: current.lastOrderAt,
      lastTickAt: current.lastTickAt,
      needsReconciliation: false,
      leaseToken: null,
      leaseUntil: null,
      lastError: null
    }).where(eq2(directAutoConfigs.id, values.id));
  });
}
async function stopAutoConfig(id, userId) {
  const db = await requireDb();
  return db.transaction(async (tx) => {
    const rows = await tx.select().from(directAutoConfigs).where(eq2(directAutoConfigs.id, id)).limit(1).for("update");
    const config = rows[0];
    if (!config || config.userId !== userId) {
      throw new DirectStoreError("Konfigurasi tidak ditemukan.", "NOT_FOUND");
    }
    const attempts = await tx.select({ id: directOrderLogs.id }).from(directOrderLogs).where(
      and2(
        eq2(directOrderLogs.configId, id),
        inArray(directOrderLogs.status, ["pending", "unknown"])
      )
    ).limit(1);
    const pendingSubmission = attempts.length > 0;
    const unresolved = pendingSubmission || config.needsReconciliation;
    await tx.update(directAutoConfigs).set({
      state: "stopped",
      needsReconciliation: unresolved,
      lastReason: unresolved ? "STOP diterapkan untuk tick baru; order attempt yang sudah diotorisasi mungkin masih dikirim. Tunggu worker selesai dan rekonsiliasi." : "dihentikan oleh user"
    }).where(eq2(directAutoConfigs.id, id));
    return { ok: true, pendingSubmission };
  });
}
async function updateClaimedAutoConfig(id, token, patch) {
  const db = await requireDb();
  const result = await db.update(directAutoConfigs).set(patch).where(
    and2(
      eq2(directAutoConfigs.id, id),
      eq2(directAutoConfigs.state, "running"),
      eq2(directAutoConfigs.leaseToken, token),
      sql2`${directAutoConfigs.leaseUntil} > ${Date.now()}`
    )
  );
  return Number(result.affectedRows ?? 0) === 1;
}
async function getAutoConfig(id) {
  const db = await requireDb();
  const rows = await db.select().from(directAutoConfigs).where(eq2(directAutoConfigs.id, id)).limit(1);
  return rows[0] ?? null;
}
async function listAutoConfigs(userId) {
  const db = await requireDb();
  return db.select().from(directAutoConfigs).where(eq2(directAutoConfigs.userId, userId)).orderBy(desc2(directAutoConfigs.updatedAt)).limit(20);
}
async function listRunningAutoConfigs(limit = 25) {
  const db = await requireDb();
  return db.select().from(directAutoConfigs).where(
    and2(
      eq2(directAutoConfigs.state, "running"),
      eq2(directAutoConfigs.environment, "live")
    )
  ).orderBy(directAutoConfigs.updatedAt).limit(limit);
}
async function claimAutoConfig(id, token, leaseUntil) {
  const db = await requireDb();
  return db.transaction(async (tx) => {
    const configRows = await tx.select({
      userId: directAutoConfigs.userId,
      exchange: directAutoConfigs.exchange,
      environment: directAutoConfigs.environment
    }).from(directAutoConfigs).where(eq2(directAutoConfigs.id, id)).limit(1);
    const config = configRows[0];
    if (!config) return false;
    const accountRows = await tx.select({ id: exchangeAccounts.id }).from(exchangeAccounts).where(
      and2(
        eq2(exchangeAccounts.userId, config.userId),
        eq2(exchangeAccounts.exchange, config.exchange),
        eq2(exchangeAccounts.environment, config.environment)
      )
    ).limit(1).for("update");
    if (!accountRows.length) return false;
    const accountConfigs = await tx.select({
      id: directAutoConfigs.id,
      state: directAutoConfigs.state,
      needsReconciliation: directAutoConfigs.needsReconciliation
    }).from(directAutoConfigs).where(
      and2(
        eq2(directAutoConfigs.userId, config.userId),
        eq2(directAutoConfigs.exchange, config.exchange),
        eq2(directAutoConfigs.environment, config.environment)
      )
    ).for("update");
    if (hasBlockingAutoConfig(accountConfigs, id)) return false;
    const result = await tx.update(directAutoConfigs).set({ leaseToken: token, leaseUntil }).where(
      and2(
        eq2(directAutoConfigs.id, id),
        eq2(directAutoConfigs.state, "running"),
        or(
          isNull(directAutoConfigs.leaseUntil),
          lt2(directAutoConfigs.leaseUntil, Date.now())
        )
      )
    );
    return Number(result.affectedRows ?? 0) === 1;
  });
}
async function releaseAutoConfig(id, token) {
  const db = await requireDb();
  await db.update(directAutoConfigs).set({ leaseToken: null, leaseUntil: null }).where(
    and2(eq2(directAutoConfigs.id, id), eq2(directAutoConfigs.leaseToken, token))
  );
}
async function prepareAutoOrderAttempt(input) {
  const db = await requireDb();
  return db.transaction(async (tx) => {
    const rows = await tx.select().from(directAutoConfigs).where(eq2(directAutoConfigs.id, input.configId)).limit(1).for("update");
    const config = rows[0];
    if (!config || config.state !== "running" || config.leaseToken !== input.token || config.leaseUntil === null || config.leaseUntil <= Date.now()) {
      throw new DirectStoreError(
        "Otorisasi order kedaluwarsa atau auto-trade sudah dihentikan.",
        "ORDER_NOT_AUTHORIZED"
      );
    }
    if (config.needsReconciliation) {
      throw new DirectStoreError(
        "Order sebelumnya belum direkonsiliasi.",
        "RECONCILIATION_REQUIRED"
      );
    }
    const unresolved = await tx.select({ id: directOrderLogs.id }).from(directOrderLogs).where(
      and2(
        eq2(directOrderLogs.configId, input.configId),
        inArray(directOrderLogs.status, ["pending", "unknown"])
      )
    ).limit(1);
    if (unresolved.length) {
      throw new DirectStoreError(
        "Order sebelumnya belum dipastikan.",
        "RECONCILIATION_REQUIRED"
      );
    }
    if (config.lastProcessedBar !== null && input.barTime <= config.lastProcessedBar) {
      throw new DirectStoreError(
        "Bar signal sudah pernah diproses.",
        "BAR_ALREADY_PROCESSED"
      );
    }
    await tx.insert(directOrderLogs).values({
      ...input.log,
      orderLinkId: input.orderLinkId,
      status: "pending",
      message: "Order attempt tersimpan; menunggu respons exchange."
    });
    await tx.update(directAutoConfigs).set({
      lastProcessedBar: input.barTime,
      needsReconciliation: true,
      lastReason: "order pending; rekonsiliasi diperlukan jika worker terputus",
      leaseUntil: Date.now() + 18e4
    }).where(
      and2(
        eq2(directAutoConfigs.id, input.configId),
        eq2(directAutoConfigs.state, "running"),
        eq2(directAutoConfigs.leaseToken, input.token)
      )
    );
  });
}
async function completeAutoOrderAttempt(input) {
  const db = await requireDb();
  await db.transaction(async (tx) => {
    const configRows = await tx.select({
      id: directAutoConfigs.id,
      leaseToken: directAutoConfigs.leaseToken
    }).from(directAutoConfigs).where(eq2(directAutoConfigs.id, input.configId)).limit(1).for("update");
    if (!ownsAutoConfigLease(configRows[0], input.token)) return;
    const attemptRows = await tx.select({ id: directOrderLogs.id }).from(directOrderLogs).where(
      and2(
        eq2(directOrderLogs.orderLinkId, input.orderLinkId),
        eq2(directOrderLogs.status, "pending")
      )
    ).limit(1).for("update");
    if (!attemptRows.length) {
      throw new DirectStoreError(
        "Order attempt pending tidak ditemukan; rekonsiliasi manual diperlukan.",
        "RECONCILIATION_REQUIRED"
      );
    }
    await tx.update(directOrderLogs).set({
      exchangeOrderId: input.exchangeOrderId,
      status: "submitted",
      message: "MEXC mengonfirmasi order diterima."
    }).where(
      and2(
        eq2(directOrderLogs.orderLinkId, input.orderLinkId),
        eq2(directOrderLogs.status, "pending")
      )
    );
    if (configRows.length) {
      await tx.update(directAutoConfigs).set({
        needsReconciliation: false,
        orderCount: sql2`${directAutoConfigs.orderCount} + 1`,
        lastOrderAt: Date.now(),
        lastReason: sql2`CASE WHEN ${directAutoConfigs.state} = 'running' THEN 'order dikonfirmasi MEXC' ELSE 'STOP diterapkan; attempt order selesai dan dikonfirmasi MEXC' END`
      }).where(
        and2(
          eq2(directAutoConfigs.id, input.configId),
          eq2(directAutoConfigs.leaseToken, input.token)
        )
      );
    }
  });
}
async function markAutoOrderAttemptUnknown(input) {
  const db = await requireDb();
  await db.transaction(async (tx) => {
    const configRows = await tx.select({
      id: directAutoConfigs.id,
      leaseToken: directAutoConfigs.leaseToken
    }).from(directAutoConfigs).where(eq2(directAutoConfigs.id, input.configId)).limit(1).for("update");
    if (configRows[0]?.leaseToken !== input.token) return;
    await tx.update(directOrderLogs).set({ status: "unknown", message: input.message.slice(0, 500) }).where(
      and2(
        eq2(directOrderLogs.orderLinkId, input.orderLinkId),
        eq2(directOrderLogs.status, "pending")
      )
    );
    if (configRows.length) {
      await tx.update(directAutoConfigs).set({
        state: "stopped",
        needsReconciliation: true,
        lastReason: "order belum dapat dipastikan; auto-trade dihentikan untuk rekonsiliasi",
        lastError: input.message.slice(0, 500)
      }).where(
        and2(
          eq2(directAutoConfigs.id, input.configId),
          eq2(directAutoConfigs.leaseToken, input.token)
        )
      );
    }
  });
}
async function reconcileAutoOrders(input) {
  validateReconciliationEvidence(input);
  const db = await requireDb();
  await db.transaction(async (tx) => {
    const rows = await tx.select().from(directAutoConfigs).where(eq2(directAutoConfigs.id, input.configId)).limit(1).for("update");
    const config = rows[0];
    if (!config || config.userId !== input.userId) {
      throw new DirectStoreError("Konfigurasi tidak ditemukan.", "NOT_FOUND");
    }
    if (config.state !== "stopped") {
      throw new DirectStoreError(
        "Hentikan auto-trade sebelum rekonsiliasi.",
        "AUTO_CONFIG_RUNNING"
      );
    }
    if (config.leaseUntil !== null && config.leaseUntil > Date.now()) {
      throw new DirectStoreError(
        "Worker masih memiliki lease aktif; tunggu sebelum rekonsiliasi.",
        "AUTO_CONFIG_BUSY"
      );
    }
    const attempts = await tx.select({ id: directOrderLogs.id }).from(directOrderLogs).where(
      and2(
        eq2(directOrderLogs.configId, input.configId),
        inArray(directOrderLogs.status, ["pending", "unknown"])
      )
    ).limit(2).for("update");
    if (attempts.length !== 1) {
      throw new DirectStoreError(
        "Rekonsiliasi harus mencocokkan tepat satu order attempt yang belum selesai.",
        "RECONCILIATION_ATTEMPT_COUNT"
      );
    }
    await tx.update(directOrderLogs).set({
      status: "reconciled",
      reconciliationOutcome: input.outcome,
      ...input.exchangeOrderId ? { exchangeOrderId: input.exchangeOrderId } : {},
      message: `Pengguna mengonfirmasi rekonsiliasi manual dengan MEXC: ${input.outcome}.`
    }).where(
      and2(
        eq2(directOrderLogs.id, attempts[0].id),
        eq2(directOrderLogs.configId, input.configId)
      )
    );
    await tx.update(directAutoConfigs).set({
      needsReconciliation: false,
      lastReason: "rekonsiliasi manual dikonfirmasi; START memerlukan tindakan terpisah",
      lastError: null,
      leaseToken: null,
      leaseUntil: null
    }).where(eq2(directAutoConfigs.id, input.configId));
  });
}
async function listDirectOrderLogs(userId, limit = 25) {
  const db = await requireDb();
  return db.select().from(directOrderLogs).where(eq2(directOrderLogs.userId, userId)).orderBy(desc2(directOrderLogs.createdAt)).limit(limit);
}

// server/direct/service.ts
var DirectTradeError = class extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
    this.name = "DirectTradeError";
  }
};
function assertLiveAllowed() {
  if (!ENV.directLiveEnabled) {
    throw new DirectTradeError(
      "Trading Live direct masih dinonaktifkan oleh pengaman server.",
      "LIVE_DISABLED"
    );
  }
}
function credentialsOf(account) {
  if (!account) {
    throw new DirectTradeError(
      "Akun exchange belum terhubung. Simpan API key MEXC terlebih dahulu.",
      "ACCOUNT_NOT_CONNECTED"
    );
  }
  return {
    apiKey: account.apiKey,
    apiSecret: account.apiSecret,
    environment: account.environment
  };
}
async function connectExchange(input) {
  const credentials = {
    apiKey: input.apiKey.trim(),
    apiSecret: input.apiSecret.trim(),
    environment: "live"
  };
  if (credentials.apiKey.length < 8 || credentials.apiSecret.length < 8) {
    throw new DirectTradeError(
      "API key/secret terlalu pendek.",
      "INVALID_CREDENTIALS"
    );
  }
  const account = await getDirectAccount(credentials);
  await saveExchangeAccount({
    userId: input.userId,
    exchange: "mexc",
    environment: "live",
    label: input.label,
    apiKey: credentials.apiKey,
    apiSecret: credentials.apiSecret
  });
  return {
    environment: "live",
    label: input.label,
    equity: account.equity,
    availableBalance: account.availableBalance
  };
}
async function disconnectExchange(userId) {
  await deleteExchangeAccount(userId, "live");
  return { ok: true };
}
async function getDirectOverview(userId) {
  const [accounts, account] = await Promise.all([
    listExchangeAccounts(userId),
    getExchangeAccount(userId, "live").catch(() => null)
  ]);
  if (!account) {
    return {
      connected: false,
      environment: "live",
      liveEnabled: ENV.directLiveEnabled,
      accounts
    };
  }
  const credentials = credentialsOf(account);
  const [balance, positions] = await Promise.all([
    getDirectAccount(credentials),
    getDirectPositions(credentials)
  ]);
  return {
    connected: true,
    environment: "live",
    liveEnabled: ENV.directLiveEnabled,
    label: account.label,
    keyFingerprint: account.keyFingerprint,
    accounts,
    balance,
    positions
  };
}
async function getDirectMarket() {
  return getDirectInstruments();
}
function validateOrderShape(instrument, order) {
  const { qty, side, stopLoss, takeProfit } = order;
  if (instrument.status !== "Trading" || !Number.isFinite(instrument.tickSize) || instrument.tickSize <= 0 || !Number.isFinite(instrument.contractSize) || instrument.contractSize <= 0 || !Number.isFinite(instrument.takerFeeRate) || instrument.takerFeeRate < 0 || !Number.isFinite(instrument.qtyStep) || instrument.qtyStep <= 0 || !Number.isFinite(instrument.minQty) || !Number.isFinite(instrument.maxQty) || instrument.minQty <= 0 || instrument.maxQty < instrument.minQty) {
    throw new DirectTradeError(
      "Instrumen exchange tidak sedang tradeable.",
      "INSTRUMENT_NOT_TRADEABLE"
    );
  }
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new DirectTradeError("Quantity tidak valid.", "INVALID_QTY");
  }
  const rounded = roundToStep(qty, instrument.qtyStep);
  if (!Number.isFinite(rounded) || rounded < instrument.minQty || rounded > instrument.maxQty) {
    throw new DirectTradeError(
      `Quantity harus kelipatan ${instrument.qtyStep} antara ${instrument.minQty} dan ${instrument.maxQty}.`,
      "INVALID_QTY"
    );
  }
  const reference = side === "buy" ? instrument.ask : instrument.bid;
  if (!reference || !Number.isFinite(reference)) {
    throw new DirectTradeError("Quote exchange belum tersedia.", "NO_QUOTE");
  }
  if (stopLoss !== null && (!Number.isFinite(stopLoss) || stopLoss <= 0)) {
    throw new DirectTradeError("Stop loss tidak valid.", "INVALID_STOP");
  }
  if (takeProfit !== null && (!Number.isFinite(takeProfit) || takeProfit <= 0)) {
    throw new DirectTradeError("Take profit tidak valid.", "INVALID_TARGET");
  }
  if (side === "buy" && stopLoss !== null && stopLoss >= reference) {
    throw new DirectTradeError(
      "Stop loss BUY harus di bawah harga ask.",
      "INVALID_STOP"
    );
  }
  if (side === "sell" && stopLoss !== null && stopLoss <= reference) {
    throw new DirectTradeError(
      "Stop loss SELL harus di atas harga bid.",
      "INVALID_STOP"
    );
  }
  if (side === "buy" && takeProfit !== null && takeProfit <= reference) {
    throw new DirectTradeError(
      "Take profit BUY harus di atas harga ask.",
      "INVALID_TARGET"
    );
  }
  if (side === "sell" && takeProfit !== null && takeProfit >= reference) {
    throw new DirectTradeError(
      "Take profit SELL harus di bawah harga bid.",
      "INVALID_TARGET"
    );
  }
  const notional = rounded * instrument.contractSize * reference;
  if (notional > ENV.directMaxNotionalUsdt) {
    throw new DirectTradeError(
      `Notional ${notional.toFixed(2)} USDT melebihi batas ${ENV.directMaxNotionalUsdt} USDT.`,
      "NOTIONAL_LIMIT"
    );
  }
  return { qty: rounded, notional, reference };
}
async function getOrderLogs(userId) {
  return listDirectOrderLogs(userId);
}
async function startAutoTrade(input) {
  assertLiveAllowed();
  if (input.timeframe === "1m" && !(ENV.autoTradeWorkerEnabled && process.env.AUTO_TRADE_PERSISTENT_RUNTIME === "true")) {
    throw new DirectTradeError(
      "Timeframe 1m memerlukan persistent worker; scheduler GitHub berjalan minimal setiap 5 menit.",
      "PERSISTENT_WORKER_REQUIRED"
    );
  }
  const account = await getExchangeAccount(input.userId, "live");
  credentialsOf(account);
  const symbol = normalizeMexcSymbol(input.symbol);
  const configKey = `${input.userId}:mexc:live:${symbol}:${input.timeframe}`;
  const id = `direct_${createHash2("sha256").update(configKey).digest("hex")}`;
  await upsertAutoConfig({
    id,
    userId: input.userId,
    exchange: "mexc",
    environment: "live",
    symbol,
    timeframe: input.timeframe,
    strategy: input.strategy.strategy,
    params: JSON.stringify(input.strategy.params),
    bars: Math.min(
      1e3,
      Math.max(60, input.candleLimit ?? input.strategy.bars)
    ),
    balance: input.strategy.balance,
    spread: input.strategy.spread,
    commissionPerLot: input.strategy.commissionPerLot,
    maxSpread: input.maxSpread,
    maxPositions: input.maxPositions,
    dailyLossPct: input.dailyLossPct,
    riskPct: input.riskPct,
    state: "running",
    lastReason: "menunggu tick pertama"
  });
  return getAutoConfig(id);
}
async function stopAutoTrade(userId, id) {
  return stopAutoConfig(id, userId);
}
async function getAutoTradeStatus(userId) {
  return listAutoConfigs(userId);
}
function configToBacktest(config) {
  if (!isStrategyId(config.strategy))
    throw new DirectTradeError(
      "Strategi auto-trade tidak dikenal; perbaiki konfigurasi.",
      "INVALID_CONFIG"
    );
  let params;
  try {
    params = normalizeParams(
      JSON.parse(config.params)
    );
  } catch {
    throw new DirectTradeError(
      "Parameter auto-trade rusak; perbaiki konfigurasi.",
      "INVALID_CONFIG"
    );
  }
  return {
    strategy: config.strategy,
    params,
    interval: config.timeframe,
    bars: config.bars,
    balance: config.balance,
    spread: config.spread,
    commissionPerLot: config.commissionPerLot
  };
}
function signalQty(equity, riskPct, signal, instrument) {
  const executableEntry = signal.side === "buy" ? instrument.ask : instrument.bid;
  if (executableEntry === null || !Number.isFinite(executableEntry))
    return null;
  const stopDistance = Math.abs(executableEntry - signal.stop);
  if (!Number.isFinite(stopDistance) || stopDistance <= 0) return null;
  if (!Number.isFinite(instrument.contractSize) || instrument.contractSize <= 0 || !Number.isFinite(instrument.takerFeeRate) || instrument.takerFeeRate < 0) {
    return null;
  }
  const riskCash = equity * riskPct / 100;
  if (!Number.isFinite(riskCash) || riskCash <= 0) return null;
  const riskPerContract = stopDistance * instrument.contractSize + (executableEntry + signal.stop) * instrument.contractSize * instrument.takerFeeRate;
  if (!Number.isFinite(riskPerContract) || riskPerContract <= 0) return null;
  const raw = Math.min(instrument.maxQty, riskCash / riskPerContract);
  const qty = roundToStep(raw, instrument.qtyStep);
  if (!Number.isFinite(qty) || qty < instrument.minQty) return null;
  if (qty * riskPerContract > riskCash + 1e-9) return null;
  if (executableEntry > 0 && qty * instrument.contractSize * executableEntry > ENV.directMaxNotionalUsdt) {
    return null;
  }
  return qty;
}
var TIMEFRAME_MS = {
  "1m": 6e4,
  "5m": 3e5,
  "15m": 9e5,
  "1h": 36e5
};
function filterClosedDirectCandles(candles, timeframe, now = Date.now()) {
  const duration = TIMEFRAME_MS[timeframe];
  return candles.filter((candle) => candle.t + duration <= now).sort((a, b) => a.t - b.t);
}
function isDirectCandleFresh(candleOpenTime, timeframe, now = Date.now()) {
  const closedAt = candleOpenTime + TIMEFRAME_MS[timeframe];
  return closedAt <= now && now - closedAt <= TIMEFRAME_MS[timeframe];
}
function makeAutoOrderLinkId(configId, barTime) {
  const configHash = createHash2("sha256").update(configId).digest("hex").slice(0, 16);
  return `xa_${configHash}_${barTime.toString(36)}`;
}
function isSupportedDirectEnvironment(environment) {
  return environment === "live";
}
async function tickOne(config, leaseToken) {
  const patch = {
    lastTickAt: Date.now(),
    lastError: null
  };
  try {
    if (!isSupportedDirectEnvironment(
      config.environment
    )) {
      patch.state = "stopped";
      patch.lastReason = "environment non-Live tidak didukung; auto-trade dihentikan";
      return patch;
    }
    if (config.needsReconciliation) {
      patch.state = "stopped";
      patch.lastReason = "order belum direkonsiliasi; auto-trade dihentikan";
      return patch;
    }
    if (!ENV.directLiveEnabled) {
      patch.lastReason = "Live direct dinonaktifkan server";
      return patch;
    }
    const account = await getExchangeAccount(config.userId, "live");
    const credentials = credentialsOf(account);
    const timeframe = config.timeframe;
    const candles = filterClosedDirectCandles(
      await getDirectCandles(config.symbol, timeframe, config.bars),
      timeframe
    );
    if (candles.length < 5) {
      patch.lastReason = "belum cukup candle";
      return patch;
    }
    const closed = candles;
    const barTime = closed[closed.length - 1].t;
    if (!isDirectCandleFresh(barTime, timeframe)) {
      patch.lastReason = "candle tertutup terlalu lama; signal dilewati";
      return patch;
    }
    if (config.lastProcessedBar !== null && barTime <= config.lastProcessedBar) {
      patch.lastReason = "menunggu candle tertutup berikutnya";
      return patch;
    }
    const signals = buildStrategySignals(closed, configToBacktest(config));
    const signal = signals[signals.length - 1];
    if (!signal) {
      patch.lastReason = "tidak ada signal";
      return patch;
    }
    const instruments = await getDirectInstruments();
    const instrument = instruments.find(
      (item) => item.symbol === normalizeMexcSymbol(config.symbol)
    );
    if (!instrument) {
      patch.lastReason = "instrumen tidak tersedia";
      return patch;
    }
    const bid = instrument.bid;
    const ask = instrument.ask;
    if (bid === null || ask === null || !Number.isFinite(bid) || !Number.isFinite(ask)) {
      patch.lastReason = "quote tidak tersedia";
      return patch;
    }
    if (ask - bid > config.maxSpread) {
      patch.lastReason = "spread melebihi batas";
      return patch;
    }
    const [balance, positions] = await Promise.all([
      getDirectAccount(credentials),
      getDirectPositions(credentials)
    ]);
    const dayKey = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    let dayStartEquity = config.dayStartEquity;
    if (config.dayKey !== dayKey || dayStartEquity === null) {
      dayStartEquity = balance.equity;
      patch.dayKey = dayKey;
      patch.dayStartEquity = dayStartEquity;
    }
    if (config.dailyLossPct > 0 && balance.equity <= dayStartEquity * (1 - config.dailyLossPct / 100)) {
      patch.lastReason = "daily loss lock";
      return patch;
    }
    if (positions.length >= config.maxPositions) {
      patch.lastReason = "max positions tercapai";
      return patch;
    }
    const qty = signalQty(balance.equity, config.riskPct, signal, instrument);
    if (!qty) {
      patch.lastReason = "sizing tidak aman";
      return patch;
    }
    const validated = validateOrderShape(instrument, {
      side: signal.side,
      qty,
      stopLoss: signal.stop,
      takeProfit: signal.target
    });
    const orderLinkId = makeAutoOrderLinkId(config.id, barTime);
    await prepareAutoOrderAttempt({
      configId: config.id,
      token: leaseToken,
      barTime,
      orderLinkId,
      log: {
        userId: config.userId,
        configId: config.id,
        environment: config.environment,
        symbol: config.symbol,
        side: signal.side,
        qty: validated.qty,
        stopLoss: signal.stop,
        takeProfit: signal.target,
        exchangeOrderId: null,
        createdAt: /* @__PURE__ */ new Date(),
        message: null
      }
    });
    try {
      const result = await placeDirectOrder(credentials, {
        symbol: config.symbol,
        side: signal.side,
        qty: validated.qty,
        stopLoss: signal.stop,
        takeProfit: signal.target,
        orderLinkId
      });
      await completeAutoOrderAttempt({
        configId: config.id,
        token: leaseToken,
        orderLinkId,
        exchangeOrderId: result.orderId
      });
      patch.lastReason = `order ${signal.side} ${validated.qty} dikonfirmasi MEXC`;
    } catch (error) {
      const message = error instanceof Error ? error.message : "status order tidak diketahui";
      await markAutoOrderAttemptUnknown({
        configId: config.id,
        token: leaseToken,
        orderLinkId,
        message
      });
      patch.state = "stopped";
      patch.needsReconciliation = true;
      patch.lastReason = "status order belum pasti; auto-trade dihentikan untuk rekonsiliasi";
      patch.lastError = message.slice(0, 500);
    }
    return patch;
  } catch (error) {
    patch.lastError = error instanceof Error ? error.message.slice(0, 500) : "auto-trade gagal";
    patch.lastReason = "error; tidak ada pengiriman ulang order otomatis";
    return patch;
  }
}
async function tickAutoTrade(options) {
  let configs;
  if (options?.configId) {
    const config = await getAutoConfig(options.configId);
    configs = config ? [config] : [];
  } else {
    configs = await listRunningAutoConfigs();
  }
  if (options?.userId) {
    configs = configs.filter((config) => config.userId === options.userId);
  }
  const results = [];
  for (const config of configs) {
    const leaseToken = randomUUID2();
    const claimed = await claimAutoConfig(
      config.id,
      leaseToken,
      Date.now() + 18e4
    );
    if (!claimed) {
      results.push({
        id: config.id,
        reason: "tick sedang diproses worker lain"
      });
      continue;
    }
    try {
      const freshConfig = await getAutoConfig(config.id);
      if (!freshConfig) {
        results.push({
          id: config.id,
          reason: "konfigurasi hilang setelah claim"
        });
        continue;
      }
      const patch = await tickOne(freshConfig, leaseToken);
      await updateClaimedAutoConfig(config.id, leaseToken, patch);
      results.push({
        id: config.id,
        reason: typeof patch.lastReason === "string" ? patch.lastReason : void 0,
        error: typeof patch.lastError === "string" ? patch.lastError : void 0
      });
    } finally {
      await releaseAutoConfig(config.id, leaseToken);
    }
  }
  return { processed: results.length, results };
}
async function reconcileAutoTrade(input) {
  await reconcileAutoOrders({
    configId: input.id,
    userId: input.userId,
    outcome: input.outcome,
    exchangeOrderId: input.exchangeOrderId
  });
  return { ok: true };
}

// server/routers.ts
var timeframeSchema = z2.enum(["1m", "5m", "15m", "1h"]);
var clientIdSchema = z2.string().regex(/^cli_[a-z0-9_]{8,60}$/, "clientId tidak valid");
var strategySchema = z2.enum(STRATEGY_IDS);
var strategyParamsSchema = z2.object({
  riskPct: z2.number().finite().min(0.1).max(100),
  rr: z2.number().finite().min(0.5).max(20),
  fastEma: z2.number().int().min(2).max(400),
  slowEma: z2.number().int().min(3).max(400),
  lookback: z2.number().int().min(3).max(240),
  volMult: z2.number().finite().min(0.2).max(10),
  atrMult: z2.number().finite().min(0.2).max(10),
  scalpFast: z2.number().int().min(2).max(50).default(DEFAULT_PARAMS.scalpFast),
  scalpSlow: z2.number().int().min(3).max(100).default(DEFAULT_PARAMS.scalpSlow),
  stochPeriod: z2.number().int().min(2).max(100).default(DEFAULT_PARAMS.stochPeriod),
  stochSmooth: z2.number().int().min(1).max(20).default(DEFAULT_PARAMS.stochSmooth),
  stochLow: z2.number().finite().min(1).max(49).default(DEFAULT_PARAMS.stochLow),
  stochHigh: z2.number().finite().min(51).max(99).default(DEFAULT_PARAMS.stochHigh),
  bbPeriod: z2.number().int().min(5).max(100).default(DEFAULT_PARAMS.bbPeriod),
  bbStd: z2.number().finite().min(0.5).max(5).default(DEFAULT_PARAMS.bbStd),
  rsiPeriod: z2.number().int().min(2).max(100).default(DEFAULT_PARAMS.rsiPeriod),
  rsiLow: z2.number().finite().min(1).max(49).default(DEFAULT_PARAMS.rsiLow),
  rsiHigh: z2.number().finite().min(51).max(99).default(DEFAULT_PARAMS.rsiHigh),
  adxPeriod: z2.number().int().min(2).max(100).default(DEFAULT_PARAMS.adxPeriod),
  adxMin: z2.number().finite().min(5).max(60).default(DEFAULT_PARAMS.adxMin),
  trendFast: z2.number().int().min(5).max(200).default(DEFAULT_PARAMS.trendFast),
  trendSlow: z2.number().int().min(20).max(400).default(DEFAULT_PARAMS.trendSlow),
  macdFast: z2.number().int().min(2).max(100).default(DEFAULT_PARAMS.macdFast),
  macdSlow: z2.number().int().min(3).max(200).default(DEFAULT_PARAMS.macdSlow),
  macdSignal: z2.number().int().min(2).max(100).default(DEFAULT_PARAMS.macdSignal),
  fibLow: z2.number().finite().min(0.1).max(0.9).default(DEFAULT_PARAMS.fibLow),
  fibHigh: z2.number().finite().min(0.1).max(0.95).default(DEFAULT_PARAMS.fibHigh),
  newsAtrMult: z2.number().finite().min(0).max(10).default(DEFAULT_PARAMS.newsAtrMult)
});
var autoTradeStrategySchema = z2.object({
  strategy: strategySchema,
  params: strategyParamsSchema,
  interval: timeframeSchema,
  bars: z2.number().int().min(60).max(3e3),
  balance: z2.number().finite().positive(),
  spread: z2.number().finite().nonnegative(),
  commissionPerLot: z2.number().finite().nonnegative()
});
var jsonText = (max) => z2.string().max(max).refine((value) => {
  try {
    const parsed = JSON.parse(value);
    return parsed !== null && typeof parsed === "object";
  } catch {
    return false;
  }
}, "payload JSON tidak valid");
var directSymbolSchema = z2.enum(["XAUT_USDT", "PAXG_USDT", "BTC_USDT"]);
function mapDirectError(error) {
  if (error instanceof DirectTradeError || error instanceof DirectStoreError) {
    throw new TRPCError3({
      code: "PRECONDITION_FAILED",
      message: error.message
    });
  }
  if (error instanceof MEXCError) {
    throw new TRPCError3({ code: "BAD_GATEWAY", message: error.message });
  }
  throw error;
}
var appRouter = router({
  auth: router({
    me: publicProcedure.query(({ ctx }) => {
      const user = ctx.user;
      if (!user) return null;
      return {
        id: user.id,
        username: user.username,
        name: user.name,
        email: user.email,
        loginMethod: user.loginMethod,
        role: user.role
      };
    }),
    register: publicProcedure.input(
      z2.object({
        username: z2.string().trim().min(3).max(32),
        password: z2.string().min(10).max(128)
      })
    ).mutation(async ({ ctx, input }) => {
      const ip = getClientIp(ctx.req);
      await enforceRateLimit("register", ip);
      const user = await createLocalAccount(input.username, input.password);
      const token = await sdk.createSessionToken(user.openId, {
        name: user.name ?? user.username ?? "",
        expiresInMs: SESSION_TTL_MS,
        sessionVersion: user.sessionVersion
      });
      ctx.res.cookie(COOKIE_NAME, token, {
        ...getSessionCookieOptions(ctx.req),
        maxAge: SESSION_TTL_MS
      });
      return { success: true };
    }),
    login: publicProcedure.input(
      z2.object({
        username: z2.string().trim().min(1).max(32),
        password: z2.string().min(1).max(128)
      })
    ).mutation(async ({ ctx, input }) => {
      const ip = getClientIp(ctx.req);
      await enforceRateLimit("login", ip);
      const user = await getUserByUsername(normalizeUsername(input.username));
      const passwordMatches = await verifyPassword(
        input.password,
        user?.passwordHash ?? null
      );
      if (!user || !user.passwordHash || !passwordMatches) {
        throw new TRPCError3({
          code: "UNAUTHORIZED",
          message: "Username atau password tidak cocok."
        });
      }
      await clearLoginRateLimit(ip);
      await upsertUser({
        openId: user.openId,
        lastSignedIn: /* @__PURE__ */ new Date()
      });
      const token = await sdk.createSessionToken(user.openId, {
        name: user.name ?? user.username ?? "",
        expiresInMs: SESSION_TTL_MS,
        sessionVersion: user.sessionVersion
      });
      ctx.res.cookie(COOKIE_NAME, token, {
        ...getSessionCookieOptions(ctx.req),
        maxAge: SESSION_TTL_MS
      });
      return { success: true };
    }),
    logout: protectedProcedure.mutation(async ({ ctx }) => {
      await revokeUserSessions(ctx.user.openId);
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true
      };
    })
  }),
  market: router({
    quote: publicProcedure.query(async () => {
      try {
        return await getQuote();
      } catch {
        return null;
      }
    }),
    candles: publicProcedure.input(
      z2.object({
        interval: timeframeSchema.default("5m"),
        limit: z2.number().int().min(60).max(3e3).default(240),
        closedOnly: z2.boolean().default(false)
      })
    ).query(async ({ input }) => {
      const interval = isTimeframe(input.interval) ? input.interval : "5m";
      const series = await getCandles(
        interval,
        input.limit,
        input.closedOnly
      );
      return series;
    })
  }),
  direct: router({
    overview: protectedProcedure.query(async ({ ctx }) => {
      try {
        return await getDirectOverview(ctx.user.openId);
      } catch (error) {
        mapDirectError(error);
      }
    }),
    market: publicProcedure.query(async () => {
      try {
        return await getDirectMarket();
      } catch (error) {
        mapDirectError(error);
      }
    }),
    connect: protectedProcedure.input(
      z2.object({
        label: z2.string().trim().min(1).max(96),
        apiKey: z2.string().trim().min(8).max(200),
        apiSecret: z2.string().trim().min(8).max(400)
      })
    ).mutation(async ({ ctx, input }) => {
      try {
        return await connectExchange({ ...input, userId: ctx.user.openId });
      } catch (error) {
        mapDirectError(error);
      }
    }),
    disconnect: protectedProcedure.mutation(async ({ ctx }) => {
      try {
        return await disconnectExchange(ctx.user.openId);
      } catch (error) {
        mapDirectError(error);
      }
    }),
    logs: protectedProcedure.query(async ({ ctx }) => {
      try {
        return await getOrderLogs(ctx.user.openId);
      } catch (error) {
        mapDirectError(error);
      }
    }),
    autoStatus: protectedProcedure.query(async ({ ctx }) => {
      try {
        return await getAutoTradeStatus(ctx.user.openId);
      } catch (error) {
        mapDirectError(error);
      }
    }),
    startAuto: protectedProcedure.input(
      z2.object({
        symbol: directSymbolSchema,
        timeframe: timeframeSchema,
        strategy: autoTradeStrategySchema,
        maxSpread: z2.number().finite().nonnegative().max(1e3),
        maxPositions: z2.number().int().min(1).max(10),
        dailyLossPct: z2.number().finite().min(0).max(100),
        riskPct: z2.number().finite().min(0.1).max(10),
        candleLimit: z2.number().int().min(60).max(1e3).optional()
      })
    ).mutation(async ({ ctx, input }) => {
      try {
        return await startAutoTrade({ ...input, userId: ctx.user.openId });
      } catch (error) {
        mapDirectError(error);
      }
    }),
    stopAuto: protectedProcedure.input(z2.object({ id: z2.string().min(1).max(80) })).mutation(async ({ ctx, input }) => {
      try {
        return await stopAutoTrade(ctx.user.openId, input.id);
      } catch (error) {
        mapDirectError(error);
      }
    }),
    reconcileAuto: protectedProcedure.input(
      z2.object({
        id: z2.string().min(1).max(80),
        outcome: z2.enum(["matched", "not_found", "rejected"]),
        exchangeOrderId: z2.string().trim().min(1).max(64).optional(),
        confirmed: z2.literal(true)
      })
    ).mutation(async ({ ctx, input }) => {
      try {
        return await reconcileAutoTrade({
          userId: ctx.user.openId,
          id: input.id,
          outcome: input.outcome,
          exchangeOrderId: input.exchangeOrderId
        });
      } catch (error) {
        mapDirectError(error);
      }
    })
  }),
  backtest: router({
    saveRun: protectedProcedure.input(
      z2.object({
        clientId: clientIdSchema,
        strategy: strategySchema,
        strategyLabel: z2.string().min(1).max(96),
        timeframe: timeframeSchema,
        bars: z2.number().int().min(60).max(3e3),
        params: jsonText(2e4),
        metrics: jsonText(4e4),
        trades: jsonText(3e5),
        equity: jsonText(2e5),
        netProfit: z2.number().finite().int(),
        winRate: z2.number().finite().int().min(0).max(100)
      })
    ).mutation(async ({ ctx, input }) => {
      const id = await saveBacktestRun({
        ...input,
        clientId: ctx.user.openId
      });
      return { id };
    }),
    listRuns: protectedProcedure.input(z2.object({ clientId: clientIdSchema.optional() }).optional()).query(async ({ ctx }) => {
      const rows = await listBacktestRuns(ctx.user.openId);
      return rows.map((r) => ({
        ...r,
        createdAt: r.createdAt.getTime()
      }));
    }),
    deleteRun: protectedProcedure.input(
      z2.object({ clientId: clientIdSchema.optional(), id: z2.number().int() })
    ).mutation(async ({ ctx, input }) => {
      await deleteBacktestRun(ctx.user.openId, input.id);
      return { ok: true };
    })
  })
});

// server/_core/context.ts
async function createContext(opts) {
  let user = null;
  try {
    user = await sdk.authenticateRequest(opts.req);
  } catch (error) {
    user = null;
  }
  return {
    req: opts.req,
    res: opts.res,
    user
  };
}

// server/_core/automation.ts
import { createHmac as createHmac3, timingSafeEqual as timingSafeEqual2 } from "node:crypto";
var MAX_CLOCK_SKEW_MS = 5 * 6e4;
var MIN_REQUEST_INTERVAL_MS = 3e4;
var inFlight = false;
var lastAcceptedAt = 0;
var seenSignatures = /* @__PURE__ */ new Map();
function safeEqual(left, right) {
  const a = Buffer.from(left, "utf8");
  const b = Buffer.from(right, "utf8");
  return a.length === b.length && timingSafeEqual2(a, b);
}
function signatureFor(secret, timestamp2, body) {
  return createHmac3("sha256", secret).update(`${timestamp2}.${body}`, "utf8").digest("hex");
}
function automationTimestampMs(timestamp2) {
  if (!/^\d{10,13}$/.test(timestamp2)) return NaN;
  const value = Number(timestamp2);
  return timestamp2.length <= 10 ? value * 1e3 : value;
}
function pruneReplayCache(now) {
  for (const [signature, expiresAt] of seenSignatures) {
    if (expiresAt <= now) seenSignatures.delete(signature);
  }
}
function registerAutomationRoutes(app) {
  app.post("/api/automation/direct-tick", async (req, res) => {
    const secret = ENV.automationSecret;
    if (!secret) {
      res.status(503).json({ ok: false, error: "automation unavailable" });
      return;
    }
    const now = Date.now();
    pruneReplayCache(now);
    const timestamp2 = req.header("x-automation-timestamp") ?? "";
    const providedSignature = req.header("x-automation-signature") ?? "";
    const timestampMs = automationTimestampMs(timestamp2);
    const body = JSON.stringify(req.body ?? {});
    const expectedSignature = signatureFor(secret, timestamp2, body);
    if (!Number.isFinite(timestampMs) || Math.abs(now - timestampMs) > MAX_CLOCK_SKEW_MS || !safeEqual(providedSignature, expectedSignature) || seenSignatures.has(providedSignature)) {
      res.status(401).json({ ok: false, error: "unauthorized" });
      return;
    }
    if (now - lastAcceptedAt < MIN_REQUEST_INTERVAL_MS || inFlight) {
      res.status(429).json({ ok: false, error: "tick sedang dibatasi" });
      return;
    }
    seenSignatures.set(providedSignature, now + MAX_CLOCK_SKEW_MS);
    lastAcceptedAt = now;
    inFlight = true;
    try {
      const result = await tickAutoTrade();
      res.json({ ok: true, at: (/* @__PURE__ */ new Date()).toISOString(), ...result });
    } catch (error) {
      const details = error;
      console.error("[Automation] Direct tick failed:", {
        name: typeof details?.name === "string" ? details.name : "Error",
        code: typeof details?.code === "string" ? details.code : "UNKNOWN"
      });
      res.status(500).json({ ok: false, error: "tick gagal" });
    } finally {
      inFlight = false;
    }
  });
}

// server/_core/security.ts
function sameOrigin(req) {
  const origin = req.get("origin");
  if (!origin) return true;
  if (origin === "null") return false;
  try {
    const parsed = new URL(origin);
    const forwardedProto = req.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const protocol = forwardedProto || req.protocol;
    return parsed.host === req.get("host") && parsed.protocol === `${protocol}:`;
  } catch {
    return false;
  }
}
function protectMutationOrigin(req, res, next) {
  if (req.method === "POST" && req.path.startsWith("/api/trpc") && !sameOrigin(req)) {
    res.status(403).json({ error: "cross-origin mutation ditolak" });
    return;
  }
  next();
}
function installSecurityMiddleware(app) {
  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(self), geolocation=(), payment=()"
    );
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    if (process.env.NODE_ENV === "production") {
      res.setHeader(
        "Strict-Transport-Security",
        "max-age=31536000; includeSubDomains"
      );
    }
    next();
  });
  app.use(protectMutationOrigin);
}

// server/_core/health.ts
function registerHealthRoutes(app) {
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });
  app.get("/api/ready", async (_req, res) => {
    const configIssues = productionConfigIssues();
    if (configIssues.length > 0) {
      console.error("[Readiness] Production configuration invalid:", configIssues);
      res.status(503).json({ status: "not_ready", reason: "configuration" });
      return;
    }
    try {
      const databaseReady = await checkDatabase();
      if (!databaseReady) {
        res.status(503).json({ status: "not_ready", reason: "database" });
        return;
      }
      res.json({ status: "ready" });
    } catch (error) {
      const code = error?.code;
      console.error(
        "[Readiness] Database probe failed:",
        typeof code === "string" ? code : "unknown"
      );
      res.status(503).json({ status: "not_ready", reason: "database" });
    }
  });
}

// server/_core/apiApp.ts
async function createApiApp() {
  assertProductionConfig();
  const app = express();
  installSecurityMiddleware(app);
  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ limit: "128kb", extended: true }));
  registerHealthRoutes(app);
  registerAutomationRoutes(app);
  const rate = /* @__PURE__ */ new Map();
  app.use("/api/trpc", (req, res, next) => {
    const now = Date.now();
    const key = getClientIp(req);
    const current = rate.get(key);
    if (!current || now - current.startedAt >= 6e4) {
      rate.set(key, { startedAt: now, count: 1 });
    } else {
      current.count++;
      if (current.count > 180) {
        res.setHeader(
          "Retry-After",
          String(Math.max(1, Math.ceil((current.startedAt + 6e4 - now) / 1e3)))
        );
        res.status(429).json({ error: "Too many requests" });
        return;
      }
    }
    if (rate.size > 1e4) {
      for (const [entryKey, entry] of rate) {
        if (now - entry.startedAt >= 6e4) rate.delete(entryKey);
      }
    }
    next();
  });
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext
    })
  );
  return app;
}

// server/_core/vercelHandler.ts
var appPromise;
async function handler(req, res) {
  if (!appPromise) {
    appPromise = createApiApp();
  }
  let app;
  try {
    app = await appPromise;
  } catch (error) {
    appPromise = void 0;
    throw error;
  }
  return app(req, res);
}
export {
  handler as default
};
