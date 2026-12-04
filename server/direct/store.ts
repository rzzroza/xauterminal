import { and, desc, eq, isNull, lt, or } from "drizzle-orm";
import { getDb } from "../db";
import {
  directAutoConfigs,
  directOrderLogs,
  exchangeAccounts,
  type DirectAutoConfig,
} from "../../drizzle/schema";
import { keyFingerprint, openSecret, sealSecret } from "./crypto";
import type { DirectEnvironment } from "./mexc";

export class DirectStoreError extends Error {
  constructor(
    message: string,
    readonly code: string
  ) {
    super(message);
    this.name = "DirectStoreError";
  }
}

async function requireDb() {
  const db = await getDb();
  if (!db) {
    throw new DirectStoreError(
      "Penyimpanan akun belum tersedia; direct trading tidak dapat dijalankan.",
      "DATABASE_REQUIRED"
    );
  }
  return db;
}

function aad(userId: string, exchange: string, environment: DirectEnvironment) {
  return `${userId}:${exchange}:${environment}`;
}

export type StoredAccount = {
  id: number;
  userId: string;
  exchange: string;
  environment: DirectEnvironment;
  label: string;
  keyFingerprint: string;
  apiKey: string;
  apiSecret: string;
};

export async function saveExchangeAccount(input: {
  userId: string;
  exchange: string;
  environment: DirectEnvironment;
  label: string;
  apiKey: string;
  apiSecret: string;
}) {
  const db = await requireDb();
  const bound = aad(input.userId, input.exchange, input.environment);
  const apiKeySealed = sealSecret(input.apiKey, bound);
  const apiSecretSealed = sealSecret(input.apiSecret, bound);
  const fingerprint = keyFingerprint(input.apiKey);

  await db
    .insert(exchangeAccounts)
    .values({
      userId: input.userId,
      exchange: input.exchange,
      environment: input.environment,
      label: input.label,
      apiKeySealed,
      apiSecretSealed,
      keyFingerprint: fingerprint,
    })
    .onDuplicateKeyUpdate({
      set: {
        label: input.label,
        apiKeySealed,
        apiSecretSealed,
        keyFingerprint: fingerprint,
      },
    });

  return {
    label: input.label,
    keyFingerprint: fingerprint,
    environment: input.environment,
  };
}

export async function getExchangeAccount(
  userId: string,
  environment: DirectEnvironment
): Promise<StoredAccount | null> {
  const db = await requireDb();
  const rows = await db
    .select()
    .from(exchangeAccounts)
    .where(
      and(
        eq(exchangeAccounts.userId, userId),
        eq(exchangeAccounts.exchange, "mexc"),
        eq(exchangeAccounts.environment, environment)
      )
    )
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  const bound = aad(
    row.userId,
    row.exchange,
    row.environment as DirectEnvironment
  );
  return {
    id: row.id,
    userId: row.userId,
    exchange: row.exchange,
    environment: row.environment as DirectEnvironment,
    label: row.label,
    keyFingerprint: row.keyFingerprint,
    apiKey: openSecret(row.apiKeySealed, bound),
    apiSecret: openSecret(row.apiSecretSealed, bound),
  };
}

export async function listExchangeAccounts(userId: string) {
  const db = await requireDb();
  return db
    .select({
      environment: exchangeAccounts.environment,
      label: exchangeAccounts.label,
      keyFingerprint: exchangeAccounts.keyFingerprint,
      updatedAt: exchangeAccounts.updatedAt,
    })
    .from(exchangeAccounts)
    .where(eq(exchangeAccounts.userId, userId));
}

export async function deleteExchangeAccount(
  userId: string,
  environment: DirectEnvironment
) {
  const db = await requireDb();
  await db
    .delete(exchangeAccounts)
    .where(
      and(
        eq(exchangeAccounts.userId, userId),
        eq(exchangeAccounts.exchange, "mexc"),
        eq(exchangeAccounts.environment, environment)
      )
    );
}

/* --------------------------- auto-trade configs --------------------------- */

export async function upsertAutoConfig(
  values: typeof directAutoConfigs.$inferInsert
) {
  const db = await requireDb();
  await db
    .insert(directAutoConfigs)
    .values(values)
    .onDuplicateKeyUpdate({
      set: {
        state: values.state ?? "stopped",
        lastReason: values.lastReason ?? null,
        lastError: null,
      },
    });
}

export async function updateAutoConfig(
  id: string,
  patch: Partial<typeof directAutoConfigs.$inferInsert>
) {
  const db = await requireDb();
  await db
    .update(directAutoConfigs)
    .set(patch)
    .where(eq(directAutoConfigs.id, id));
}

export async function getAutoConfig(id: string) {
  const db = await requireDb();
  const rows = await db
    .select()
    .from(directAutoConfigs)
    .where(eq(directAutoConfigs.id, id))
    .limit(1);
  return rows[0] ?? null;
}

export async function listAutoConfigs(userId: string) {
  const db = await requireDb();
  return db
    .select()
    .from(directAutoConfigs)
    .where(eq(directAutoConfigs.userId, userId))
    .orderBy(desc(directAutoConfigs.updatedAt))
    .limit(20);
}

export async function listRunningAutoConfigs(
  limit = 25
): Promise<DirectAutoConfig[]> {
  const db = await requireDb();
  return db
    .select()
    .from(directAutoConfigs)
    .where(eq(directAutoConfigs.state, "running"))
    .orderBy(directAutoConfigs.updatedAt)
    .limit(limit);
}

/**
 * Claim a config for one tick. The conditional UPDATE is the lock: it works
 * across serverless instances and another worker can recover after expiry.
 */
export async function claimAutoConfig(
  id: string,
  token: string,
  leaseUntil: number
) {
  const db = await requireDb();
  const result = await db
    .update(directAutoConfigs)
    .set({ leaseToken: token, leaseUntil })
    .where(
      and(
        eq(directAutoConfigs.id, id),
        eq(directAutoConfigs.state, "running"),
        or(
          isNull(directAutoConfigs.leaseUntil),
          lt(directAutoConfigs.leaseUntil, Date.now())
        )
      )
    );
  return Number((result as { affectedRows?: number }).affectedRows ?? 0) === 1;
}

export async function releaseAutoConfig(id: string, token: string) {
  const db = await requireDb();
  await db
    .update(directAutoConfigs)
    .set({ leaseToken: null, leaseUntil: null })
    .where(
      and(eq(directAutoConfigs.id, id), eq(directAutoConfigs.leaseToken, token))
    );
}

/* -------------------------------- audit log ------------------------------- */

export async function logDirectOrder(
  entry: typeof directOrderLogs.$inferInsert
) {
  const db = await requireDb();
  await db.insert(directOrderLogs).values(entry);
}

export async function listDirectOrderLogs(userId: string, limit = 25) {
  const db = await requireDb();
  return db
    .select()
    .from(directOrderLogs)
    .where(eq(directOrderLogs.userId, userId))
    .orderBy(desc(directOrderLogs.createdAt))
    .limit(limit);
}
