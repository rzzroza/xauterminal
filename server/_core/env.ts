// Platform values are read at use time. See the Webdev service/authentication skills.
export const ENV = {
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
  get forgeApiUrl() {
    return process.env.MANUS_API_URL ?? "";
  },
  get forgeApiKey() {
    return process.env.MANUS_API_KEY ?? "";
  },
  get mt5BridgeUrl() {
    return process.env.MT5_BRIDGE_URL ?? "";
  },
  get mt5BridgeToken() {
    return process.env.MT5_BRIDGE_TOKEN ?? "";
  },
  get cTraderClientId() {
    return process.env.CTRADER_CLIENT_ID ?? "";
  },
  get cTraderClientSecret() {
    return process.env.CTRADER_CLIENT_SECRET ?? "";
  },
  get cTraderRedirectUri() {
    return process.env.CTRADER_REDIRECT_URI ?? "";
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
