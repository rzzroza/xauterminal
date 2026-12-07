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
  varchar,
} from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = mysqlTable("users", {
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
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/** Hashed client-IP buckets for persistent signup and login throttling. */
export const authLoginAttempts = mysqlTable("auth_login_attempts", {
  bucketKey: varchar("bucketKey", { length: 64 }).primaryKey(),
  attempts: int("attempts").notNull().default(0),
  windowStartedAt: bigint("windowStartedAt", { mode: "number" }).notNull(),
});

/**
 * Trade Vault: one row per anonymous terminal (per-device client id).
 * The whole terminal snapshot (balance, open positions, closed trades,
 * preferences) lives in `state` so a refresh or a new browser session restores
 * exactly what the trader left behind.
 */
export const terminalStates = mysqlTable(
  "terminal_states",
  {
    id: int("id").autoincrement().primaryKey(),
    clientId: varchar("clientId", { length: 64 }).notNull().unique(),
    state: mediumtext("state").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [index("terminal_states_client_idx").on(table.clientId)]
);

export type TerminalState = typeof terminalStates.$inferSelect;
export type InsertTerminalState = typeof terminalStates.$inferInsert;

/**
 * Trade Vault: saved backtest runs. Metrics and the trade list are stored as
 * JSON text so the UI can reopen a run without re-simulating it.
 */
export const backtestRuns = mysqlTable(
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
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    index("backtest_runs_client_idx").on(table.clientId, table.createdAt),
  ]
);

export type BacktestRun = typeof backtestRuns.$inferSelect;
export type InsertBacktestRun = typeof backtestRuns.$inferInsert;

/**
 * Direct exchange connection. API keys are sealed with AES-256-GCM on the
 * server (see server/direct/crypto.ts); plaintext never reaches the database
 * or the browser.
 */
export const exchangeAccounts = mysqlTable(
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
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("exchange_accounts_user_env_idx").on(
      table.userId,
      table.exchange,
      table.environment
    ),
  ]
);

export type ExchangeAccount = typeof exchangeAccounts.$inferSelect;
export type InsertExchangeAccount = typeof exchangeAccounts.$inferInsert;

/** Persisted auto-trade configuration so a cron tick can resume after restarts. */
export const directAutoConfigs = mysqlTable(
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
    state: mysqlEnum("state", ["running", "stopped"])
      .notNull()
      .default("stopped"),
    dayKey: varchar("dayKey", { length: 10 }),
    dayStartEquity: double("dayStartEquity"),
    lastProcessedBar: bigint("lastProcessedBar", { mode: "number" }),
    needsReconciliation: boolean("needsReconciliation")
      .default(false)
      .notNull(),
    orderCount: int("orderCount").notNull().default(0),
    lastOrderAt: bigint("lastOrderAt", { mode: "number" }),
    lastTickAt: bigint("lastTickAt", { mode: "number" }),
    /** Short-lived cross-instance lease; expiry allows recovery after a crash. */
    leaseUntil: bigint("leaseUntil", { mode: "number" }),
    leaseToken: varchar("leaseToken", { length: 64 }),
    lastReason: varchar("lastReason", { length: 255 }),
    lastError: varchar("lastError", { length: 500 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    index("direct_auto_configs_user_idx").on(table.userId),
    index("direct_auto_configs_state_idx").on(table.state),
  ]
);

export type DirectAutoConfig = typeof directAutoConfigs.$inferSelect;

/** Append-only audit log for direct exchange orders. */
export const directOrderLogs = mysqlTable(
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
      "rejected",
    ]),
    status: varchar("status", { length: 32 }).notNull(),
    message: varchar("message", { length: 500 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    index("direct_order_logs_user_idx").on(table.userId, table.createdAt),
    uniqueIndex("direct_order_logs_order_link_idx").on(table.orderLinkId),
  ]
);
