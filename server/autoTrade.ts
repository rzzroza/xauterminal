import { createHash } from "node:crypto";
import {
  discoverMt5Symbols,
  getMt5Account,
  getMt5Candles,
  getMt5Positions,
  getMt5Quote,
  placeMt5Order,
  type Mt5Account,
  type Mt5Mode,
  type Mt5Position,
  type Mt5Symbol,
} from "./mt5";
import {
  type BacktestConfig,
  buildStrategySignals,
  type StrategySignal,
  type Timeframe,
} from "../client/src/lib/engine";
import { ENV } from "./_core/env";

export type AutoTradeConfig = {
  id?: string;
  ownerId?: string;
  mode: Mt5Mode;
  symbol: string;
  timeframe: Timeframe;
  strategy: BacktestConfig;
  maxSpread: number;
  maxPositions: number;
  dailyLossPct: number;
  candleLimit?: number;
};

export type AutoTradeState = "stopped" | "running" | "error";
export type AutoTradeStatus = {
  id: string;
  state: AutoTradeState;
  mode: Mt5Mode;
  symbol: string;
  timeframe: Timeframe;
  lastPollAt: number | null;
  lastOrderAt: number | null;
  orderCount: number;
  processedSignalCount: number;
  lastReason: string | null;
  error: string | null;
};

export class AutoTradeError extends Error {
  constructor(
    message: string,
    readonly code: string
  ) {
    super(message);
    this.name = "AutoTradeError";
  }
}

type Entry = {
  config: AutoTradeConfig;
  status: AutoTradeStatus;
  processed: Set<string>;
  day: string;
  dayStartBalance: number;
};

const registry = new Map<string, Entry>();
let workerTimer: ReturnType<typeof setInterval> | undefined;
let pollInFlight = false;

function configId(config: AutoTradeConfig) {
  if (config.id) return config.id;
  return createHash("sha256")
    .update(JSON.stringify(config))
    .digest("hex")
    .slice(0, 24);
}

function sanitized(entry: Entry): AutoTradeStatus {
  return { ...entry.status, processedSignalCount: entry.processed.size };
}

function assertConfig(config: AutoTradeConfig) {
  if (config.mode === "live")
    throw new AutoTradeError(
      "Auto-trade live ditolak: mode live belum di-arm.",
      "LIVE_MODE_NOT_ARMED"
    );
  if (
    !config.symbol ||
    !Number.isFinite(config.maxSpread) ||
    config.maxSpread < 0 ||
    !Number.isInteger(config.maxPositions) ||
    config.maxPositions < 1 ||
    !Number.isFinite(config.dailyLossPct) ||
    config.dailyLossPct < 0
  ) {
    throw new AutoTradeError(
      "Konfigurasi auto-trade tidak valid.",
      "INVALID_CONFIG"
    );
  }
}

export function startAutoTrade(config: AutoTradeConfig): AutoTradeStatus {
  assertConfig(config);
  const id = configId(config);
  const now = Date.now();
  const existing = registry.get(id);
  if (existing) {
    existing.config = config;
    existing.status.state = "running";
    existing.status.error = null;
    return sanitized(existing);
  }
  const entry: Entry = {
    config,
    status: {
      id,
      state: "running",
      mode: config.mode,
      symbol: config.symbol,
      timeframe: config.timeframe,
      lastPollAt: null,
      lastOrderAt: null,
      orderCount: 0,
      processedSignalCount: 0,
      lastReason: null,
      error: null,
    },
    processed: new Set(),
    day: new Date(now).toISOString().slice(0, 10),
    dayStartBalance: NaN,
  };
  registry.set(id, entry);
  return sanitized(entry);
}

export function stopAutoTrade(id: string): AutoTradeStatus | null {
  const entry = registry.get(id);
  if (!entry) return null;
  entry.status.state = "stopped";
  entry.status.error = null;
  return sanitized(entry);
}

export function stopAutoTradeForUser(id: string, ownerId: string) {
  const entry = registry.get(id);
  if (!entry || entry.config.ownerId !== ownerId) return null;
  return stopAutoTrade(id);
}

export function getAutoTradeStatus(
  id?: string
): AutoTradeStatus | AutoTradeStatus[] | null {
  if (id) return registry.has(id) ? sanitized(registry.get(id)!) : null;
  return [...registry.values()].map(sanitized);
}

export const statusAutoTrade = getAutoTradeStatus;

export function getAutoTradeStatusForUser(ownerId: string) {
  return [...registry.values()]
    .filter(entry => entry.config.ownerId === ownerId)
    .map(sanitized);
}

function brokerTimeMs(value: number) {
  return value < 10_000_000_000 ? value * 1_000 : value;
}

function metadataFor(symbols: Mt5Symbol[], symbol: string) {
  return symbols.find(item => item.symbol === symbol);
}

