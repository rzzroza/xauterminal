/**
 * Market data for XAU/USD.
 *
 * Two public sources are combined server-side so the browser never fights CORS:
 *  - api.gold-api.com  -> spot gold price (updates roughly every 30 s)
 *  - Binance PAXG/USDT -> physical-gold backed token: second-by-second ticks and
 *                         OHLC candles (PAXG tracks spot gold within a fraction
 *                         of a percent).
 *
 * Every candle is rescaled by `spot / lastPaxgClose` so the chart, the tick
 * price and the spot print in the header all agree on the same XAU/USD level.
 */

export type Candle = {
  t: number; // open time, epoch ms
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
};

export type Quote = {
  symbol: "XAU/USD";
  price: number;
  bid: number;
  ask: number;
  spread: number;
  feedSpread: number;
  change: number;
  changePct: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  spot: number;
  ratio: number;
  updatedAt: number;
  source: "live" | "degraded";
};

export type Timeframe = "1m" | "5m" | "15m" | "1h";

const BINANCE_HOSTS = [
  "https://data-api.binance.vision",
  "https://api.binance.com",
];
const PAXG = "PAXGUSDT";
const UA = "Mozilla/5.0 (compatible; XAUTerminal/1.0)";

const SPOT_TTL = 20_000;
const TICK_TTL = 800;
const CANDLE_TTL = 15_000;
const LAST_CANDLE_TTL = 2_000;
const MAX_SPOT_AGE = 120_000;
/** Retail broker spread model for XAU/USD, in dollars. */
const BROKER_SPREAD = 0.2;

