import { createHash, randomUUID } from "node:crypto";
import { ENV } from "../_core/env";
import {
  buildStrategySignals,
  type BacktestConfig,
  type StrategySignal,
  type Timeframe,
} from "../../client/src/lib/engine";
import {
  getDirectAccount,
  getDirectCandles,
  getDirectInstruments,
  getDirectPositions,
  normalizeMexcSymbol,
  placeDirectOrder,
  roundToStep,
  type DirectEnvironment,
  type DirectInstrument,
} from "./mexc";
import {
  deleteExchangeAccount,
  DirectStoreError,
  claimAutoConfig,
  getAutoConfig,
  getExchangeAccount,
  listAutoConfigs,
  listDirectOrderLogs,
  listExchangeAccounts,
  listRunningAutoConfigs,
  logDirectOrder,
  releaseAutoConfig,
  saveExchangeAccount,
  updateAutoConfig,
  upsertAutoConfig,
} from "./store";
import { directAutoConfigs, type DirectAutoConfig } from "../../drizzle/schema";

export class DirectTradeError extends Error {
  constructor(
    message: string,
    readonly code: string
  ) {
    super(message);
    this.name = "DirectTradeError";
  }
}

export function assertEnvironmentAllowed(environment: DirectEnvironment) {
  if (environment === "live" && !ENV.directLiveEnabled) {
    throw new DirectTradeError(
      "Trading Live direct dinonaktifkan. Aktifkan DIRECT_LIVE_ENABLED=true hanya setelah uji Demo stabil.",
      "LIVE_DISABLED"
    );
  }
}

function credentialsOf(
  account: Awaited<ReturnType<typeof getExchangeAccount>>
) {
  if (!account) {
    throw new DirectTradeError(
      "Akun exchange belum terhubung. Simpan API key MEXC terlebih dahulu.",
      "ACCOUNT_NOT_CONNECTED"
    );
  }
  return {
    apiKey: account.apiKey,
    apiSecret: account.apiSecret,
    environment: account.environment,
  };
}

export async function connectExchange(input: {
  userId: string;
  environment: DirectEnvironment;
  label: string;
  apiKey: string;
  apiSecret: string;
}) {
  const credentials = {
    apiKey: input.apiKey.trim(),
    apiSecret: input.apiSecret.trim(),
    environment: input.environment,
  };
  if (credentials.apiKey.length < 8 || credentials.apiSecret.length < 8) {
    throw new DirectTradeError(
      "API key/secret terlalu pendek.",
      "INVALID_CREDENTIALS"
    );
  }
  // Validate before persisting: a wrong key must never be stored.
  const account = await getDirectAccount(credentials);
  await saveExchangeAccount({
    userId: input.userId,
    exchange: "mexc",
    environment: input.environment,
    label: input.label,
    apiKey: credentials.apiKey,
    apiSecret: credentials.apiSecret,
  });
  return {
    environment: input.environment,
    label: input.label,
    equity: account.equity,
    availableBalance: account.availableBalance,
  };
}

export async function disconnectExchange(
  userId: string,
  environment: DirectEnvironment
) {
  await deleteExchangeAccount(userId, environment);
  return { ok: true };
}

export async function getDirectOverview(
  userId: string,
  environment: DirectEnvironment
) {
  const [accounts, account] = await Promise.all([
    listExchangeAccounts(userId),
    getExchangeAccount(userId, environment).catch(() => null),
  ]);
  if (!account) {
    return {
      connected: false as const,
      environment,
      liveEnabled: ENV.directLiveEnabled,
      accounts,
    };
  }
  const credentials = credentialsOf(account);
  const [balance, positions] = await Promise.all([
    getDirectAccount(credentials),
    getDirectPositions(credentials),
  ]);
  return {
    connected: true as const,
    environment,
    liveEnabled: ENV.directLiveEnabled,
    label: account.label,
    keyFingerprint: account.keyFingerprint,
    accounts,
    balance,
    positions,
  };
}

export async function getDirectMarket(environment: DirectEnvironment) {
  return getDirectInstruments(environment);
}

/* ----------------------------- order safety ------------------------------- */

type ValidatableOrder = {
  side: "buy" | "sell";
  qty: number;
  stopLoss: number | null;
  takeProfit: number | null;
};