function volumeFor(
  account: Mt5Account,
  config: AutoTradeConfig,
  signal: StrategySignal,
  symbol: Mt5Symbol
) {
  if (
    ![
      symbol.contractSize,
      symbol.volumeMin,
      symbol.volumeMax,
      symbol.volumeStep,
    ].every(
      value => typeof value === "number" && Number.isFinite(value) && value > 0
    )
  )
    return {
      volume: null,
      reason: "metadata contract size/volume tidak tersedia atau tidak valid",
    };
  const stopDistance = Math.abs(signal.ref - signal.stop);
  if (!Number.isFinite(stopDistance) || stopDistance <= 0)
    return { volume: null, reason: "stop distance tidak aman" };
  const riskCash = (account.balance * config.strategy.params.riskPct) / 100;
  if (!Number.isFinite(riskCash) || riskCash <= 0)
    return { volume: null, reason: "riskPct tidak aman" };
  const raw = riskCash / (stopDistance * symbol.contractSize!);
  if (!Number.isFinite(raw) || raw <= 0)
    return { volume: null, reason: "volume hasil sizing tidak aman" };
  const clamped = Math.min(symbol.volumeMax, Math.max(symbol.volumeMin, raw));
  const rounded =
    Math.floor((clamped + symbol.volumeStep * 1e-9) / symbol.volumeStep) *
    symbol.volumeStep;
  const volume = Number(rounded.toFixed(8));
  if (
    !Number.isFinite(volume) ||
    volume < symbol.volumeMin ||
    volume > symbol.volumeMax
  )
    return { volume: null, reason: "volume tidak memenuhi min/max/step" };
  return { volume, reason: null };
}

async function pollEntry(entry: Entry) {
  const { config, status } = entry;
  if (status.state !== "running") return;
  status.lastPollAt = Date.now();
  try {
    if (config.mode !== "demo")
      throw new AutoTradeError(
        "Auto-trade live ditolak: worker hanya memproses demo.",
        "LIVE_MODE_NOT_ARMED"
      );
    const candleResult = await getMt5Candles(
      "demo",
      config.symbol,
      config.timeframe,
      config.candleLimit ?? 240
    );
    if (candleResult.candles.length < 4) {
      status.lastReason = "belum cukup candle";
      return;
    }
    const closed = candleResult.candles.slice(0, -1);
    const closedTime = closed[closed.length - 1]!.t;
    const signals = buildStrategySignals(closed, config.strategy);
    const signal = signals[signals.length - 1];
    if (!signal) {
      status.lastReason = "tidak ada signal pada candle tertutup";
      return;
    }
    const signalKey = `${configId(config)}:${closedTime}`;
    if (entry.processed.has(signalKey)) {
      status.lastReason = "signal sudah diproses";
      return;
    }

    const quote = await getMt5Quote("demo", config.symbol);
    if (quote.symbol !== config.symbol) {
      status.lastReason = "quote symbol mismatch";
      return;
    }
    const quoteAge = Date.now() - brokerTimeMs(quote.tickTime);
    if (!Number.isFinite(quoteAge) || quoteAge < 0 || quoteAge > 15_000) {
      status.lastReason = "quote stale";
      return;
    }
    if (!quote.tradeAllowed) {
      status.lastReason = "trading tidak diizinkan broker";
      return;
    }
    if (quote.ask - quote.bid > config.maxSpread) {
      status.lastReason = "spread melebihi batas";
      return;
    }

    const [account, positions, symbols] = await Promise.all([
      getMt5Account("demo"),
      getMt5Positions("demo"),
      discoverMt5Symbols(),
    ]);
    if (entry.day !== new Date().toISOString().slice(0, 10)) {
      entry.day = new Date().toISOString().slice(0, 10);
      entry.dayStartBalance = account.balance;
    }
    if (!Number.isFinite(entry.dayStartBalance))
      entry.dayStartBalance = account.balance;
    if (!account.tradeAllowed) {
      status.lastReason = "account trading tidak diizinkan";
      return;
    }
    if (
      config.dailyLossPct > 0 &&
      account.equity <=
      entry.dayStartBalance * (1 - config.dailyLossPct / 100)
    ) {
      status.lastReason = "daily loss lock";
      return;
    }
    if (
      positions.filter(position => position.symbol === config.symbol).length >=
      config.maxPositions
    ) {
      status.lastReason = "max positions tercapai";
      return;
    }
    const symbol = metadataFor(symbols, config.symbol);
    if (!symbol) {
      status.lastReason = "metadata symbol tidak tersedia";
      return;
    }
    const sizing = volumeFor(account, config, signal, symbol);
    if (!sizing.volume) {
      status.lastReason = sizing.reason;
      return;
    }

    entry.processed.add(signalKey);
    const clientOrderId = `xauterm_auto_${createHash("sha256").update(`${signalKey}:${signal.side}:${signal.stop}:${signal.target}`).digest("hex").slice(0, 32)}`;
    await placeMt5Order({
      mode: "demo",
      symbol: config.symbol,
      side: signal.side,
      volume: sizing.volume,
      sl: signal.stop,
      tp: signal.target,
      clientOrderId,
    });
    status.orderCount += 1;
    status.lastOrderAt = Date.now();
    status.lastReason = "order dikirim";
  } catch (error) {
    // Bridge/network failures are transient: keep the config running so the next
    // bounded poll can reconnect. Permanent risk gates return before this block.
    status.state = "running";
    status.error = error instanceof Error ? error.message : "auto-trade gagal";
    status.lastReason = "worker error; retry poll berikutnya";
  }
}

export async function pollAutoTradeOnce() {
  if (pollInFlight) return getAutoTradeStatus();
  pollInFlight = true;
  try {
    await Promise.all([...registry.values()].map(pollEntry));
  } finally {
    pollInFlight = false;
  }
  return getAutoTradeStatus();
}

export function startAutoTradeWorker() {
  if (workerTimer || !ENV.autoTradeWorkerEnabled) return false;
  workerTimer = setInterval(
    () => void pollAutoTradeOnce(),
    ENV.autoTradePollMs
  );
  return true;
}

export function stopAutoTradeWorker() {
  if (!workerTimer) return false;
  clearInterval(workerTimer);
  workerTimer = undefined;
  return true;
}

export function resetAutoTradeRegistryForTests() {
  registry.clear();
  stopAutoTradeWorker();
}