async function fetchJson<T>(url: string, timeout = 7_000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": UA, Accept: "application/json" },
    });
    if (!res.ok) throw new Error("Market provider unavailable");
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/** Simple TTL cache with in-flight de-duplication. */
function cached<T>(ttl: number, loader: () => Promise<T>) {
  let value: T | null = null;
  let fetchedAt = 0;
  let inflight: Promise<T> | null = null;
  return async (): Promise<{ value: T; fetchedAt: number; stale: boolean }> => {
    const now = Date.now();
    if (value !== null && now - fetchedAt < ttl)
      return { value, fetchedAt, stale: false };
    if (!inflight) {
      const request = loader()
        .then(v => {
          value = v;
          fetchedAt = Date.now();
          return v;
        })
        .finally(() => {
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

type GoldApi = { price: number; updatedAt: string };

const loadSpot = cached(SPOT_TTL, async () => {
  const data = await fetchJson<GoldApi>("https://api.gold-api.com/price/XAU");
  if (!data?.price || !Number.isFinite(data.price))
    throw new Error("Market payload invalid");
  return {
    price: data.price,
    updatedAt: new Date(data.updatedAt).getTime() || Date.now(),
  };
});

type BinanceTicker = {
  lastPrice: string;
  bidPrice: string;
  askPrice: string;
  openPrice: string;
  highPrice: string;
  lowPrice: string;
  volume: string;
  closeTime: number;
};

const loadTicker = cached(TICK_TTL, async () => {
  let lastError: unknown = null;
  for (const host of BINANCE_HOSTS) {
    try {
      const data = await fetchJson<BinanceTicker>(
        `${host}/api/v3/ticker/24hr?symbol=${PAXG}`,
        5_000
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
        host,
      };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError ?? new Error("ticker unavailable");
});

export async function getQuote(): Promise<Quote> {
  const [spotResult, tickerResult] = await Promise.allSettled([
    loadSpot(),
    loadTicker(),
  ]);
  const tickerEntry =
    tickerResult.status === "fulfilled" ? tickerResult.value : null;
  const spotEntry = spotResult.status === "fulfilled" ? spotResult.value : null;
  const ticker = tickerEntry?.value ?? null;
  const spot = spotEntry?.value ?? null;
  if (!tickerEntry || !ticker) {
    // Spot-only fallback: a static quote is still better than a blank terminal.
    if (!spotEntry || !spot) throw new Error("Market data unavailable");
    const price = round2(spot.price);
    return {
      symbol: "XAU/USD",
      price,
      bid: round2(price - BROKER_SPREAD / 2),
      ask: round2(price + BROKER_SPREAD / 2),
      spread: BROKER_SPREAD,
      feedSpread: BROKER_SPREAD,
      change: 0,
      changePct: 0,
      open: price,
      high: price,
      low: price,
      volume: 0,
      spot: price,
      ratio: 1,
      updatedAt: Math.min(spotEntry.fetchedAt, spot.updatedAt),
      source: "degraded",
    };
  }
  const now = Date.now();
  const spotCurrent =
    !!spot &&
    !!spotEntry &&
    !spotEntry.stale &&
    spot.updatedAt <= now + 10_000 &&
    now - spot.updatedAt <= MAX_SPOT_AGE;
  const tickerCurrent =
    !tickerEntry.stale &&
    ticker.at <= now + 10_000 &&
    now - ticker.at <= MAX_SPOT_AGE;
  const ratio = spotCurrent && spot ? spot.price / ticker.last : 1;
  const scale = (n: number) => round2(n * ratio);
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
    changePct: open > 0 ? round2(((price - open) / open) * 100) : 0,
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
    source:
      spotCurrent && tickerCurrent && !tickerEntry.stale
        ? "live"
        : "degraded",
  };
}

async function binanceKlines(
  interval: string,
  limit: number,
  endTime?: number
): Promise<Candle[]> {
  let lastError: unknown = null;
  for (const host of BINANCE_HOSTS) {
    try {
      const url =
        `${host}/api/v3/klines?symbol=${PAXG}&interval=${interval}&limit=${limit}` +
        (endTime ? `&endTime=${endTime}` : "");
      const rows = await fetchJson<unknown[][]>(url);
      return rows
        .map(r => ({
          t: Number(r[0]),
          o: Number(r[1]),
          h: Number(r[2]),
          l: Number(r[3]),
          c: Number(r[4]),
          v: Number(r[5]),
        }))
        .filter(c => Number.isFinite(c.t) && Number.isFinite(c.c));
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError ?? new Error("klines unavailable");
}

/** Raw (unscaled) candle history, newest last, oldest first. */
async function loadRawCandles(
  interval: string,
  limit: number
): Promise<Candle[]> {
  const wanted = Math.min(Math.max(limit, 60), 3000);
  const out: Candle[] = [];
  let endTime: number | undefined;
  while (out.length < wanted) {
    const batch = Math.min(1000, wanted - out.length);
    const rows = await binanceKlines(interval, batch, endTime);
    if (rows.length === 0) break;
    out.unshift(...rows);
    endTime = rows[0].t - 1;
    if (rows.length < batch) break;
  }
  // de-duplicate on open time and sort ascending
  const seen = new Set<number>();
  return out
    .filter(c => (seen.has(c.t) ? false : (seen.add(c.t), true)))
    .sort((a, b) => a.t - b.t)
    .slice(-wanted);
}

export type CandleSeries = {
  interval: Timeframe;
  candles: Candle[];
  ratio: number;
  source: string;
  fetchedAt: number;
};

const candleCache = new Map<string, { at: number; series: CandleSeries }>();
const candleInflight = new Map<string, Promise<CandleSeries>>();
const MAX_CANDLE_CACHE_ENTRIES = 24;

function normalizedCandleLimit(limit: number) {
  return Math.min(3000, Math.max(60, Math.ceil(limit / 100) * 100));
}

export function isCandleClosed(
  candle: Candle,
  interval: Timeframe,
  now = Date.now()
) {
  return Number.isFinite(candle.t) && candle.t + timeframeMs[interval] <= now;
}

export async function getCandles(
  interval: Timeframe,
  limit: number,
  closedOnly = false
): Promise<CandleSeries> {
  const requested = Math.min(Math.max(Math.round(limit), 60), 3000);
  const cacheLimit = normalizedCandleLimit(requested);
  const key = `${interval}:${cacheLimit}`;
  const take = (series: CandleSeries) => {
    const candles = closedOnly
      ? series.candles.filter(candle => isCandleClosed(candle, interval))
      : series.candles;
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
      getQuote().catch(() => null),
    ]);
    const ratio = quote ? quote.ratio : 1;
    const scale = (n: number) => round2(n * ratio);
    const candles = raw.map(c => ({
      t: c.t,
      o: scale(c.o),
      h: scale(c.h),
      l: scale(c.l),
      c: scale(c.c),
      v: Math.round(c.v * 100) / 100,
    }));
    const series: CandleSeries = {
      interval,
      candles,
      ratio: round6(ratio),
      source: "Binance PAXG/USDT → XAU/USD",
      fetchedAt: Date.now(),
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

/** Last price only — used by the chart to keep the forming candle fresh. */
export async function getLastPrice(): Promise<{ price: number; at: number }> {
  const tickerEntry = await loadTicker();
  const spotEntry = await loadSpot().catch(() => null);
  const t = tickerEntry.value;
  const spot = spotEntry?.value;
  const now = Date.now();
  const spotCurrent =
    !!spot &&
    !!spotEntry &&
    !spotEntry.stale &&
    spot.updatedAt <= now + 10_000 &&
    now - spot.updatedAt <= MAX_SPOT_AGE;
  const ratio = spotCurrent && spot ? spot.price / t.last : 1;
  const at = Math.min(
    tickerEntry.fetchedAt,
    t.at,
    spotCurrent && spot ? spot.updatedAt : now
  );
  return { price: round2(t.last * ratio), at };
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}
function round6(n: number) {
  return Math.round(n * 1_000_000) / 1_000_000;
}

export const timeframeMs: Record<Timeframe, number> = {
  "1m": 60_000,
  "5m": 300_000,
  "15m": 900_000,
  "1h": 3_600_000,
};

export function isTimeframe(value: unknown): value is Timeframe {
  return typeof value === "string" && value in timeframeMs;
}