export function validateOrderShape(
  instrument: DirectInstrument,
  order: ValidatableOrder
) {
  const { qty, side, stopLoss, takeProfit } = order;
  if (
    instrument.status !== "Trading" ||
    !Number.isFinite(instrument.tickSize) ||
    instrument.tickSize <= 0 ||
    !Number.isFinite(instrument.qtyStep) ||
    instrument.qtyStep <= 0 ||
    !Number.isFinite(instrument.minQty) ||
    !Number.isFinite(instrument.maxQty) ||
    instrument.minQty <= 0 ||
    instrument.maxQty < instrument.minQty
  ) {
    throw new DirectTradeError(
      "Instrumen exchange tidak sedang tradeable.",
      "INSTRUMENT_NOT_TRADEABLE"
    );
  }
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new DirectTradeError("Quantity tidak valid.", "INVALID_QTY");
  }
  const rounded = roundToStep(qty, instrument.qtyStep);
  if (
    !Number.isFinite(rounded) ||
    rounded < instrument.minQty ||
    rounded > instrument.maxQty
  ) {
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
  if (
    takeProfit !== null &&
    (!Number.isFinite(takeProfit) || takeProfit <= 0)
  ) {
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
  const notional = rounded * reference;
  if (notional > ENV.directMaxNotionalUsdt) {
    throw new DirectTradeError(
      `Notional ${notional.toFixed(2)} USDT melebihi batas ${ENV.directMaxNotionalUsdt} USDT.`,
      "NOTIONAL_LIMIT"
    );
  }
  return { qty: rounded, notional, reference };
}

export async function getOrderLogs(userId: string) {
  return listDirectOrderLogs(userId);
}

/* ------------------------------- auto-trade ------------------------------- */

export type AutoTradeStartInput = {
  userId: string;
  environment: DirectEnvironment;
  symbol: string;
  timeframe: Timeframe;
  strategy: BacktestConfig;
  maxSpread: number;
  maxPositions: number;
  dailyLossPct: number;
  riskPct: number;
  candleLimit?: number;
};

export async function startAutoTrade(input: AutoTradeStartInput) {
  assertEnvironmentAllowed(input.environment);
  if (input.environment === "live") {
    const account = await getExchangeAccount(input.userId, input.environment);
    credentialsOf(account);
  }
  const symbol = normalizeMexcSymbol(input.symbol);
  const configKey = `${input.userId}:mexc:${input.environment}:${symbol}:${input.timeframe}`;
  const id = `direct_${createHash("sha256").update(configKey).digest("hex")}`;
  await upsertAutoConfig({
    id,
    userId: input.userId,
    exchange: "mexc",
    environment: input.environment,
    symbol,
    timeframe: input.timeframe,
    strategy: input.strategy.strategy,
    params: JSON.stringify(input.strategy.params),
    bars: Math.min(1_000, Math.max(60, input.strategy.bars)),
    balance: input.strategy.balance,
    spread: input.strategy.spread,
    commissionPerLot: input.strategy.commissionPerLot,
    maxSpread: input.maxSpread,
    maxPositions: input.maxPositions,
    dailyLossPct: input.dailyLossPct,
    riskPct: input.riskPct,
    state: "running",
    lastReason: "menunggu tick pertama",
  });
  return getAutoConfig(id);
}

export async function stopAutoTrade(userId: string, id: string) {
  const config = await getAutoConfig(id);
  if (!config || config.userId !== userId) {
    throw new DirectTradeError(
      "Konfigurasi auto-trade tidak ditemukan.",
      "NOT_FOUND"
    );
  }
  await updateAutoConfig(id, {
    state: "stopped",
    lastReason: "dihentikan oleh user",
  });
  return { ok: true };
}

export async function getAutoTradeStatus(userId: string) {
  return listAutoConfigs(userId);
}

function configToBacktest(config: DirectAutoConfig): BacktestConfig {
  return {
    strategy: config.strategy as BacktestConfig["strategy"],
    params: JSON.parse(config.params) as BacktestConfig["params"],
    interval: config.timeframe as Timeframe,
    bars: config.bars,
    balance: config.balance,
    spread: config.spread,
    commissionPerLot: config.commissionPerLot,
  };
}

function signalQty(
  equity: number,
  riskPct: number,
  signal: StrategySignal,
  instrument: DirectInstrument
) {
  const stopDistance = Math.abs(signal.ref - signal.stop);
  if (!Number.isFinite(stopDistance) || stopDistance <= 0) return null;
  const riskCash = (equity * riskPct) / 100;
  if (!Number.isFinite(riskCash) || riskCash <= 0) return null;
  const raw = riskCash / stopDistance;
  const clamped = Math.min(instrument.maxQty, Math.max(instrument.minQty, raw));
  const qty = roundToStep(clamped, instrument.qtyStep);
  if (!Number.isFinite(qty) || qty < instrument.minQty) return null;
  const price = instrument.ask ?? instrument.mark ?? 0;
  if (price > 0 && qty * price > ENV.directMaxNotionalUsdt) return null;
  return qty;
}

async function tickOne(config: DirectAutoConfig) {
  const patch: Partial<typeof directAutoConfigs.$inferInsert> = {
    lastTickAt: Date.now(),
    lastError: null,
  };
  try {
    if (config.environment === "live" && !ENV.directLiveEnabled) {
      patch.lastReason = "Live direct dinonaktifkan server";
      return patch;
    }
    const paper = config.environment === "demo";
    const account = paper
      ? null
      : await getExchangeAccount(
          config.userId,
          config.environment as DirectEnvironment
        );
    const credentials = paper ? null : credentialsOf(account);
    const timeframe = config.timeframe as Timeframe;

    const candles = await getDirectCandles(
      paper ? "demo" : credentials!.environment,
      config.symbol,
      timeframe,
      config.bars
    );
    if (candles.length < 5) {
      patch.lastReason = "belum cukup candle";
      return patch;
    }
    const closed = candles.slice(0, -1);
    const barTime = closed[closed.length - 1].t;
    if (
      config.lastProcessedBar !== null &&
      barTime <= config.lastProcessedBar
    ) {
      patch.lastReason = "menunggu candle tertutup berikutnya";
      return patch;
    }

    const signals = buildStrategySignals(closed, configToBacktest(config));
    const signal = signals[signals.length - 1];
    if (!signal) {
      patch.lastReason = "tidak ada signal";
      return patch;
    }

    const instruments = await getDirectInstruments(
      paper ? "demo" : credentials!.environment
    );
    const instrument = instruments.find(
      item => item.symbol === normalizeMexcSymbol(config.symbol)
    );
    if (!instrument) {
      patch.lastReason = "instrumen tidak tersedia";
      return patch;
    }
    const bid = instrument.bid;
    const ask = instrument.ask;
    if (
      bid === null ||
      ask === null ||
      !Number.isFinite(bid) ||
      !Number.isFinite(ask)
    ) {
      patch.lastReason = "quote tidak tersedia";
      return patch;
    }
    if (ask - bid > config.maxSpread) {
      patch.lastReason = "spread melebihi batas";
      return patch;
    }

    const [balance, positions] = paper
      ? ([{ equity: config.balance }, []] as const)
      : await Promise.all([
          getDirectAccount(credentials!),
          getDirectPositions(credentials!, config.symbol),
        ]);
    const dayKey = new Date().toISOString().slice(0, 10);
    let dayStartEquity = config.dayStartEquity;
    if (config.dayKey !== dayKey || dayStartEquity === null) {
      dayStartEquity = balance.equity;
      patch.dayKey = dayKey;
      patch.dayStartEquity = dayStartEquity;
    }
    if (
      config.dailyLossPct > 0 &&
      balance.equity <= dayStartEquity * (1 - config.dailyLossPct / 100)
    ) {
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
      takeProfit: signal.target,
    });
    const orderLinkId = `xauterm_auto_${config.id.slice(-18)}_${barTime}`.slice(
      0,
      36
    );
    const result = paper
      ? { orderId: orderLinkId }
      : await placeDirectOrder(credentials!, {
          symbol: config.symbol,
          side: signal.side,
          qty: validated.qty,
          stopLoss: signal.stop,
          takeProfit: signal.target,
          orderLinkId,
        });
    // Advance the deterministic bar cursor immediately after the broker
    // response. Audit logging must not cause the same order to be submitted
    // again on the next tick.
    patch.lastProcessedBar = barTime;
    patch.orderCount = config.orderCount + 1;
    patch.lastOrderAt = Date.now();
    await logDirectOrder({
      userId: config.userId,
      configId: config.id,
      environment: config.environment,
      symbol: config.symbol,
      side: signal.side,
      qty: validated.qty,
      stopLoss: signal.stop,
      takeProfit: signal.target,
      exchangeOrderId: result.orderId,
      status: paper ? "paper" : "submitted",
      message: paper
        ? "paper trade; tidak ada order dikirim ke MEXC"
        : "auto-trade",
    });
    patch.lastReason = paper
      ? `paper ${signal.side} ${qty} dicatat; tidak dikirim ke MEXC`
      : `order ${signal.side} ${qty} dikirim`;
    return patch;
  } catch (error) {
    patch.lastError =
      error instanceof Error ? error.message.slice(0, 500) : "auto-trade gagal";
    patch.lastReason = "error; dicoba pada tick berikutnya";
    return patch;
  }
}

