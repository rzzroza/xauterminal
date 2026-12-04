import { createHmac } from "node:crypto";
import { z } from "zod";

export const DIRECT_ENVIRONMENTS = ["demo", "live"] as const;
export type DirectEnvironment = (typeof DIRECT_ENVIRONMENTS)[number];

const BASE_URL: Record<DirectEnvironment, string> = {
  demo: "https://api-demo.bybit.com",
  live: "https://api.bybit.com",
};
const RECV_WINDOW = "5000";

export type BybitCredentials = {
  apiKey: string;
  apiSecret: string;
  environment: DirectEnvironment;
};

export class BybitError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly retCode?: number
  ) {
    super(message);
    this.name = "BybitError";
  }
}

export function bybitSignature(
  secret: string,
  timestamp: string,
  apiKey: string,
  recvWindow: string,
  payload: string
) {
  return createHmac("sha256", secret)
    .update(`${timestamp}${apiKey}${recvWindow}${payload}`)
    .digest("hex");
}

function toNumber(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : NaN;
}

export function roundToStep(value: number, step: number) {
  if (!Number.isFinite(value) || !Number.isFinite(step) || step <= 0) return NaN;
  const decimals = Math.max(0, (String(step).split(".")[1] ?? "").length);
  return Number((Math.floor(value / step + 1e-9) * step).toFixed(decimals));
}

export function decimalsForStep(step: number) {
  return Math.max(0, (String(step).split(".")[1] ?? "").length);
}

const envelope = z.object({
  retCode: z.number().int(),
  retMsg: z.string(),
  result: z.unknown().optional(),
});

