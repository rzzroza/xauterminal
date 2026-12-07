import { and, desc, eq, lt, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import {
  backtestRuns,
  authLoginAttempts,
  InsertBacktestRun,
  InsertUser,
  users,
} from "../drizzle/schema";
import { ENV } from "./_core/env";

// The managed database closes a connection after about 340 seconds without
// traffic, and TCP keep-alive does not prevent it. Keep this pool when changing
// the file: it closes idle connections first, so a request after a quiet period
// does not pick up a connection the server already dropped.
const IDLE_TIMEOUT_MS = 240_000;
const AUTH_ATTEMPT_RETENTION_MS = 24 * 60 * 60 * 1000;
let nextAuthAttemptCleanupAt = 0;
const CONNECTION_LOST_CODES = new Set([
  "PROTOCOL_CONNECTION_LOST",
  "ECONNRESET",
  "EPIPE",
]);

function isConnectionLost(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && CONNECTION_LOST_CODES.has(code);
}

function isReadStatement(query: unknown): boolean {
  const sql =
    typeof query === "string"
      ? query
      : (query as { sql?: unknown } | null)?.sql;
  return typeof sql === "string" && /^\s*(select|show)\b/i.test(sql);
}

function createDb(uri: string) {
  const pool = mysql.createPool({
    uri,
    connectionLimit: 10,
    // mysql2 closes idle connections only when maxIdle is below connectionLimit.
    maxIdle: 5,
    idleTimeout: IDLE_TIMEOUT_MS,
  });

  // Retry a read once on another connection when its connection was lost.
  // Writes are not retried: a lost connection cannot tell whether they applied.
  for (const method of ["query", "execute"] as const) {
    const run = pool[method].bind(pool) as (
      ...args: unknown[]
    ) => Promise<unknown>;
    const runWithRetry = async (...args: unknown[]) => {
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

let _db: ReturnType<typeof createDb> | null = null;

// Lazily create the drizzle instance so local tooling can run without a DB.
export async function getDb() {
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

export async function checkDatabase() {
  const db = await getDb();
  if (!db) return false;
  await db.execute(sql`select 1`);
  // Readiness must distinguish a reachable database from one that has not had
  // the safety/session migration applied yet.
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
  const indexResult = (await db.execute(sql`
    select
      count(*) as columnCount,
      sum(column_name = 'orderLinkId') as orderLinkColumnCount,
      max(non_unique) as nonUnique
    from information_schema.statistics
    where table_schema = database()
      and table_name = 'direct_order_logs'
      and index_name = 'direct_order_logs_order_link_idx'
  `)) as unknown as [
    Array<{
      columnCount: number | string;
      orderLinkColumnCount: number | string | null;
      nonUnique: number | string | null;
    }>,
    unknown,
  ];
  const orderLinkIndex = indexResult[0]?.[0];
  if (
    Number(orderLinkIndex?.columnCount ?? 0) !== 1 ||
    Number(orderLinkIndex?.orderLinkColumnCount ?? 0) !== 1 ||
    Number(orderLinkIndex?.nonUnique ?? 1) !== 0
  ) {
    throw new Error("Required unique order-link index is missing.");
  }
  return true;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await getDb();
  if (!db) {
    throw new Error("Database is not available");
  }

  try {
    const values: InsertUser = {
      openId: user.openId,
    };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };

    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = "admin";
      updateSet.role = "admin";
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date();
    }

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date();
    }

    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet,
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db
    .select()
    .from(users)
    .where(eq(users.openId, openId))
    .limit(1);

  return result.length > 0 ? result[0] : undefined;
}

export async function getUserByUsername(username: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const result = await db
    .select()
    .from(users)
    .where(eq(users.username, username))
    .limit(1);
  return result[0];
}

export async function createLocalUser(user: InsertUser) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.insert(users).values(user);
  return getUserByOpenId(user.openId);
}

export async function consumeAuthAttempt(bucketKey: string, windowMs: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const now = Date.now();
  if (now >= nextAuthAttemptCleanupAt) {
    nextAuthAttemptCleanupAt = now + 60_000;
    try {
      await db
        .delete(authLoginAttempts)
        .where(
          lt(
            authLoginAttempts.windowStartedAt,
            now - AUTH_ATTEMPT_RETENTION_MS
          )
        );
    } catch (error) {
      console.warn("[Auth] Failed to prune expired rate-limit buckets", {
        code: (error as { code?: unknown } | null)?.code ?? "unknown",
      });
    }
  }
  const windowExpired = sql`${authLoginAttempts.windowStartedAt} <= ${now - windowMs}`;
  await db
    .insert(authLoginAttempts)
    .values({
      bucketKey,
      attempts: 1,
      windowStartedAt: now,
    })
    .onDuplicateKeyUpdate({
      set: {
        attempts: sql`IF(${windowExpired}, 1, ${authLoginAttempts.attempts} + 1)`,
        windowStartedAt: sql`IF(${windowExpired}, ${now}, ${authLoginAttempts.windowStartedAt})`,
      },
    });
  const result = await db
    .select()
    .from(authLoginAttempts)
    .where(eq(authLoginAttempts.bucketKey, bucketKey))
    .limit(1);
  return result[0] ?? { attempts: 1, windowStartedAt: now };
}

export async function clearAuthAttempt(bucketKey: string) {
  const db = await getDb();
  if (!db) return;
  await db
    .delete(authLoginAttempts)
    .where(eq(authLoginAttempts.bucketKey, bucketKey));
}

export async function revokeUserSessions(openId: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db
    .update(users)
    .set({ sessionVersion: sql`${users.sessionVersion} + 1` })
    .where(eq(users.openId, openId));
}

/* ------------------------------------------------------------------ *
 * Trade Vault queries
 * ------------------------------------------------------------------ */

export async function saveBacktestRun(run: InsertBacktestRun) {
  const db = await getDb();
  if (!db) return null;
  const result = await db.insert(backtestRuns).values(run);
  return Number(result[0]?.insertId ?? 0);
}

export async function listBacktestRuns(clientId: string, limit = 12) {
  const db = await getDb();
  if (!db) return [];
  return db
    .select({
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
      createdAt: backtestRuns.createdAt,
    })
    .from(backtestRuns)
    .where(eq(backtestRuns.clientId, clientId))
    .orderBy(desc(backtestRuns.createdAt))
    .limit(limit);
}

export async function deleteBacktestRun(clientId: string, id: number) {
  const db = await getDb();
  if (!db) return false;
  await db
    .delete(backtestRuns)
    .where(and(eq(backtestRuns.clientId, clientId), eq(backtestRuns.id, id)));
  return true;
}
