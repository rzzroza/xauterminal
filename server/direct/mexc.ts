import { createHmac } from "node:crypto";
import { z } from "zod";

export type DirectEnvironment = "live";

const BASE_URL = "https://api.mexc.com";
const RECV_WINDOW = "10000";

export type MEXCCredentials = {
  apiKey: string;
  apiSecret: string;
  environment: DirectEnvironment;
};

export class MEXCError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly mexcCode?: number
  ) {
    super(message);
    this.name = "MEXCError";
  }
}

/** MEXC Futures: HMAC-SHA256(accessKey + timestamp + parameter string). */
export function mexcSignature(
  secret: string,
  timestamp: string,
  accessKey: string,
  parameterString: string
) {
  return createHmac("sha256", secret)
    .update(`${accessKey}${timestamp}${parameterString}`)
    .digest("hex");
}

function toNumber(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : NaN;
}

export function roundToStep(value: number, step: number) {
  if (!Number.isFinite(value) || !Number.isFinite(step) || step <= 0)
    return NaN;
  const decimals = decimalsForStep(step);
  return Number((Math.floor(value / step + 1e-9) * step).toFixed(decimals));
}

export function decimalsForStep(step: number) {
  const text = String(step);
  if (!Number.isFinite(step) || step <= 0) return 0;
  if (text.includes("e-")) return Number(text.split("e-")[1]);
  return Math.max(0, (text.split(".")[1] ?? "").length);
}

const envelope = z.object({
  success: z.boolean(),
  code: z.number().int(),
  data: z.unknown().nullable().optional(),
  message: z.string().optional(),
});

function sortedQuery(query: Record<string, string>) {
  return Object.entries(query)
    .filter(([, value]) => value !== null && value !== undefined)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
}

