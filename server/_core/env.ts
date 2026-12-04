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
  get autoTradeWorkerEnabled() {
    return process.env.AUTO_TRADE_WORKER_ENABLED === "true";
  },
  get autoTradePollMs() {
    const value = Number(process.env.AUTO_TRADE_POLL_MS ?? 15_000);
    return Number.isFinite(value) && value >= 1_000 ? value : 15_000;
  },
};
