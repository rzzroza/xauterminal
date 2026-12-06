import { and, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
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

export function hasBlockingAutoConfig(
  configs: readonly Pick<
    DirectAutoConfig,
    "id" | "state" | "needsReconciliation"
  >[],
  currentId: string
) {
  return configs.some(
    config =>
      config.id !== currentId &&
      (config.state === "running" || config.needsReconciliation)
  );
}

export function ownsAutoConfigLease(
  config: { leaseToken: string | null } | undefined,
  token: string
) {
  return config?.leaseToken === token;
}

export function validateReconciliationEvidence(input: {
  outcome: "matched" | "not_found" | "rejected";
  exchangeOrderId?: string;
}) {
  if (input.outcome === "matched" && !input.exchangeOrderId?.trim()) {
    throw new DirectStoreError(
      "ID order MEXC wajib dicatat jika order ditemukan.",
      "RECONCILIATION_EVIDENCE_REQUIRED"
    );
  }
  if (input.outcome !== "matched" && input.exchangeOrderId) {
    throw new DirectStoreError(
      "ID order MEXC hanya boleh dicatat untuk hasil order ditemukan.",
      "INVALID_RECONCILIATION_EVIDENCE"
    );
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
  await db.transaction(async tx => {
    // Serialize all START requests for the same exchange account, including
    // requests for different symbols/timeframes.
    const accountRows = await tx
      .select({ id: exchangeAccounts.id })
      .from(exchangeAccounts)
      .where(
        and(
          eq(exchangeAccounts.userId, values.userId),
          eq(exchangeAccounts.exchange, values.exchange ?? "mexc"),
          eq(exchangeAccounts.environment, values.environment)
        )
      )
      .limit(1)
      .for("update");
    if (!accountRows.length) {
      throw new DirectStoreError(
        "Akun exchange tidak lagi terhubung.",
        "ACCOUNT_NOT_CONNECTED"
      );
    }
    const existingConfigs = await tx
      .select({
        id: directAutoConfigs.id,
        state: directAutoConfigs.state,
        needsReconciliation: directAutoConfigs.needsReconciliation,
      })
      .from(directAutoConfigs)
      .where(
        and(
          eq(directAutoConfigs.userId, values.userId),
          eq(directAutoConfigs.exchange, values.exchange ?? "mexc"),
          eq(directAutoConfigs.environment, values.environment)
        )
      )
      .for("update");
    if (hasBlockingAutoConfig(existingConfigs, values.id)) {
      throw new DirectStoreError(
        "Hanya satu konfigurasi auto-trade boleh aktif per akun exchange. Hentikan dan rekonsiliasi konfigurasi lain terlebih dahulu.",
        "OVERLAPPING_AUTOTRADE"
      );
    }
    const rows = await tx
      .select()
      .from(directAutoConfigs)
      .where(eq(directAutoConfigs.id, values.id))
      .limit(1)
      .for("update");
    const current = rows[0];
    if (!current) {
      await tx.insert(directAutoConfigs).values(values);
      return;
    }
    if (current.leaseUntil !== null && current.leaseUntil > Date.now()) {
      throw new DirectStoreError(
        "Auto-trade sedang diproses; tunggu lease habis sebelum mengubah konfigurasi.",
        "AUTO_CONFIG_BUSY"
      );
    }
    if (current.needsReconciliation) {
      throw new DirectStoreError(
        "Order sebelumnya belum direkonsiliasi; selesaikan rekonsiliasi sebelum START.",
        "RECONCILIATION_REQUIRED"
      );
    }
    const unresolved = await tx
      .select({ id: directOrderLogs.id })
      .from(directOrderLogs)
      .where(
        and(
          eq(directOrderLogs.configId, values.id),
          inArray(directOrderLogs.status, ["pending", "unknown"])
        )
      )
      .limit(1);
    if (unresolved.length) {
      throw new DirectStoreError(
        "Ada order yang belum dipastikan; selesaikan rekonsiliasi sebelum START.",
        "RECONCILIATION_REQUIRED"
      );
    }
    await tx
      .update(directAutoConfigs)
      .set({
        ...values,
        lastProcessedBar: current.lastProcessedBar,
        dayKey: current.dayKey,
        dayStartEquity: current.dayStartEquity,
        orderCount: current.orderCount,
        lastOrderAt: current.lastOrderAt,
        lastTickAt: current.lastTickAt,
        needsReconciliation: false,
        leaseToken: null,
        leaseUntil: null,
        lastError: null,
      })
      .where(eq(directAutoConfigs.id, values.id));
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

export async function stopAutoConfig(id: string, userId: string) {
  const db = await requireDb();
  return db.transaction(async tx => {
    const rows = await tx
      .select()
      .from(directAutoConfigs)
      .where(eq(directAutoConfigs.id, id))
      .limit(1)
      .for("update");
    const config = rows[0];
    if (!config || config.userId !== userId) {
      throw new DirectStoreError("Konfigurasi tidak ditemukan.", "NOT_FOUND");
    }
    const attempts = await tx
      .select({ id: directOrderLogs.id })
      .from(directOrderLogs)
      .where(
        and(
          eq(directOrderLogs.configId, id),
          inArray(directOrderLogs.status, ["pending", "unknown"])
        )
      )
      .limit(1);
    const pendingSubmission = attempts.length > 0;
    const unresolved = pendingSubmission || config.needsReconciliation;
    await tx
      .update(directAutoConfigs)
      .set({
        state: "stopped",
        needsReconciliation: unresolved,
        lastReason: unresolved
          ? "STOP diterapkan untuk tick baru; order attempt yang sudah diotorisasi mungkin masih dikirim. Tunggu worker selesai dan rekonsiliasi."
          : "dihentikan oleh user",
      })
      .where(eq(directAutoConfigs.id, id));
    return { ok: true as const, pendingSubmission };
  });
}

export async function updateClaimedAutoConfig(
  id: string,
  token: string,
  patch: Partial<typeof directAutoConfigs.$inferInsert>
) {
  const db = await requireDb();
  const result = await db
    .update(directAutoConfigs)
    .set(patch)
    .where(
      and(
        eq(directAutoConfigs.id, id),
        eq(directAutoConfigs.state, "running"),
        eq(directAutoConfigs.leaseToken, token),
        sql`${directAutoConfigs.leaseUntil} > ${Date.now()}`
      )
    );
  return Number((result as { affectedRows?: number }).affectedRows ?? 0) === 1;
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
    .where(
      and(
        eq(directAutoConfigs.state, "running"),
        eq(directAutoConfigs.environment, "live")
      )
    )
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
  return db.transaction(async tx => {
    const configRows = await tx
      .select({
        userId: directAutoConfigs.userId,
        exchange: directAutoConfigs.exchange,
        environment: directAutoConfigs.environment,
      })
      .from(directAutoConfigs)
      .where(eq(directAutoConfigs.id, id))
      .limit(1);
    const config = configRows[0];
    if (!config) return false;
    const accountRows = await tx
      .select({ id: exchangeAccounts.id })
      .from(exchangeAccounts)
      .where(
        and(
          eq(exchangeAccounts.userId, config.userId),
          eq(exchangeAccounts.exchange, config.exchange),
          eq(exchangeAccounts.environment, config.environment)
        )
      )
      .limit(1)
      .for("update");
    if (!accountRows.length) return false;
    const accountConfigs = await tx
      .select({
        id: directAutoConfigs.id,
        state: directAutoConfigs.state,
        needsReconciliation: directAutoConfigs.needsReconciliation,
      })
      .from(directAutoConfigs)
      .where(
        and(
          eq(directAutoConfigs.userId, config.userId),
          eq(directAutoConfigs.exchange, config.exchange),
          eq(directAutoConfigs.environment, config.environment)
        )
      )
      .for("update");
    if (hasBlockingAutoConfig(accountConfigs, id)) return false;
    const result = await tx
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
    return (
      Number((result as { affectedRows?: number }).affectedRows ?? 0) === 1
    );
  });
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

export async function prepareAutoOrderAttempt(input: {
  configId: string;
  token: string;
  barTime: number;
  orderLinkId: string;
  log: Omit<typeof directOrderLogs.$inferInsert, "orderLinkId" | "status">;
}) {
  const db = await requireDb();
  return db.transaction(async tx => {
    const rows = await tx
      .select()
      .from(directAutoConfigs)
      .where(eq(directAutoConfigs.id, input.configId))
      .limit(1)
      .for("update");
    const config = rows[0];
    if (
      !config ||
      config.state !== "running" ||
      config.leaseToken !== input.token ||
      config.leaseUntil === null ||
      config.leaseUntil <= Date.now()
    ) {
      throw new DirectStoreError(
        "Otorisasi order kedaluwarsa atau auto-trade sudah dihentikan.",
        "ORDER_NOT_AUTHORIZED"
      );
    }
    if (config.needsReconciliation) {
      throw new DirectStoreError(
        "Order sebelumnya belum direkonsiliasi.",
        "RECONCILIATION_REQUIRED"
      );
    }
    const unresolved = await tx
      .select({ id: directOrderLogs.id })
      .from(directOrderLogs)
      .where(
        and(
          eq(directOrderLogs.configId, input.configId),
          inArray(directOrderLogs.status, ["pending", "unknown"])
        )
      )
      .limit(1);
    if (unresolved.length) {
      throw new DirectStoreError(
        "Order sebelumnya belum dipastikan.",
        "RECONCILIATION_REQUIRED"
      );
    }
    if (
      config.lastProcessedBar !== null &&
      input.barTime <= config.lastProcessedBar
    ) {
      throw new DirectStoreError(
        "Bar signal sudah pernah diproses.",
        "BAR_ALREADY_PROCESSED"
      );
    }
    await tx.insert(directOrderLogs).values({
      ...input.log,
      orderLinkId: input.orderLinkId,
      status: "pending",
      message: "Order attempt tersimpan; menunggu respons exchange.",
    });
    await tx
      .update(directAutoConfigs)
      .set({
        lastProcessedBar: input.barTime,
        needsReconciliation: true,
        lastReason:
          "order pending; rekonsiliasi diperlukan jika worker terputus",
        leaseUntil: Date.now() + 180_000,
      })
      .where(
        and(
          eq(directAutoConfigs.id, input.configId),
          eq(directAutoConfigs.state, "running"),
          eq(directAutoConfigs.leaseToken, input.token)
        )
      );
  });
}

export async function completeAutoOrderAttempt(input: {
  configId: string;
  token: string;
  orderLinkId: string;
  exchangeOrderId: string;
}) {
  const db = await requireDb();
  await db.transaction(async tx => {
    const configRows = await tx
      .select({
        id: directAutoConfigs.id,
        leaseToken: directAutoConfigs.leaseToken,
      })
      .from(directAutoConfigs)
      .where(eq(directAutoConfigs.id, input.configId))
      .limit(1)
      .for("update");
    if (!ownsAutoConfigLease(configRows[0], input.token)) return;
    const attemptRows = await tx
      .select({ id: directOrderLogs.id })
      .from(directOrderLogs)
      .where(
        and(
          eq(directOrderLogs.orderLinkId, input.orderLinkId),
          eq(directOrderLogs.status, "pending")
        )
      )
      .limit(1)
      .for("update");
    if (!attemptRows.length) {
      throw new DirectStoreError(
        "Order attempt pending tidak ditemukan; rekonsiliasi manual diperlukan.",
        "RECONCILIATION_REQUIRED"
      );
    }
    await tx
      .update(directOrderLogs)
      .set({
        exchangeOrderId: input.exchangeOrderId,
        status: "submitted",
        message: "MEXC mengonfirmasi order diterima.",
      })
      .where(
        and(
          eq(directOrderLogs.orderLinkId, input.orderLinkId),
          eq(directOrderLogs.status, "pending")
        )
      );
    if (configRows.length) {
      await tx
        .update(directAutoConfigs)
        .set({
          needsReconciliation: false,
          orderCount: sql`${directAutoConfigs.orderCount} + 1`,
          lastOrderAt: Date.now(),
          lastReason: sql`CASE WHEN ${directAutoConfigs.state} = 'running' THEN 'order dikonfirmasi MEXC' ELSE 'STOP diterapkan; attempt order selesai dan dikonfirmasi MEXC' END`,
        })
        .where(
          and(
            eq(directAutoConfigs.id, input.configId),
            eq(directAutoConfigs.leaseToken, input.token)
          )
        );
    }
  });
}

export async function markAutoOrderAttemptUnknown(input: {
  configId: string;
  token: string;
  orderLinkId: string;
  message: string;
}) {
  const db = await requireDb();
  await db.transaction(async tx => {
    const configRows = await tx
      .select({
        id: directAutoConfigs.id,
        leaseToken: directAutoConfigs.leaseToken,
      })
      .from(directAutoConfigs)
      .where(eq(directAutoConfigs.id, input.configId))
      .limit(1)
      .for("update");
    if (configRows[0]?.leaseToken !== input.token) return;
    await tx
      .update(directOrderLogs)
      .set({ status: "unknown", message: input.message.slice(0, 500) })
      .where(
        and(
          eq(directOrderLogs.orderLinkId, input.orderLinkId),
          eq(directOrderLogs.status, "pending")
        )
      );
    if (configRows.length) {
      await tx
        .update(directAutoConfigs)
        .set({
          state: "stopped",
          needsReconciliation: true,
          lastReason:
            "order belum dapat dipastikan; auto-trade dihentikan untuk rekonsiliasi",
          lastError: input.message.slice(0, 500),
        })
        .where(
          and(
            eq(directAutoConfigs.id, input.configId),
            eq(directAutoConfigs.leaseToken, input.token)
          )
        );
    }
  });
}

export async function reconcileAutoOrders(input: {
  configId: string;
  userId: string;
  outcome: "matched" | "not_found" | "rejected";
  exchangeOrderId?: string;
}) {
  validateReconciliationEvidence(input);
  const db = await requireDb();
  await db.transaction(async tx => {
    const rows = await tx
      .select()
      .from(directAutoConfigs)
      .where(eq(directAutoConfigs.id, input.configId))
      .limit(1)
      .for("update");
    const config = rows[0];
    if (!config || config.userId !== input.userId) {
      throw new DirectStoreError("Konfigurasi tidak ditemukan.", "NOT_FOUND");
    }
    if (config.state !== "stopped") {
      throw new DirectStoreError(
        "Hentikan auto-trade sebelum rekonsiliasi.",
        "AUTO_CONFIG_RUNNING"
      );
    }
    if (config.leaseUntil !== null && config.leaseUntil > Date.now()) {
      throw new DirectStoreError(
        "Worker masih memiliki lease aktif; tunggu sebelum rekonsiliasi.",
        "AUTO_CONFIG_BUSY"
      );
    }
    const attempts = await tx
      .select({ id: directOrderLogs.id })
      .from(directOrderLogs)
      .where(
        and(
          eq(directOrderLogs.configId, input.configId),
          inArray(directOrderLogs.status, ["pending", "unknown"])
        )
      )
      .limit(2)
      .for("update");
    if (attempts.length !== 1) {
      throw new DirectStoreError(
        "Rekonsiliasi harus mencocokkan tepat satu order attempt yang belum selesai.",
        "RECONCILIATION_ATTEMPT_COUNT"
      );
    }
    await tx
      .update(directOrderLogs)
      .set({
        status: "reconciled",
        reconciliationOutcome: input.outcome,
        ...(input.exchangeOrderId
          ? { exchangeOrderId: input.exchangeOrderId }
          : {}),
        message: `Pengguna mengonfirmasi rekonsiliasi manual dengan MEXC: ${input.outcome}.`,
      })
      .where(
        and(
          eq(directOrderLogs.id, attempts[0]!.id),
          eq(directOrderLogs.configId, input.configId)
        )
      );
    await tx
      .update(directAutoConfigs)
      .set({
        needsReconciliation: false,
        lastReason:
          "rekonsiliasi manual dikonfirmasi; START memerlukan tindakan terpisah",
        lastError: null,
        leaseToken: null,
        leaseUntil: null,
      })
      .where(eq(directAutoConfigs.id, input.configId));
  });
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
