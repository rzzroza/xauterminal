import { index, int, mediumtext, mysqlEnum, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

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
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/**
 * Trade Vault: one row per anonymous terminal (per-device client id).
 * The whole paper-account snapshot (balance, open positions, closed trades,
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
  table => [index("backtest_runs_client_idx").on(table.clientId, table.createdAt)]
);

export type BacktestRun = typeof backtestRuns.$inferSelect;
export type InsertBacktestRun = typeof backtestRuns.$inferInsert;
