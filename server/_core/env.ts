// Runtime configuration for the public XAU//TERM deployment.
import { randomBytes } from "node:crypto";

let devFallbackSecret: string | null = null;
let warnedAboutDevSecret = false;

/**
 * Session-signing secret. Production must set MANUS_JWT_SECRET; development
 * gets an ephemeral secret so `pnpm dev` works before any env file exists.
 */
export function sessionSigningSecret(): string {
  const configured = process.env.MANUS_JWT_SECRET ?? "";
  if (configured) return configured;
  if (process.env.NODE_ENV === "production") return "";
  if (!devFallbackSecret) {
    devFallbackSecret = randomBytes(32).toString("base64url");
    if (!warnedAboutDevSecret) {
      warnedAboutDevSecret = true;
      console.warn(
        "[Auth] MANUS_JWT_SECRET is not set; using an ephemeral development secret. Sessions reset on restart."
      );
    }
  }
  return devFallbackSecret;
}

export const ENV = {
  // Legacy OAuth modules remain isolated and are no longer registered by the API.
  get appId() {
    return process.env.MANUS_PROJECT_ID ?? "";
  },
  get cookieSecret() {
    return process.env.MANUS_JWT_SECRET ?? "";
  },
  get databaseUrl() {
    return process.env.DATABASE_URL ?? "";
  },
  get oAuthServerUrl() {
    return process.env.MANUS_OAUTH_API_URL ?? "";
  },
  // Preserve the legacy hint when supplied; otherwise roles remain application data.
  get ownerOpenId() {
    return process.env.OWNER_OPEN_ID ?? "";
  },
  get isProduction() {
    return process.env.NODE_ENV === "production";
  },
  get autoTradeWorkerEnabled() {
    return process.env.AUTO_TRADE_WORKER_ENABLED === "true";
  },
  get autoTradePollMs() {
    const value = Number(process.env.AUTO_TRADE_POLL_MS ?? 15_000);
    return Number.isFinite(value) && value >= 1_000 ? value : 15_000;
  },
  /** Base64-encoded 32-byte key used to seal exchange API keys at rest. */
  get exchangeEncryptionKey() {
    return process.env.EXCHANGE_ENCRYPTION_KEY ?? "";
  },
  /** Live (mainnet) direct orders stay disabled unless this is explicitly true. */
  get directLiveEnabled() {
    return process.env.DIRECT_LIVE_ENABLED === "true";
  },
  /** Hard ceiling for a single direct order, in USDT notional. */
  get directMaxNotionalUsdt() {
    const value = Number(process.env.DIRECT_MAX_NOTIONAL_USDT ?? 100);
    return Number.isFinite(value) && value > 0 ? value : 100;
  },
  /** Shared secret for the scheduler endpoint that ticks direct auto-trade. */
  get automationSecret() {
    return process.env.AUTOMATION_SECRET ?? "";
  },
};

export function productionConfigIssues(env: NodeJS.ProcessEnv = process.env) {
  if (env.NODE_ENV !== "production") return [];
  const issues: string[] = [];
  if (!env.DATABASE_URL?.trim()) {
    issues.push("DATABASE_URL is required");
  } else {
    try {
      const url = new URL(env.DATABASE_URL);
      if (!(["mysql:", "mysql2:"].includes(url.protocol) && url.hostname))
        issues.push("DATABASE_URL must be a valid MySQL URL");
    } catch {
      issues.push("DATABASE_URL must be a valid MySQL URL");
    }
  }
  if (Buffer.byteLength(env.MANUS_JWT_SECRET ?? "") < 32) {
    issues.push("MANUS_JWT_SECRET must contain at least 32 bytes");
  }
  if (
    env.AUTO_TRADE_WORKER_ENABLED === "true" &&
    env.AUTO_TRADE_PERSISTENT_RUNTIME !== "true"
  ) {
    issues.push(
      "AUTO_TRADE_WORKER_ENABLED requires AUTO_TRADE_PERSISTENT_RUNTIME=true"
    );
  }
  const liveEnabled = env.DIRECT_LIVE_ENABLED === "true";
  const automationSecret = env.AUTOMATION_SECRET ?? "";
  if (
    (automationSecret || liveEnabled) &&
    Buffer.byteLength(automationSecret) < 32
  ) {
    issues.push(
      liveEnabled
        ? "AUTOMATION_SECRET must contain at least 32 bytes when live trading is enabled"
        : "AUTOMATION_SECRET must contain at least 32 bytes when configured"
    );
  }
  const exchangeKey = env.EXCHANGE_ENCRYPTION_KEY ?? "";
  if (
    (liveEnabled || exchangeKey) &&
    Buffer.from(exchangeKey, "base64").length !== 32
  ) {
    issues.push(
      "EXCHANGE_ENCRYPTION_KEY must be a Base64-encoded 32-byte key"
    );
  }
  return issues;
}

export function assertProductionConfig(env: NodeJS.ProcessEnv = process.env) {
  const issues = productionConfigIssues(env);
  if (issues.length > 0) {
    throw new Error(`Production configuration invalid: ${issues.join("; ")}`);
  }
}
