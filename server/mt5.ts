import { z } from "zod";
import { ENV } from "./_core/env";

export const mt5ModeSchema = z.enum(["demo", "live"]);
export type Mt5Mode = z.infer<typeof mt5ModeSchema>;

const bridgeStatusSchema = z.object({
  connected: z.boolean(),
  mode: mt5ModeSchema,
  server: z.string().max(160).nullable().optional(),
  accountLogin: z.string().max(64).nullable().optional(),
  tradeAllowed: z.boolean().default(false),
  lastTickAt: z.number().finite().nullable().optional(),
});
const symbolSchema = z.object({
  symbol: z.string().min(1).max(64),
  assetClass: z.enum(["xau", "btc"]),
  description: z.string().max(200).optional(),
  digits: z.number().int().min(0).max(10),
  volumeMin: z.number().finite().positive(),
  volumeMax: z.number().finite().positive(),
  volumeStep: z.number().finite().positive(),
  contractSize: z.number().finite().positive().optional(),
  tickSize: z.number().finite().positive(),
  bid: z.number().finite().positive().nullable(),
  ask: z.number().finite().positive().nullable(),
  tradeAllowed: z.boolean(),
});
const accountSchema = z.object({
  mode: mt5ModeSchema,
  login: z.string().max(64),
  server: z.string().max(160),
  currency: z.string().max(16),
  balance: z.number().finite(),
  equity: z.number().finite(),
  margin: z.number().finite().nonnegative(),
  freeMargin: z.number().finite(),
  leverage: z.number().int().positive(),
  tradeAllowed: z.boolean(),
});
const positionSchema = z.object({
  ticket: z.string().max(80),
  symbol: z.string().min(1).max(64),
  side: z.enum(["buy", "sell"]),
  volume: z.number().finite().positive(),
  priceOpen: z.number().finite().positive(),
  priceCurrent: z.number().finite().positive(),
  sl: z.number().finite().positive().nullable(),
  tp: z.number().finite().positive().nullable(),
  profit: z.number().finite(),
  openedAt: z.number().finite(),
});
const brokerCandleSchema = z.object({
  t: z.number().finite(),
  o: z.number().finite().positive(),
  h: z.number().finite().positive(),
  l: z.number().finite().positive(),
  c: z.number().finite().positive(),
  v: z.number().finite().nonnegative(),
});
const orderSchema = z.object({
  orderId: z.string().min(1).max(100),
  status: z.enum([
    "accepted",
    "filled",
    "partially_filled",
    "rejected",
    "pending",
  ]),
  symbol: z.string().min(1).max(64),
  mode: mt5ModeSchema,
  side: z.enum(["buy", "sell"]),
  volume: z.number().finite().positive(),
  price: z.number().finite().positive().nullable(),
  message: z.string().max(500).optional(),
});

export type Mt5Status = z.infer<typeof bridgeStatusSchema>;
export type Mt5Symbol = z.infer<typeof symbolSchema>;
export type Mt5Account = z.infer<typeof accountSchema>;
export type Mt5Position = z.infer<typeof positionSchema>;
export type Mt5Candle = z.infer<typeof brokerCandleSchema>;
export type Mt5Order = z.infer<typeof orderSchema>;

export type PlaceMt5Order = {
  mode: Mt5Mode;
  symbol: string;
  side: "buy" | "sell";
  volume: number;
  sl: number | null;
  tp: number | null;
  clientOrderId: string;
  liveConfirmation?: string;
};

type ConfirmationPayload = Omit<
  PlaceMt5Order,
  "liveConfirmation" | "clientOrderId"
>;
const liveConfirmations = new Map<
  string,
  { userId: string; payload: ConfirmationPayload; expiresAt: number }
>();

class Mt5BridgeError extends Error {
  constructor(
    message: string,
    readonly code = "MT5_BRIDGE_ERROR"
  ) {
    super(message);
    this.name = "Mt5BridgeError";
  }
}