export async function tickAutoTrade(options?: {
  configId?: string;
  userId?: string;
}) {
  let configs: DirectAutoConfig[];
  if (options?.configId) {
    const config = await getAutoConfig(options.configId);
    configs = config ? [config] : [];
  } else {
    configs = await listRunningAutoConfigs();
  }
  if (options?.userId) {
    configs = configs.filter(config => config.userId === options.userId);
  }
  const results: { id: string; reason?: string; error?: string }[] = [];
  for (const config of configs) {
    const leaseToken = randomUUID();
    const claimed = await claimAutoConfig(
      config.id,
      leaseToken,
      Date.now() + 180_000
    );
    if (!claimed) {
      results.push({
        id: config.id,
        reason: "tick sedang diproses worker lain",
      });
      continue;
    }
    try {
      const patch = await tickOne(config);
      await updateAutoConfig(config.id, patch);
      results.push({
        id: config.id,
        reason:
          typeof patch.lastReason === "string" ? patch.lastReason : undefined,
        error:
          typeof patch.lastError === "string" ? patch.lastError : undefined,
      });
    } finally {
      // Release only our lease. A late worker must not clear a newer lease.
      await releaseAutoConfig(config.id, leaseToken);
    }
  }
  return { processed: results.length, results };
}

export { DirectStoreError };
