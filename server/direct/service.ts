import { createHash, randomUUID } from "node:crypto";
import { ENV } from "../_core/env";
import {
  buildStrategySignals,
  isStrategyId,
  normalizeParams,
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
  completeAutoOrderAttempt,
  markAutoOrderAttemptUnknown,
  prepareAutoOrderAttempt,
  reconcileAutoOrders,
  releaseAutoConfig,
  saveExchangeAccount,
  stopAutoConfig,
  updateClaimedAutoConfig,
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

export function assertLiveAllowed() {
  if (!ENV.directLiveEnabled) {
    throw new DirectTradeError(
      "Trading Live direct masih dinonaktifkan oleh pengaman server.",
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
  label: string;
  apiKey: string;
  apiSecret: string;
}) {
  const credentials = {
    apiKey: input.apiKey.trim(),
    apiSecret: input.apiSecret.trim(),
    environment: "live" as const,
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
    environment: "live",
    label: input.label,
    apiKey: credentials.apiKey,
    apiSecret: credentials.apiSecret,
  });
  return {
    environment: "live" as const,
    label: input.label,
    equity: account.equity,
    availableBalance: account.availableBalance,
  };
}

export async function disconnectExchange(userId: string) {
  await deleteExchangeAccount(userId, "live");
  return { ok: true };
}

export async function getDirectOverview(userId: string) {
  const [accounts, account] = await Promise.all([
    listExchangeAccounts(userId),
    getExchangeAccount(userId, "live").catch(() => null),
  ]);
  if (!account) {
    return {
      connected: false as const,
      environment: "live" as const,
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
    environment: "live" as const,
    liveEnabled: ENV.directLiveEnabled,
    label: account.label,
    keyFingerprint: account.keyFingerprint,
    accounts,
    balance,
    positions,
  };
}

export async function getDirectMarket() {
  return getDirectInstruments();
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
    !Number.isFinite(instrument.contractSize) ||
    instrument.contractSize <= 0 ||
    !Number.isFinite(instrument.takerFeeRate) ||
    instrument.takerFeeRate < 0 ||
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
  const notional = rounded * instrument.contractSize * reference;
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
  assertLiveAllowed();
  if (
    input.timeframe === "1m" &&
    !(
      ENV.autoTradeWorkerEnabled &&
      process.env.AUTO_TRADE_PERSISTENT_RUNTIME === "true"
    )
  ) {
    throw new DirectTradeError(
      "Timeframe 1m memerlukan persistent worker; scheduler GitHub berjalan minimal setiap 5 menit.",
      "PERSISTENT_WORKER_REQUIRED"
    );
  }
  const account = await getExchangeAccount(input.userId, "live");
  credentialsOf(account);
  const symbol = normalizeMexcSymbol(input.symbol);
  const configKey = `${input.userId}:mexc:live:${symbol}:${input.timeframe}`;
  const id = `direct_${createHash("sha256").update(configKey).digest("hex")}`;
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
      1_000,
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
    lastReason: "menunggu tick pertama",
  });
  return getAutoConfig(id);
}

export async function stopAutoTrade(userId: string, id: string) {
  return stopAutoConfig(id, userId);
}

export async function getAutoTradeStatus(userId: string) {
  return listAutoConfigs(userId);
}