async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  init?: RequestInit
): Promise<T> {
  if (!ENV.mt5BridgeUrl || !ENV.mt5BridgeToken) {
    throw new Mt5BridgeError(
      "MT5 bridge belum dikonfigurasi.",
      "MT5_NOT_CONFIGURED"
    );
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7_000);
  try {
    const response = await fetch(
      `${ENV.mt5BridgeUrl.replace(/\/$/, "")}${path}`,
      {
        ...init,
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${ENV.mt5BridgeToken}`,
          ...init?.headers,
        },
      }
    );
    if (!response.ok)
      throw new Mt5BridgeError(
        `MT5 bridge menolak request (${response.status}).`,
        `MT5_HTTP_${response.status}`
      );
    const body: unknown = await response.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success)
      throw new Mt5BridgeError(
        "Respons MT5 bridge tidak valid.",
        "MT5_INVALID_RESPONSE"
      );
    return parsed.data;
  } catch (error) {
    if (error instanceof Mt5BridgeError) throw error;
    if (error instanceof DOMException && error.name === "AbortError")
      throw new Mt5BridgeError("MT5 bridge timeout.", "MT5_TIMEOUT");
    throw new Mt5BridgeError(
      "MT5 bridge tidak dapat dihubungi.",
      "MT5_UNAVAILABLE"
    );
  } finally {
    clearTimeout(timer);
  }
}

export function isLiveOrderAllowed(mode: Mt5Mode, confirmation?: string) {
  return (
    mode === "demo" ||
    (typeof confirmation === "string" && confirmation.length >= 32)
  );
}

export function issueLiveConfirmation(
  userId: string,
  payload: ConfirmationPayload
) {
  const token = `${crypto.randomUUID()}${crypto.randomUUID().replaceAll("-", "")}`;
  const expiresAt = Date.now() + 90_000;
  liveConfirmations.set(token, { userId, payload, expiresAt });
  return { token, expiresAt };
}

export function consumeLiveConfirmation(
  userId: string,
  token: string,
  payload: ConfirmationPayload
) {
  const stored = liveConfirmations.get(token);
  liveConfirmations.delete(token);
  return Boolean(
    stored &&
      stored.userId === userId &&
      stored.expiresAt > Date.now() &&
      JSON.stringify(stored.payload) === JSON.stringify(payload)
  );
}

export async function getMt5Status(mode: Mt5Mode) {
  return request(
    `/v1/status?mode=${encodeURIComponent(mode)}`,
    bridgeStatusSchema
  );
}

export async function discoverMt5Symbols() {
  return request(
    "/v1/symbols",
    z.object({ symbols: z.array(symbolSchema).max(2_000) })
  ).then(result => result.symbols);
}

export async function getMt5Account(mode: Mt5Mode) {
  return request(`/v1/account?mode=${encodeURIComponent(mode)}`, accountSchema);
}

export async function getMt5Positions(mode: Mt5Mode) {
  return request(
    `/v1/positions?mode=${encodeURIComponent(mode)}`,
    z.object({ positions: z.array(positionSchema).max(500) })
  ).then(result => result.positions);
}

export async function getMt5Candles(
  mode: Mt5Mode,
  symbol: string,
  timeframe: "1m" | "5m" | "15m" | "1h",
  limit = 240
) {
  return request(
    `/v1/candles?mode=${encodeURIComponent(mode)}&symbol=${encodeURIComponent(symbol)}&timeframe=${timeframe}&limit=${limit}`,
    z.object({
      candles: z.array(brokerCandleSchema).min(3).max(2_000),
      serverTime: z.number().finite(),
    })
  );
}

export async function getMt5Quote(mode: Mt5Mode, symbol: string) {
  return request(
    `/v1/quote?mode=${encodeURIComponent(mode)}&symbol=${encodeURIComponent(symbol)}`,
    z.object({
      symbol: z.string().min(1).max(64),
      bid: z.number().finite().positive(),
      ask: z.number().finite().positive(),
      tickTime: z.number().finite(),
      tradeAllowed: z.boolean(),
    })
  );
}

export async function placeMt5Order(order: PlaceMt5Order) {
  if (!isLiveOrderAllowed(order.mode, order.liveConfirmation)) {
    throw new Mt5BridgeError(
      "Order live memerlukan konfirmasi server yang valid.",
      "LIVE_CONFIRMATION_REQUIRED"
    );
  }
  if (
    !Number.isFinite(order.volume) ||
    order.volume <= 0 ||
    !order.symbol ||
    !order.clientOrderId
  ) {
    throw new Mt5BridgeError(
      "Parameter order MT5 tidak valid.",
      "MT5_INVALID_ORDER"
    );
  }
  return request("/v1/orders", orderSchema, {
    method: "POST",
    body: JSON.stringify(order),
  });
}

export async function closeMt5Position(
  mode: Mt5Mode,
  ticket: string,
  volume: number,
  liveConfirmation?: string
) {
  if (!isLiveOrderAllowed(mode, liveConfirmation)) {
    throw new Mt5BridgeError(
      "Close posisi live memerlukan konfirmasi server yang valid.",
      "LIVE_CONFIRMATION_REQUIRED"
    );
  }
  return request("/v1/positions/close", orderSchema, {
    method: "POST",
    body: JSON.stringify({ mode, ticket, volume }),
  });
}

export { Mt5BridgeError };