async function send(
  baseUrl: string,
  method: "GET" | "POST",
  path: string,
  query: Record<string, string> = {},
  body?: Record<string, unknown>,
  credentials?: BybitCredentials
): Promise<unknown> {
  const search = new URLSearchParams(query).toString();
  const payload = body ? JSON.stringify(body) : search;
  const url = `${baseUrl}${path}${search ? `?${search}` : ""}`;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body) headers["Content-Type"] = "application/json";
  if (credentials) {
    const timestamp = Date.now().toString();
    headers["X-BAPI-API-KEY"] = credentials.apiKey;
    headers["X-BAPI-TIMESTAMP"] = timestamp;
    headers["X-BAPI-RECV-WINDOW"] = RECV_WINDOW;
    headers["X-BAPI-SIGN"] = bybitSignature(
      credentials.apiSecret,
      timestamp,
      credentials.apiKey,
      RECV_WINDOW,
      payload
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(url, {
      method,
      headers,
      body: body ? payload : undefined,
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new BybitError(
        `Bybit menolak request (HTTP ${response.status}).`,
        `BYBIT_HTTP_${response.status}`
      );
    }
    const parsed = envelope.safeParse(await response.json());
    if (!parsed.success) {
      throw new BybitError("Respons Bybit tidak valid.", "BYBIT_INVALID_RESPONSE");
    }
    if (parsed.data.retCode !== 0) {
      throw new BybitError(
        `Bybit: ${parsed.data.retMsg}`,
        "BYBIT_REJECTED",
        parsed.data.retCode
      );
    }
    return parsed.data.result;
  } catch (error) {
    if (error instanceof BybitError) throw error;
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new BybitError("Bybit timeout.", "BYBIT_TIMEOUT");
    }
    throw new BybitError("Bybit tidak dapat dihubungi.", "BYBIT_UNAVAILABLE");
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------ market data ------------------------------ */

const instrumentSchema = z.object({
  symbol: z.string(),
  status: z.string(),
  priceFilter: z.object({ tickSize: z.string() }),
  lotSizeFilter: z.object({
    qtyStep: z.string(),
    minOrderQty: z.string(),
    maxOrderQty: z.string(),
  }),
});

export type DirectInstrument = {
  symbol: string;
  assetClass: "xau" | "btc";
  status: string;
  tickSize: number;
  qtyStep: number;
  minQty: number;
  maxQty: number;
  bid: number | null;
  ask: number | null;
  last: number | null;
  mark: number | null;
};

const ASSET_CLASS: Record<string, "xau" | "btc"> = {
  XAUTUSDT: "xau",
  PAXGUSDT: "xau",
  BTCUSDT: "btc",
};

export const SUPPORTED_DIRECT_SYMBOLS = Object.keys(ASSET_CLASS);

export async function getDirectInstruments(
  environment: DirectEnvironment
): Promise<DirectInstrument[]> {
  const base = BASE_URL[environment];
  const results: DirectInstrument[] = [];
  for (const symbol of SUPPORTED_DIRECT_SYMBOLS) {
    let info: unknown;
    let ticker: unknown;
    try {
      [info, ticker] = await Promise.all([
        send(base, "GET", "/v5/market/instruments-info", { category: "linear", symbol }),
        send(base, "GET", "/v5/market/tickers", { category: "linear", symbol }),
      ]);
    } catch {
      // Discovery is best-effort per symbol. A provider timeout or maintenance
      // response for one market must not hide healthy instruments.
      continue;
    }
    const list = z
      .object({ list: z.array(instrumentSchema) })
      .safeParse(info);
    const tickers = z
      .object({
        list: z.array(
          z.object({
            bid1Price: z.string(),
            ask1Price: z.string(),
            lastPrice: z.string(),
            markPrice: z.string().optional(),
          })
        ),
      })
      .safeParse(ticker);
    const item = list.success ? list.data.list[0] : undefined;
    if (!item) continue;
    const price = tickers.success ? tickers.data.list[0] : undefined;
    results.push({
      symbol: item.symbol,
      assetClass: ASSET_CLASS[item.symbol] ?? "btc",
      status: item.status,
      tickSize: toNumber(item.priceFilter.tickSize),
      qtyStep: toNumber(item.lotSizeFilter.qtyStep),
      minQty: toNumber(item.lotSizeFilter.minOrderQty),
      maxQty: toNumber(item.lotSizeFilter.maxOrderQty),
      bid: price ? toNumber(price.bid1Price) : null,
      ask: price ? toNumber(price.ask1Price) : null,
      last: price ? toNumber(price.lastPrice) : null,
      mark: price && price.markPrice ? toNumber(price.markPrice) : null,
    });
  }
  return results;
}

const INTERVAL: Record<string, string> = { "1m": "1", "5m": "5", "15m": "15", "1h": "60" };

export type DirectCandle = { t: number; o: number; h: number; l: number; c: number; v: number };

export async function getDirectCandles(
  environment: DirectEnvironment,
  symbol: string,
  timeframe: "1m" | "5m" | "15m" | "1h",
  limit = 240
): Promise<DirectCandle[]> {
  const result = await send(BASE_URL[environment], "GET", "/v5/market/kline", {
    category: "linear",
    symbol,
    interval: INTERVAL[timeframe] ?? "5",
    limit: String(Math.min(1_000, Math.max(3, limit))),
  });
  const parsed = z.object({ list: z.array(z.array(z.string())) }).safeParse(result);
  if (!parsed.success) throw new BybitError("Data candle Bybit tidak valid.", "BYBIT_INVALID_CANDLES");
  return parsed.data.list
    .map(row => ({
      t: Number(row[0]),
      o: toNumber(row[1]),
      h: toNumber(row[2]),
      l: toNumber(row[3]),
      c: toNumber(row[4]),
      v: toNumber(row[5]),
    }))
    .filter(row => [row.t, row.o, row.h, row.l, row.c].every(Number.isFinite))
    .sort((a, b) => a.t - b.t);
}

/* ------------------------------ account data ------------------------------ */

const walletSchema = z.object({
  list: z.array(
    z.object({
      totalEquity: z.string(),
      totalWalletBalance: z.string(),
      totalAvailableBalance: z.string(),
      coin: z
        .array(
          z.object({
            coin: z.string(),
            walletBalance: z.string(),
            equity: z.string().optional(),
            unrealisedPnl: z.string().optional(),
          })
        )
        .optional(),
    })
  ),
});

export type DirectAccount = {
  environment: DirectEnvironment;
  equity: number;
  walletBalance: number;
  availableBalance: number;
  usdt: number;
};

export async function getDirectAccount(
  credentials: BybitCredentials
): Promise<DirectAccount> {
  const result = await send(
    BASE_URL[credentials.environment],
    "GET",
    "/v5/account/wallet-balance",
    { accountType: "UNIFIED" },
    undefined,
    credentials
  );
  const parsed = walletSchema.safeParse(result);
  if (!parsed.success || parsed.data.list.length === 0) {
    throw new BybitError("Data akun Bybit tidak valid.", "BYBIT_INVALID_ACCOUNT");
  }
  const wallet = parsed.data.list[0];
  const usdt = wallet.coin?.find(item => item.coin === "USDT");
  return {
    environment: credentials.environment,
    equity: toNumber(wallet.totalEquity),
    walletBalance: toNumber(wallet.totalWalletBalance),
    availableBalance: toNumber(wallet.totalAvailableBalance),
    usdt: usdt ? toNumber(usdt.walletBalance) : 0,
  };
}

const positionSchema = z.object({
  symbol: z.string(),
  side: z.string(),
  size: z.string(),
  avgPrice: z.string(),
  markPrice: z.string(),
  unrealisedPnl: z.string(),
  stopLoss: z.string().optional(),
  takeProfit: z.string().optional(),
  positionIdx: z.number().optional(),
});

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

export async function getDirectPositions(
  credentials: BybitCredentials,
  symbol?: string
): Promise<DirectPosition[]> {
  const result = await send(
    BASE_URL[credentials.environment],
    "GET",
    "/v5/position/list",
    { category: "linear", ...(symbol ? { symbol } : {}) },
    undefined,
    credentials
  );
  const parsed = z.object({ list: z.array(positionSchema) }).safeParse(result);
  if (!parsed.success) throw new BybitError("Data posisi Bybit tidak valid.", "BYBIT_INVALID_POSITIONS");
  return parsed.data.list
    .map(position => ({
      symbol: position.symbol,
      side: position.side.toLowerCase() === "sell" ? ("sell" as const) : ("buy" as const),
      size: toNumber(position.size),
      entryPrice: toNumber(position.avgPrice),
      markPrice: toNumber(position.markPrice),
      unrealisedPnl: toNumber(position.unrealisedPnl),
      stopLoss: position.stopLoss ? toNumber(position.stopLoss) : null,
      takeProfit: position.takeProfit ? toNumber(position.takeProfit) : null,
    }))
    .filter(position => position.size > 0);
}

/* -------------------------------- trading -------------------------------- */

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

export async function placeDirectOrder(
  credentials: BybitCredentials,
  order: DirectOrderInput
): Promise<DirectOrderResult> {
  const body: Record<string, unknown> = {
    category: "linear",
    symbol: order.symbol,
    side: order.side === "buy" ? "Buy" : "Sell",
    orderType: "Market",
    qty: String(order.qty),
    positionIdx: 0,
    orderLinkId: order.orderLinkId,
  };
  if (order.reduceOnly) body.reduceOnly = true;
  if (!order.reduceOnly && order.stopLoss) body.stopLoss = String(order.stopLoss);
  if (!order.reduceOnly && order.takeProfit) body.takeProfit = String(order.takeProfit);

  const result = await send(
    BASE_URL[credentials.environment],
    "POST",
    "/v5/order/create",
    {},
    body,
    credentials
  );
  const parsed = z
    .object({ orderId: z.string(), orderLinkId: z.string().optional() })
    .safeParse(result);
  if (!parsed.success) throw new BybitError("Respons order Bybit tidak valid.", "BYBIT_INVALID_ORDER");
  return {
    orderId: parsed.data.orderId,
    orderLinkId: parsed.data.orderLinkId ?? order.orderLinkId,
    symbol: order.symbol,
    side: order.side,
    qty: order.qty,
  };
}