function configToBacktest(config: DirectAutoConfig): BacktestConfig {
  if (!isStrategyId(config.strategy))
    throw new DirectTradeError(
      "Strategi auto-trade tidak dikenal; perbaiki konfigurasi.",
      "INVALID_CONFIG"
    );
  let params: BacktestConfig["params"];
  try {
    params = normalizeParams(
      JSON.parse(config.params) as Partial<BacktestConfig["params"]>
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
    interval: config.timeframe as Timeframe,
    bars: config.bars,
    balance: config.balance,
    spread: config.spread,
    commissionPerLot: config.commissionPerLot,
  };
}

export function signalQty(
  equity: number,
  riskPct: number,
  signal: StrategySignal,
  instrument: DirectInstrument
) {
  const executableEntry =
    signal.side === "buy" ? instrument.ask : instrument.bid;
  if (executableEntry === null || !Number.isFinite(executableEntry))
    return null;
  const stopDistance = Math.abs(executableEntry - signal.stop);
  if (!Number.isFinite(stopDistance) || stopDistance <= 0) return null;
  if (
    !Number.isFinite(instrument.contractSize) ||
    instrument.contractSize <= 0 ||
    !Number.isFinite(instrument.takerFeeRate) ||
    instrument.takerFeeRate < 0
  ) {
    return null;
  }
  const riskCash = (equity * riskPct) / 100;
  if (!Number.isFinite(riskCash) || riskCash <= 0) return null;
  const riskPerContract =
    stopDistance * instrument.contractSize +
    (executableEntry + signal.stop) *
      instrument.contractSize *
      instrument.takerFeeRate;
  if (!Number.isFinite(riskPerContract) || riskPerContract <= 0) return null;
  const raw = Math.min(instrument.maxQty, riskCash / riskPerContract);
  const qty = roundToStep(raw, instrument.qtyStep);
  if (!Number.isFinite(qty) || qty < instrument.minQty) return null;
  if (qty * riskPerContract > riskCash + 1e-9) return null;
  if (
    executableEntry > 0 &&
    qty * instrument.contractSize * executableEntry >
      ENV.directMaxNotionalUsdt
  ) {
    return null;
  }
  return qty;
}

const TIMEFRAME_MS: Record<Timeframe, number> = {
  "1m": 60_000,
  "5m": 300_000,
  "15m": 900_000,
  "1h": 3_600_000,
};

export function filterClosedDirectCandles(
  candles: Awaited<ReturnType<typeof getDirectCandles>>,
  timeframe: Timeframe,
  now = Date.now()
) {
  const duration = TIMEFRAME_MS[timeframe];
  return candles
    .filter(candle => candle.t + duration <= now)
    .sort((a, b) => a.t - b.t);
}

export function isDirectCandleFresh(
  candleOpenTime: number,
  timeframe: Timeframe,
  now = Date.now()
) {
  const closedAt = candleOpenTime + TIMEFRAME_MS[timeframe];
  return closedAt <= now && now - closedAt <= TIMEFRAME_MS[timeframe];
}

export function makeAutoOrderLinkId(configId: string, barTime: number) {
  const configHash = createHash("sha256")
    .update(configId)
    .digest("hex")
    .slice(0, 16);
  return `xa_${configHash}_${barTime.toString(36)}`;
}

export function isSupportedDirectEnvironment(
  environment: unknown
): environment is DirectEnvironment {
  return environment === "live";
}

async function tickOne(config: DirectAutoConfig, leaseToken: string) {
  const patch: Partial<typeof directAutoConfigs.$inferInsert> = {
    lastTickAt: Date.now(),
    lastError: null,
  };
  try {
    if (
      !isSupportedDirectEnvironment(
        (config as { environment: unknown }).environment
      )
    ) {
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
    const timeframe = config.timeframe as Timeframe;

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

    const instruments = await getDirectInstruments();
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

    const [balance, positions] = await Promise.all([
      getDirectAccount(credentials),
      getDirectPositions(credentials),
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
        createdAt: new Date(),
        message: null,
      },
    });
    try {
      const result = await placeDirectOrder(credentials, {
        symbol: config.symbol,
        side: signal.side,
        qty: validated.qty,
        stopLoss: signal.stop,
        takeProfit: signal.target,
        orderLinkId,
      });
      await completeAutoOrderAttempt({
        configId: config.id,
        token: leaseToken,
        orderLinkId,
        exchangeOrderId: result.orderId,
      });
      patch.lastReason = `order ${signal.side} ${validated.qty} dikonfirmasi MEXC`;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "status order tidak diketahui";
      await markAutoOrderAttemptUnknown({
        configId: config.id,
        token: leaseToken,
        orderLinkId,
        message,
      });
      patch.state = "stopped";
      patch.needsReconciliation = true;
      patch.lastReason =
        "status order belum pasti; auto-trade dihentikan untuk rekonsiliasi";
      patch.lastError = message.slice(0, 500);
    }
    return patch;
  } catch (error) {
    patch.lastError =
      error instanceof Error ? error.message.slice(0, 500) : "auto-trade gagal";
    patch.lastReason = "error; tidak ada pengiriman ulang order otomatis";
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
      const freshConfig = await getAutoConfig(config.id);
      if (!freshConfig) {
        results.push({
          id: config.id,
          reason: "konfigurasi hilang setelah claim",
        });
        continue;
      }
      const patch = await tickOne(freshConfig, leaseToken);
      await updateClaimedAutoConfig(config.id, leaseToken, patch);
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

export async function reconcileAutoTrade(input: {
  userId: string;
  id: string;
  outcome: "matched" | "not_found" | "rejected";
  exchangeOrderId?: string;
}) {
  await reconcileAutoOrders({
    configId: input.id,
    userId: input.userId,
    outcome: input.outcome,
    exchangeOrderId: input.exchangeOrderId,
  });
  return { ok: true };
}

export { DirectStoreError };