async function send(
  method: "GET" | "POST",
  path: string,
  query: Record<string, string> = {},
  body?: Record<string, unknown>,
  credentials?: MEXCCredentials
): Promise<unknown> {
  const queryString = sortedQuery(query);
  const bodyString = body ? JSON.stringify(body) : "";
  const parameterString = body ? bodyString : queryString;
  const url = `${BASE_URL}${path}${queryString ? `?${queryString}` : ""}`;
  const headers: Record<string, string> = {
    Accept: "application/json",
    Language: "English",
  };
  if (body) {
    headers["Content-Type"] = "application/json";
  }
  if (credentials) {
    const timestamp = Date.now().toString();
    headers.ApiKey = credentials.apiKey;
    headers["Request-Time"] = timestamp;
    headers["Recv-Window"] = RECV_WINDOW;
    headers.Signature = mexcSignature(
      credentials.apiSecret,
      timestamp,
      credentials.apiKey,
      parameterString
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(url, {
      method,
      headers,
      body: body ? bodyString : undefined,
      signal: controller.signal,
    });
    if (!response.ok) {
      // Surface MEXC's own error code/message so auth/permission/parameter
      // failures are diagnosable instead of a bare HTTP status string.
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

export type DirectInstrument = {
  symbol: string;
  assetClass: "xau" | "btc";
  status: string;
  tickSize: number;
  contractSize: number;
  takerFeeRate: number;
  qtyStep: number;
  minQty: number;
  maxQty: number;
  bid: number | null;
  ask: number | null;
  last: number | null;
  mark: number | null;
};

const SYMBOLS: Record<string, "xau" | "btc"> = {
  XAUT_USDT: "xau",
  PAXG_USDT: "xau",
  BTC_USDT: "btc",
};
const SYMBOL_ALIASES: Record<string, string> = {
  XAUTUSDT: "XAUT_USDT",
  PAXGUSDT: "PAXG_USDT",
  BTCUSDT: "BTC_USDT",
};
export const SUPPORTED_DIRECT_SYMBOLS = Object.keys(SYMBOLS);

export function normalizeMexcSymbol(symbol: string) {
  return SYMBOL_ALIASES[symbol] ?? symbol;
}

const detailSchema = z.object({
  symbol: z.string(),
  state: z.union([z.string(), z.number()]),
  contractSize: z.union([z.string(), z.number()]),
  priceUnit: z.union([z.string(), z.number()]),
  volUnit: z.union([z.string(), z.number()]),
  takerFeeRate: z.union([z.string(), z.number()]),
  apiAllowed: z.boolean(),
  minVol: z.union([z.string(), z.number()]),
  maxVol: z.union([z.string(), z.number()]),
});
const tickerSchema = z.object({
  bid1: z.union([z.string(), z.number()]).optional(),
  ask1: z.union([z.string(), z.number()]).optional(),
  lastPrice: z.union([z.string(), z.number()]).optional(),
  fairPrice: z.union([z.string(), z.number()]).optional(),
});

const INSTRUMENT_CACHE_MS = 6_000;
const INSTRUMENT_STALE_MS = 60_000;
let instrumentCache: { at: number; value: DirectInstrument[] } | null = null;
let instrumentInflight: Promise<DirectInstrument[]> | null = null;

async function loadDirectInstruments(): Promise<DirectInstrument[]> {
  const details = await send("GET", "/api/v1/contract/detail");
  const list = z.array(z.unknown()).safeParse(details);
  if (!list.success)
    throw new MEXCError(
      "Data contract MEXC tidak valid.",
      "MEXC_INVALID_INSTRUMENTS"
    );
  const supported = list.data.filter(item => {
    const parsed = detailSchema.safeParse(item);
    return parsed.success && parsed.data.symbol in SYMBOLS;
  });
  // The detail endpoint is limited to 1 request / 5 s. Ticker lookups are
  // independent, so run them together instead of serially.
  return Promise.all(
    supported.map(async raw => {
      const item = detailSchema.parse(raw);
      let ticker: unknown;
      try {
        ticker = await send("GET", "/api/v1/contract/ticker", {
          symbol: item.symbol,
        });
      } catch {
        ticker = null;
      }
      const price = tickerSchema.safeParse(ticker);
      return {
        symbol: item.symbol,
        assetClass: SYMBOLS[item.symbol],
        status:
          !item.apiAllowed
            ? "API_DISABLED"
            : String(item.state).toLowerCase() === "0" ||
                String(item.state).toLowerCase() === "enabled"
              ? "Trading"
              : String(item.state),
        tickSize: toNumber(item.priceUnit),
        contractSize: toNumber(item.contractSize),
        takerFeeRate: toNumber(item.takerFeeRate),
        qtyStep: toNumber(item.volUnit),
        minQty: toNumber(item.minVol),
        maxQty: toNumber(item.maxVol),
        bid: price.success ? toNumber(price.data.bid1) : null,
        ask: price.success ? toNumber(price.data.ask1) : null,
        last: price.success ? toNumber(price.data.lastPrice) : null,
        mark: price.success ? toNumber(price.data.fairPrice) : null,
      };
    })
  );
}

export async function getDirectInstruments(): Promise<DirectInstrument[]> {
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
    // A short provider outage should not blank the market table or block a
    // spread check when a recent snapshot is still usable.
    if (
      instrumentCache &&
      Date.now() - instrumentCache.at < INSTRUMENT_STALE_MS
    ) {
      return instrumentCache.value;
    }
    throw error;
  } finally {
    instrumentInflight = null;
  }
}

const INTERVAL: Record<string, string> = {
  "1m": "Min1",
  "5m": "Min5",
  "15m": "Min15",
  "1h": "Min60",
};
export type DirectCandle = {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
};

export async function getDirectCandles(
  symbol: string,
  timeframe: "1m" | "5m" | "15m" | "1h",
  limit = 240
): Promise<DirectCandle[]> {
  const result = await send(
    "GET",
    `/api/v1/contract/kline/${normalizeMexcSymbol(symbol)}`,
    {
      interval: INTERVAL[timeframe] ?? "Min5",
      // Anchor the window explicitly: without start/end MEXC returns the 2000
      // bars closest to now, but pinning `end` keeps that guarantee obvious
      // and stable if the default window ever changes.
      end: String(Math.floor(Date.now() / 1000)),
    }
  );
  const object = z
    .object({
      time: z.array(z.number()),
      open: z.array(z.union([z.string(), z.number()])),
      high: z.array(z.union([z.string(), z.number()])),
      low: z.array(z.union([z.string(), z.number()])),
      close: z.array(z.union([z.string(), z.number()])),
      vol: z.array(z.union([z.string(), z.number()])),
    })
    .safeParse(result);
  if (!object.success)
    throw new MEXCError(
      "Data candle MEXC tidak valid.",
      "MEXC_INVALID_CANDLES"
    );
  return object.data.time
    .map((time, i) => ({
      t: time * (time < 10_000_000_000 ? 1000 : 1),
      o: toNumber(object.data.open[i]),
      h: toNumber(object.data.high[i]),
      l: toNumber(object.data.low[i]),
      c: toNumber(object.data.close[i]),
      v: toNumber(object.data.vol[i]),
    }))
    .filter(row => [row.t, row.o, row.h, row.l, row.c].every(Number.isFinite))
    .slice(-Math.min(1000, Math.max(3, limit)))
    .sort((a, b) => a.t - b.t);
}

export type DirectAccount = {
  environment: DirectEnvironment;
  equity: number;
  walletBalance: number;
  availableBalance: number;
  usdt: number;
};
export async function getDirectAccount(
  credentials: MEXCCredentials
): Promise<DirectAccount> {
  const result = await send(
    "GET",
    "/api/v1/private/account/assets",
    { currency: "USDT" },
    undefined,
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
    usdt: wallet,
  };
}

export type DirectPosition = {
  symbol: string;
  side: "buy" | "sell";
  size: number;
  entryPrice: number;
  markPrice: number;
  unrealisedPnl: number;
  stopLoss: number | null;
  takeProfit: number | null;
};

export function parseDirectPositions(result: unknown): DirectPosition[] {
  const parsed = z.array(z.record(z.string(), z.unknown())).safeParse(result);
  if (!parsed.success)
    throw new MEXCError(
      "Data posisi MEXC tidak valid.",
      "MEXC_INVALID_POSITIONS"
    );
  return parsed.data
    .map(row => {
      const positionType = Number(row.positionType);
      // MEXC returns `unRealizedPnl` (capital R) on open positions; keep the
      // documented/legacy spellings as fallbacks so P/L never silently becomes
      // NaN after an API field rename.
      const pnl =
        row.unRealizedPnl ??
        row.unrealizedPnl ??
        row.unrealisedPnl ??
        row.unrealisedProfit;
      return {
        symbol: String(row.symbol),
        side: positionType === 2 ? ("sell" as const) : ("buy" as const),
        size: toNumber(row.holdVol),
        entryPrice: toNumber(row.openAvgPrice),
        markPrice: toNumber(row.fairPrice ?? row.markPrice),
        unrealisedPnl: toNumber(pnl),
        stopLoss: toNumber(row.stopLossPrice) || null,
        takeProfit: toNumber(row.takeProfitPrice) || null,
      };
    })
    .filter(row => row.size > 0);
}

export async function getDirectPositions(
  credentials: MEXCCredentials,
  symbol?: string
): Promise<DirectPosition[]> {
  const result = await send(
    "GET",
    "/api/v1/private/position/open_positions",
    symbol ? { symbol: normalizeMexcSymbol(symbol) } : {},
    undefined,
    credentials
  );
  return parseDirectPositions(result);
}

export type DirectOrderInput = {
  symbol: string;
  side: "buy" | "sell";
  qty: number;
  stopLoss: number | null;
  takeProfit: number | null;
  orderLinkId: string;
  reduceOnly?: boolean;
};
export type DirectOrderResult = {
  orderId: string;
  orderLinkId: string;
  symbol: string;
  side: "buy" | "sell";
  qty: number;
};

/**
 * MEXC side codes: 1 open long, 2 close short, 3 open short, 4 close long.
 * A reduce-only buy closes a short; a reduce-only sell closes a long.
 */
export function mexcOrderSide(
  side: "buy" | "sell",
  reduceOnly = false
): 1 | 2 | 3 | 4 {
  if (reduceOnly) return side === "buy" ? 2 : 4;
  return side === "buy" ? 1 : 3;
}

export async function placeDirectOrder(
  credentials: MEXCCredentials,
  order: DirectOrderInput
): Promise<DirectOrderResult> {
  const mexcSymbol = normalizeMexcSymbol(order.symbol);
  const body: Record<string, unknown> = {
    symbol: mexcSymbol,
    price: 0,
    vol: String(order.qty),
    side: mexcOrderSide(order.side, order.reduceOnly),
    type: 5,
    openType: 2,
    externalOid: order.orderLinkId,
    positionMode: 2,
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
  const parsed = z
    .object({ orderId: z.union([z.string(), z.number()]) })
    .safeParse(result);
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
    qty: order.qty,
  };
}
