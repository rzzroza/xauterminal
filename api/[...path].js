// server/_core/apiApp.ts
import "dotenv/config";
import express from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";

// shared/const.ts
var COOKIE_NAME = "webdev_app_session";
var ONE_YEAR_MS = 1e3 * 60 * 60 * 24 * 365;
var AXIOS_TIMEOUT_MS = 3e4;
var UNAUTHED_ERR_MSG = "Please login (10001)";
var NOT_ADMIN_ERR_MSG = "You do not have required permission (10002)";
var OAUTH_STATE_COOKIE = "__Host-oauth_state";
var decodeOAuthState = (state) => {
  let decoded;
  try {
    decoded = atob(state);
  } catch {
    return { redirectUri: "" };
  }
  try {
    const parsed = JSON.parse(decoded);
    if (parsed && typeof parsed.redirectUri === "string") return parsed;
  } catch {
  }
  return { redirectUri: decoded };
};

// server/_core/oauth.ts
import { parse as parseCookieHeader2 } from "cookie";

// server/db.ts
import { and, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";

// drizzle/schema.ts
import { bigint, double, index, int, mediumtext, mysqlEnum, mysqlTable, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/mysql-core";
var users = mysqlTable("users", {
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
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull()
});
var terminalStates = mysqlTable(
  "terminal_states",
  {
    id: int("id").autoincrement().primaryKey(),
    clientId: varchar("clientId", { length: 64 }).notNull().unique(),
    state: mediumtext("state").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
  },
  (table) => [index("terminal_states_client_idx").on(table.clientId)]
);
var backtestRuns = mysqlTable(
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
    createdAt: timestamp("createdAt").defaultNow().notNull()
  },
  (table) => [index("backtest_runs_client_idx").on(table.clientId, table.createdAt)]
);
var exchangeAccounts = mysqlTable(
  "exchange_accounts",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("userId", { length: 64 }).notNull(),
    exchange: varchar("exchange", { length: 32 }).notNull().default("bybit"),
    environment: mysqlEnum("environment", ["demo", "live"]).notNull(),
    label: varchar("label", { length: 96 }).notNull(),
    apiKeySealed: text("apiKeySealed").notNull(),
    apiSecretSealed: text("apiSecretSealed").notNull(),
    keyFingerprint: varchar("keyFingerprint", { length: 32 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
  },
  (table) => [uniqueIndex("exchange_accounts_user_env_idx").on(table.userId, table.exchange, table.environment)]
);
var directAutoConfigs = mysqlTable(
  "direct_auto_configs",
  {
    id: varchar("id", { length: 80 }).primaryKey(),
    userId: varchar("userId", { length: 64 }).notNull(),
    exchange: varchar("exchange", { length: 32 }).notNull().default("bybit"),
    environment: mysqlEnum("environment", ["demo", "live"]).notNull(),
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
    state: mysqlEnum("state", ["running", "stopped"]).notNull().default("stopped"),
    dayKey: varchar("dayKey", { length: 10 }),
    dayStartEquity: double("dayStartEquity"),
    lastProcessedBar: bigint("lastProcessedBar", { mode: "number" }),
    orderCount: int("orderCount").notNull().default(0),
    lastOrderAt: bigint("lastOrderAt", { mode: "number" }),
    lastTickAt: bigint("lastTickAt", { mode: "number" }),
    /** Short-lived cross-instance lease; expiry allows recovery after a crash. */
    leaseUntil: bigint("leaseUntil", { mode: "number" }),
    leaseToken: varchar("leaseToken", { length: 64 }),
    lastReason: varchar("lastReason", { length: 255 }),
    lastError: varchar("lastError", { length: 500 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
  },
  (table) => [
    index("direct_auto_configs_user_idx").on(table.userId),
    index("direct_auto_configs_state_idx").on(table.state)
  ]
);
var directOrderLogs = mysqlTable(
  "direct_order_logs",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("userId", { length: 64 }).notNull(),
    configId: varchar("configId", { length: 80 }),
    environment: mysqlEnum("environment", ["demo", "live"]).notNull(),
    symbol: varchar("symbol", { length: 32 }).notNull(),
    side: varchar("side", { length: 8 }).notNull(),
    qty: double("qty").notNull(),
    stopLoss: double("stopLoss"),
    takeProfit: double("takeProfit"),
    exchangeOrderId: varchar("exchangeOrderId", { length: 64 }),
    status: varchar("status", { length: 32 }).notNull(),
    message: varchar("message", { length: 500 }),
    createdAt: timestamp("createdAt").defaultNow().notNull()
  },
  (table) => [index("direct_order_logs_user_idx").on(table.userId, table.createdAt)]
);

// server/_core/env.ts
var ENV = {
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
    const value = Number(process.env.AUTO_TRADE_POLL_MS ?? 15e3);
    return Number.isFinite(value) && value >= 1e3 ? value : 15e3;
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
  }
};

// server/db.ts
var IDLE_TIMEOUT_MS = 24e4;
var CONNECTION_LOST_CODES = /* @__PURE__ */ new Set(["PROTOCOL_CONNECTION_LOST", "ECONNRESET", "EPIPE"]);
function isConnectionLost(error) {
  const code = error?.code;
  return typeof code === "string" && CONNECTION_LOST_CODES.has(code);
}
function isReadStatement(query) {
  const sql = typeof query === "string" ? query : query?.sql;
  return typeof sql === "string" && /^\s*(select|show)\b/i.test(sql);
}
function createDb(uri) {
  const pool = mysql.createPool({
    uri,
    connectionLimit: 10,
    // mysql2 closes idle connections only when maxIdle is below connectionLimit.
    maxIdle: 5,
    idleTimeout: IDLE_TIMEOUT_MS
  });
  for (const method of ["query", "execute"]) {
    const run = pool[method].bind(pool);
    const runWithRetry = async (...args) => {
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
var _db = null;
async function getDb() {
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
async function upsertUser(user) {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }
  const db = await getDb();
  if (!db) {
    throw new Error("Database is not available");
  }
  try {
    const values = {
      openId: user.openId
    };
    const updateSet = {};
    const textFields = ["name", "email", "loginMethod"];
    const assignNullable = (field) => {
      const value = user[field];
      if (value === void 0) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };
    textFields.forEach(assignNullable);
    if (user.lastSignedIn !== void 0) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== void 0) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = "admin";
      updateSet.role = "admin";
    }
    if (!values.lastSignedIn) {
      values.lastSignedIn = /* @__PURE__ */ new Date();
    }
    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = /* @__PURE__ */ new Date();
    }
    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}
async function getUserByOpenId(openId) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return void 0;
  }
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result.length > 0 ? result[0] : void 0;
}
async function getTerminalState(clientId) {
  const db = await getDb();
  if (!db) return null;
  const rows = await db.select().from(terminalStates).where(eq(terminalStates.clientId, clientId)).limit(1);
  return rows[0] ?? null;
}
async function saveTerminalState(clientId, state) {
  const db = await getDb();
  if (!db) return false;
  await db.insert(terminalStates).values({ clientId, state }).onDuplicateKeyUpdate({ set: { state } });
  return true;
}
async function saveBacktestRun(run) {
  const db = await getDb();
  if (!db) return null;
  const result = await db.insert(backtestRuns).values(run);
  return Number(result[0]?.insertId ?? 0);
}
async function listBacktestRuns(clientId, limit = 12) {
  const db = await getDb();
  if (!db) return [];
  return db.select({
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
    createdAt: backtestRuns.createdAt
  }).from(backtestRuns).where(eq(backtestRuns.clientId, clientId)).orderBy(desc(backtestRuns.createdAt)).limit(limit);
}
async function deleteBacktestRun(clientId, id) {
  const db = await getDb();
  if (!db) return false;
  await db.delete(backtestRuns).where(and(eq(backtestRuns.clientId, clientId), eq(backtestRuns.id, id)));
  return true;
}

// server/_core/cookies.ts
function getSessionCookieOptions(_req) {
  return { httpOnly: true, path: "/", sameSite: "none", secure: true };
}

// shared/_core/errors.ts
var HttpError = class extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
    this.name = "HttpError";
  }
};
var ForbiddenError = (msg) => new HttpError(403, msg);

// server/_core/sdk.ts
import axios from "axios";
import { parse as parseCookieHeader } from "cookie";
import { SignJWT, jwtVerify } from "jose";
var isNonEmptyString = (value) => typeof value === "string" && value.length > 0;
var EXCHANGE_TOKEN_PATH = `/webdev.v1.WebDevAuthPublicService/ExchangeToken`;
var GET_USER_INFO_PATH = `/webdev.v1.WebDevAuthPublicService/GetUserInfo`;
var GET_USER_INFO_WITH_JWT_PATH = `/webdev.v1.WebDevAuthPublicService/GetUserInfoWithJwt`;
var OAuthService = class {
  constructor(client) {
    this.client = client;
    console.log("[OAuth] Initialized with baseURL:", ENV.oAuthServerUrl);
    if (!ENV.oAuthServerUrl) {
      console.error(
        "[OAuth] ERROR: MANUS_OAUTH_API_URL is not configured! Set MANUS_OAUTH_API_URL environment variable."
      );
    }
  }
  decodeState(state) {
    return decodeOAuthState(state).redirectUri;
  }
  async getTokenByCode(code, state) {
    const payload = {
      clientId: ENV.appId,
      grantType: "authorization_code",
      code,
      redirectUri: this.decodeState(state)
    };
    const { data } = await this.client.post(
      EXCHANGE_TOKEN_PATH,
      payload
    );
    return data;
  }
  async getUserInfoByToken(token) {
    const { data } = await this.client.post(
      GET_USER_INFO_PATH,
      {
        accessToken: token.accessToken
      }
    );
    return data;
  }
};
var createOAuthHttpClient = () => axios.create({
  baseURL: ENV.oAuthServerUrl,
  timeout: AXIOS_TIMEOUT_MS
});
var SDKServer = class {
  client;
  oauthService;
  constructor(client = createOAuthHttpClient()) {
    this.client = client;
    this.oauthService = new OAuthService(this.client);
  }
  deriveLoginMethod(platforms, fallback) {
    if (fallback && fallback.length > 0) return fallback;
    if (!Array.isArray(platforms) || platforms.length === 0) return null;
    const set = new Set(
      platforms.filter((p) => typeof p === "string")
    );
    if (set.has("REGISTERED_PLATFORM_EMAIL")) return "email";
    if (set.has("REGISTERED_PLATFORM_GOOGLE")) return "google";
    if (set.has("REGISTERED_PLATFORM_APPLE")) return "apple";
    if (set.has("REGISTERED_PLATFORM_MICROSOFT") || set.has("REGISTERED_PLATFORM_AZURE"))
      return "microsoft";
    if (set.has("REGISTERED_PLATFORM_GITHUB")) return "github";
    const first = Array.from(set)[0];
    return first ? first.toLowerCase() : null;
  }
  /**
   * Exchange OAuth authorization code for access token
   * @example
   * const tokenResponse = await sdk.exchangeCodeForToken(code, state);
   */
  async exchangeCodeForToken(code, state) {
    return this.oauthService.getTokenByCode(code, state);
  }
  /**
   * Get user information using access token
   * @example
   * const userInfo = await sdk.getUserInfo(tokenResponse.accessToken);
   */
  async getUserInfo(accessToken) {
    const data = await this.oauthService.getUserInfoByToken({
      accessToken
    });
    const loginMethod = this.deriveLoginMethod(
      data?.platforms,
      data?.platform ?? data.platform ?? null
    );
    return {
      ...data,
      platform: loginMethod,
      loginMethod
    };
  }
  parseCookies(cookieHeader) {
    if (!cookieHeader) {
      return /* @__PURE__ */ new Map();
    }
    const parsed = parseCookieHeader(cookieHeader);
    return new Map(Object.entries(parsed));
  }
  getSessionSecret() {
    const secret = ENV.cookieSecret;
    if (!secret) throw new Error("MANUS_JWT_SECRET is unavailable");
    return new TextEncoder().encode(secret);
  }
  /**
   * Create a session token for a Manus user openId
   * @example
   * const sessionToken = await sdk.createSessionToken(userInfo.openId);
   */
  async createSessionToken(openId, options = {}) {
    return this.signSession(
      {
        openId,
        appId: ENV.appId,
        name: options.name || ""
      },
      options
    );
  }
  async signSession(payload, options = {}) {
    const issuedAt = Date.now();
    const expiresInMs = options.expiresInMs ?? ONE_YEAR_MS;
    const expirationSeconds = Math.floor((issuedAt + expiresInMs) / 1e3);
    const secretKey = this.getSessionSecret();
    return new SignJWT({
      openId: payload.openId,
      appId: payload.appId,
      name: payload.name
    }).setProtectedHeader({ alg: "HS256", typ: "JWT" }).setIssuedAt(Math.floor(issuedAt / 1e3)).setExpirationTime(expirationSeconds).sign(secretKey);
  }
  async verifySession(cookieValue) {
    if (!cookieValue) {
      console.warn("[Auth] Missing session cookie");
      return null;
    }
    try {
      const secretKey = this.getSessionSecret();
      const { payload } = await jwtVerify(cookieValue, secretKey, {
        algorithms: ["HS256"]
      });
      const { openId, appId, name } = payload;
      if (!isNonEmptyString(openId) || (!isNonEmptyString(appId) || appId !== ENV.appId) || typeof name !== "string") {
        console.warn("[Auth] Session payload missing required fields");
        return null;
      }
      return {
        openId,
        appId,
        name
      };
    } catch (error) {
      console.warn("[Auth] Session verification failed", String(error));
      return null;
    }
  }
  async getUserInfoWithJwt(jwtToken) {
    const payload = {
      jwtToken,
      projectId: ENV.appId
    };
    const { data } = await this.client.post(
      GET_USER_INFO_WITH_JWT_PATH,
      payload
    );
    const loginMethod = this.deriveLoginMethod(
      data?.platforms,
      data?.platform ?? data.platform ?? null
    );
    return {
      ...data,
      platform: loginMethod,
      loginMethod
    };
  }
  async authenticateRequest(req) {
    const cookies = this.parseCookies(req.headers.cookie);
    let sessionToken = cookies.get(COOKIE_NAME);
    if (!sessionToken && req.path.startsWith("/api/scheduled/")) {
      const ticket = cookies.get("app_session_id");
      const identity = await this.verifySession(ticket);
      if (identity?.openId.startsWith(CRON_OPEN_ID_PREFIX)) sessionToken = ticket;
    }
    if (!sessionToken) {
      const authHeader = req.headers.authorization;
      if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
        sessionToken = authHeader.slice(7);
      }
    }
    const session = await this.verifySession(sessionToken);
    if (!session) {
      throw ForbiddenError("Invalid session cookie");
    }
    if (session.openId.startsWith(CRON_OPEN_ID_PREFIX)) {
      const userInfo = await this.getUserInfoWithJwt(sessionToken ?? "");
      const taskUid = userInfo.taskUid ?? null;
      if (!taskUid) {
        throw ForbiddenError("Cron session missing task_uid");
      }
      return buildCronUser(userInfo);
    }
    const sessionUserId = session.openId;
    const signedInAt = /* @__PURE__ */ new Date();
    let user = await getUserByOpenId(sessionUserId);
    if (!user) {
      try {
        const userInfo = await this.getUserInfoWithJwt(sessionToken ?? "");
        await upsertUser({
          openId: userInfo.openId,
          name: userInfo.name || null,
          email: userInfo.email ?? null,
          loginMethod: userInfo.loginMethod ?? userInfo.platform ?? null,
          lastSignedIn: signedInAt
        });
        user = await getUserByOpenId(userInfo.openId);
      } catch (error) {
        console.error("[Auth] Failed to sync user from OAuth:", error);
        throw ForbiddenError("Failed to sync user info");
      }
    }
    if (!user) {
      throw ForbiddenError("User not found");
    }
    await upsertUser({
      openId: user.openId,
      lastSignedIn: signedInAt
    });
    return user;
  }
};
var CRON_OPEN_ID_PREFIX = "cron_";
function buildCronUser(userInfo) {
  const now = /* @__PURE__ */ new Date();
  return {
    id: -1,
    openId: userInfo.openId,
    name: userInfo.name || "Manus Scheduled Task",
    email: null,
    loginMethod: null,
    role: "user",
    createdAt: now,
    updatedAt: now,
    lastSignedIn: now,
    taskUid: userInfo.taskUid ?? void 0,
    isCron: true
  };
}
var sdk = new SDKServer();

// server/_core/oauth.ts
function getQueryParam(req, key) {
  const value = req.query[key];
  return typeof value === "string" ? value : void 0;
}
function registerOAuthRoutes(app) {
  app.get("/api/oauth/callback", async (req, res) => {
    const code = getQueryParam(req, "code");
    const state = getQueryParam(req, "state");
    if (!code || !state) {
      res.status(400).json({ error: "code and state are required" });
      return;
    }
    const { nonce } = decodeOAuthState(state);
    const expectedNonce = parseCookieHeader2(req.headers.cookie ?? "")[OAUTH_STATE_COOKIE];
    if (!nonce || nonce !== expectedNonce) {
      res.status(403).json({ error: "invalid oauth state" });
      return;
    }
    res.clearCookie(OAUTH_STATE_COOKIE, { path: "/", secure: true, sameSite: "none" });
    try {
      const tokenResponse = await sdk.exchangeCodeForToken(code, state);
      const userInfo = await sdk.getUserInfo(tokenResponse.accessToken);
      if (!userInfo.openId) {
        res.status(400).json({ error: "openId missing from user info" });
        return;
      }
      await upsertUser({
        openId: userInfo.openId,
        name: userInfo.name || null,
        email: userInfo.email ?? null,
        loginMethod: userInfo.loginMethod ?? userInfo.platform ?? null,
        lastSignedIn: /* @__PURE__ */ new Date()
      });
      const sessionToken = await sdk.createSessionToken(userInfo.openId, {
        name: userInfo.name || "",
        expiresInMs: ONE_YEAR_MS
      });
      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });
      res.redirect(302, "/");
    } catch (error) {
      console.error("[OAuth] Callback failed", error instanceof Error ? error.message : "unknown error");
      res.status(500).json({ error: "OAuth callback failed" });
    }
  });
}

// server/_core/publicConfig.ts
function publicPlatformConfig(env = process.env) {
  return {
    projectId: env.MANUS_PROJECT_ID ?? "",
    oauthPortalUrl: env.MANUS_OAUTH_PORTAL_URL ?? "",
    apiUrl: env.MANUS_API_URL ?? "",
    apiBrowserKey: env.MANUS_API_BROWSER_KEY ?? ""
  };
}
function publicPlatformScript(env = process.env) {
  const json = JSON.stringify(publicPlatformConfig(env)).replaceAll("<", "\\u003c");
  return `window.__MANUS_CONFIG__=${json};`;
}

// server/routers.ts
import { z as z4 } from "zod";
import { TRPCError as TRPCError3 } from "@trpc/server";

// server/_core/systemRouter.ts
import { z } from "zod";

// server/_core/notification.ts
import { TRPCError } from "@trpc/server";
var TITLE_MAX_LENGTH = 1200;
var CONTENT_MAX_LENGTH = 2e4;
var trimValue = (value) => value.trim();
var isNonEmptyString2 = (value) => typeof value === "string" && value.trim().length > 0;
var buildEndpointUrl = (baseUrl) => {
  const normalizedBase = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  return new URL(
    "webdevtoken.v1.WebDevService/SendNotification",
    normalizedBase
  ).toString();
};
var validatePayload = (input) => {
  if (!isNonEmptyString2(input.title)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Notification title is required."
    });
  }
  if (!isNonEmptyString2(input.content)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Notification content is required."
    });
  }
  const title = trimValue(input.title);
  const content = trimValue(input.content);
  if (title.length > TITLE_MAX_LENGTH) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Notification title must be at most ${TITLE_MAX_LENGTH} characters.`
    });
  }
  if (content.length > CONTENT_MAX_LENGTH) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Notification content must be at most ${CONTENT_MAX_LENGTH} characters.`
    });
  }
  return { title, content };
};
async function notifyOwner(payload) {
  const { title, content } = validatePayload(payload);
  if (!ENV.forgeApiUrl) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Notification service URL is not configured."
    });
  }
  if (!ENV.forgeApiKey) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Notification service API key is not configured."
    });
  }
  const endpoint = buildEndpointUrl(ENV.forgeApiUrl);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        accept: "application/json",
        authorization: `Bearer ${ENV.forgeApiKey}`,
        "content-type": "application/json",
        "connect-protocol-version": "1"
      },
      body: JSON.stringify({ title, content })
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.warn(
        `[Notification] Failed to notify owner (${response.status} ${response.statusText})${detail ? `: ${detail}` : ""}`
      );
      return false;
    }
    return true;
  } catch (error) {
    console.warn("[Notification] Error calling notification service:", error);
    return false;
  }
}

// server/_core/trpc.ts
import { initTRPC, TRPCError as TRPCError2 } from "@trpc/server";
import superjson from "superjson";
var t = initTRPC.context().create({
  transformer: superjson
});
var router = t.router;
var publicProcedure = t.procedure;
var requireUser = t.middleware(async (opts) => {
  const { ctx, next } = opts;
  if (!ctx.user) {
    throw new TRPCError2({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }
  return next({
    ctx: {
      ...ctx,
      user: ctx.user
    }
  });
});
var protectedProcedure = t.procedure.use(requireUser);
var adminProcedure = t.procedure.use(
  t.middleware(async (opts) => {
    const { ctx, next } = opts;
    if (!ctx.user || ctx.user.role !== "admin") {
      throw new TRPCError2({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }
    return next({
      ctx: {
        ...ctx,
        user: ctx.user
      }
    });
  })
);

// server/_core/systemRouter.ts
var systemRouter = router({
  health: publicProcedure.input(
    z.object({
      timestamp: z.number().min(0, "timestamp cannot be negative")
    })
  ).query(() => ({
    ok: true
  })),
  notifyOwner: adminProcedure.input(
    z.object({
      title: z.string().min(1, "title is required"),
      content: z.string().min(1, "content is required")
    })
  ).mutation(async ({ input }) => {
    const delivered = await notifyOwner(input);
    return {
      success: delivered
    };
  })
});

// server/market.ts
var BINANCE_HOSTS = ["https://data-api.binance.vision", "https://api.binance.com"];
var PAXG = "PAXGUSDT";
var UA = "Mozilla/5.0 (compatible; XAUTerminal/1.0)";
var SPOT_TTL = 2e4;
var TICK_TTL = 800;
var CANDLE_TTL = 15e3;
var BROKER_SPREAD = 0.2;
async function fetchJson(url, timeout = 7e3) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": UA, Accept: "application/json" }
    });
    if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}
function cached(ttl, loader) {
  let value = null;
  let at = 0;
  let inflight = null;
  return async () => {
    const now = Date.now();
    if (value !== null && now - at < ttl) return value;
    if (inflight) return inflight;
    inflight = loader().then((v) => {
      value = v;
      at = Date.now();
      return v;
    }).finally(() => {
      inflight = null;
    });
    try {
      return await inflight;
    } catch (error) {
      if (value !== null) return value;
      throw error;
    }
  };
}
var loadSpot = cached(SPOT_TTL, async () => {
  const data = await fetchJson("https://api.gold-api.com/price/XAU");
  if (!data?.price || !Number.isFinite(data.price)) throw new Error("gold-api: bad payload");
  return { price: data.price, updatedAt: new Date(data.updatedAt).getTime() || Date.now() };
});
var loadTicker = cached(TICK_TTL, async () => {
  let lastError = null;
  for (const host of BINANCE_HOSTS) {
    try {
      const data = await fetchJson(`${host}/api/v3/ticker/24hr?symbol=${PAXG}`, 5e3);
      const last = Number(data.lastPrice);
      if (!Number.isFinite(last) || last <= 0) throw new Error("ticker: bad price");
      return {
        last,
        bid: Number(data.bidPrice) || last,
        ask: Number(data.askPrice) || last,
        open: Number(data.openPrice) || last,
        high: Number(data.highPrice) || last,
        low: Number(data.lowPrice) || last,
        volume: Number(data.volume) || 0,
        at: data.closeTime || Date.now(),
        host
      };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError ?? new Error("ticker unavailable");
});
async function getQuote() {
  const [spotResult, tickerResult] = await Promise.allSettled([loadSpot(), loadTicker()]);
  const ticker = tickerResult.status === "fulfilled" ? tickerResult.value : null;
  const spot = spotResult.status === "fulfilled" ? spotResult.value : null;
  if (!ticker) {
    if (!spot) throw new Error("Market data unavailable");
    const price2 = round2(spot.price);
    return {
      symbol: "XAU/USD",
      price: price2,
      bid: round2(price2 - BROKER_SPREAD / 2),
      ask: round2(price2 + BROKER_SPREAD / 2),
      spread: BROKER_SPREAD,
      feedSpread: BROKER_SPREAD,
      change: 0,
      changePct: 0,
      open: price2,
      high: price2,
      low: price2,
      volume: 0,
      spot: price2,
      ratio: 1,
      updatedAt: Date.now(),
      source: "degraded",
      sources: { spot: "gold-api.com", ticks: "tidak tersedia" }
    };
  }
  const ratio = spot ? spot.price / ticker.last : 1;
  const scale = (n) => round2(n * ratio);
  const price = scale(ticker.last);
  const feedSpread = Math.max(0.01, scale(ticker.ask) - scale(ticker.bid));
  const bid = round2(price - BROKER_SPREAD / 2);
  const ask = round2(price + BROKER_SPREAD / 2);
  const open = scale(ticker.open);
  return {
    symbol: "XAU/USD",
    price,
    bid,
    ask,
    spread: BROKER_SPREAD,
    feedSpread: round2(feedSpread),
    change: round2(price - open),
    changePct: open > 0 ? round2((price - open) / open * 100) : 0,
    open,
    high: scale(ticker.high),
    low: scale(ticker.low),
    volume: Math.round(ticker.volume),
    spot: spot ? round2(spot.price) : price,
    ratio: round6(ratio),
    updatedAt: Date.now(),
    source: spot ? "live" : "degraded",
    sources: {
      spot: spot ? "gold-api.com" : "fallback: Binance PAXG",
      ticks: ticker.host.includes("vision") ? "Binance data-api" : "Binance api"
    }
  };
}
async function binanceKlines(interval, limit, endTime) {
  let lastError = null;
  for (const host of BINANCE_HOSTS) {
    try {
      const url = `${host}/api/v3/klines?symbol=${PAXG}&interval=${interval}&limit=${limit}` + (endTime ? `&endTime=${endTime}` : "");
      const rows = await fetchJson(url);
      return rows.map((r) => ({
        t: Number(r[0]),
        o: Number(r[1]),
        h: Number(r[2]),
        l: Number(r[3]),
        c: Number(r[4]),
        v: Number(r[5])
      })).filter((c) => Number.isFinite(c.t) && Number.isFinite(c.c));
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError ?? new Error("klines unavailable");
}
async function loadRawCandles(interval, limit) {
  const wanted = Math.min(Math.max(limit, 60), 3e3);
  const out = [];
  let endTime;
  while (out.length < wanted) {
    const batch = Math.min(1e3, wanted - out.length);
    const rows = await binanceKlines(interval, batch, endTime);
    if (rows.length === 0) break;
    out.unshift(...rows);
    endTime = rows[0].t - 1;
    if (rows.length < batch) break;
  }
  const seen = /* @__PURE__ */ new Set();
  return out.filter((c) => seen.has(c.t) ? false : (seen.add(c.t), true)).sort((a, b) => a.t - b.t).slice(-wanted);
}
var candleCache = /* @__PURE__ */ new Map();
var candleInflight = /* @__PURE__ */ new Map();
var MAX_CANDLE_CACHE_ENTRIES = 24;
function normalizedCandleLimit(limit) {
  return Math.min(3e3, Math.max(60, Math.ceil(limit / 100) * 100));
}
async function getCandles(interval, limit) {
  const requested = Math.min(Math.max(Math.round(limit), 60), 3e3);
  const cacheLimit = normalizedCandleLimit(requested);
  const key = `${interval}:${cacheLimit}`;
  const hit = candleCache.get(key);
  if (hit && Date.now() - hit.at < CANDLE_TTL) {
    return { ...hit.series, candles: hit.series.candles.slice(-requested) };
  }
  const existing = candleInflight.get(key);
  if (existing) {
    const series = await existing;
    return { ...series, candles: series.candles.slice(-requested) };
  }
  const load = (async () => {
    const [raw, quote] = await Promise.all([loadRawCandles(interval, cacheLimit), getQuote().catch(() => null)]);
    const ratio = quote ? quote.ratio : 1;
    const scale = (n) => round2(n * ratio);
    const candles = raw.map((c) => ({
      t: c.t,
      o: scale(c.o),
      h: scale(c.h),
      l: scale(c.l),
      c: scale(c.c),
      v: Math.round(c.v * 100) / 100
    }));
    const series = {
      interval,
      candles,
      ratio: round6(ratio),
      source: "Binance PAXG/USDT \u2192 XAU/USD",
      fetchedAt: Date.now()
    };
    candleCache.set(key, { at: Date.now(), series });
    while (candleCache.size > MAX_CANDLE_CACHE_ENTRIES) {
      const oldest = [...candleCache.entries()].sort((a, b) => a[1].at - b[1].at)[0]?.[0];
      if (!oldest) break;
      candleCache.delete(oldest);
    }
    return series;
  })();
  candleInflight.set(key, load);
  try {
    const series = await load;
    return { ...series, candles: series.candles.slice(-requested) };
  } finally {
    candleInflight.delete(key);
  }
}
function round2(n) {
  return Math.round(n * 100) / 100;
}
function round6(n) {
  return Math.round(n * 1e6) / 1e6;
}
var timeframeMs = {
  "1m": 6e4,
  "5m": 3e5,
  "15m": 9e5,
  "1h": 36e5
};
function isTimeframe(value) {
  return typeof value === "string" && value in timeframeMs;
}

// server/mt5.ts
import { z as z2 } from "zod";
var mt5ModeSchema = z2.enum(["demo", "live"]);
var bridgeStatusSchema = z2.object({
  connected: z2.boolean(),
  mode: mt5ModeSchema,
  server: z2.string().max(160).nullable().optional(),
  accountLogin: z2.string().max(64).nullable().optional(),
  tradeAllowed: z2.boolean().default(false),
  lastTickAt: z2.number().finite().nullable().optional()
});
var symbolSchema = z2.object({
  symbol: z2.string().min(1).max(64),
  assetClass: z2.enum(["xau", "btc"]),
  description: z2.string().max(200).optional(),
  digits: z2.number().int().min(0).max(10),
  volumeMin: z2.number().finite().positive(),
  volumeMax: z2.number().finite().positive(),
  volumeStep: z2.number().finite().positive(),
  contractSize: z2.number().finite().positive().optional(),
  tickSize: z2.number().finite().positive(),
  bid: z2.number().finite().positive().nullable(),
  ask: z2.number().finite().positive().nullable(),
  tradeAllowed: z2.boolean()
});
var accountSchema = z2.object({
  mode: mt5ModeSchema,
  login: z2.string().max(64),
  server: z2.string().max(160),
  currency: z2.string().max(16),
  balance: z2.number().finite(),
  equity: z2.number().finite(),
  margin: z2.number().finite().nonnegative(),
  freeMargin: z2.number().finite(),
  leverage: z2.number().int().positive(),
  tradeAllowed: z2.boolean()
});
var positionSchema = z2.object({
  ticket: z2.string().max(80),
  symbol: z2.string().min(1).max(64),
  side: z2.enum(["buy", "sell"]),
  volume: z2.number().finite().positive(),
  priceOpen: z2.number().finite().positive(),
  priceCurrent: z2.number().finite().positive(),
  sl: z2.number().finite().positive().nullable(),
  tp: z2.number().finite().positive().nullable(),
  profit: z2.number().finite(),
  openedAt: z2.number().finite()
});
var brokerCandleSchema = z2.object({
  t: z2.number().finite(),
  o: z2.number().finite().positive(),
  h: z2.number().finite().positive(),
  l: z2.number().finite().positive(),
  c: z2.number().finite().positive(),
  v: z2.number().finite().nonnegative()
});
var orderSchema = z2.object({
  orderId: z2.string().min(1).max(100),
  status: z2.enum([
    "accepted",
    "filled",
    "partially_filled",
    "rejected",
    "pending"
  ]),
  symbol: z2.string().min(1).max(64),
  mode: mt5ModeSchema,
  side: z2.enum(["buy", "sell"]),
  volume: z2.number().finite().positive(),
  price: z2.number().finite().positive().nullable(),
  message: z2.string().max(500).optional()
});
var liveConfirmations = /* @__PURE__ */ new Map();
var Mt5BridgeError = class extends Error {
  constructor(message, code = "MT5_BRIDGE_ERROR") {
    super(message);
    this.code = code;
    this.name = "Mt5BridgeError";
  }
};
async function request(path, schema, init) {
  if (!ENV.mt5BridgeUrl || !ENV.mt5BridgeToken) {
    throw new Mt5BridgeError(
      "MT5 bridge belum dikonfigurasi.",
      "MT5_NOT_CONFIGURED"
    );
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7e3);
  try {
    const response = await fetch(
      `${ENV.mt5BridgeUrl.replace(/\/$/, "")}${path}`,
      {
        ...init,
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${ENV.mt5BridgeToken}`,
          ...init?.headers
        }
      }
    );
    if (!response.ok)
      throw new Mt5BridgeError(
        `MT5 bridge menolak request (${response.status}).`,
        `MT5_HTTP_${response.status}`
      );
    const body = await response.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success)
      throw new Mt5BridgeError(
        "Respons MT5 bridge tidak valid.",
        "MT5_INVALID_RESPONSE"
      );
    return parsed.data;
  } catch (error) {
    if (error instanceof Mt5BridgeError) throw error;
    if (error instanceof DOMException && error.name === "AbortError")
      throw new Mt5BridgeError("MT5 bridge timeout.", "MT5_TIMEOUT");
    throw new Mt5BridgeError(
      "MT5 bridge tidak dapat dihubungi.",
      "MT5_UNAVAILABLE"
    );
  } finally {
    clearTimeout(timer);
  }
}
function isLiveOrderAllowed(mode, confirmation) {
  return mode === "demo" || typeof confirmation === "string" && confirmation.length >= 32;
}
function issueLiveConfirmation(userId, payload) {
  const token = `${crypto.randomUUID()}${crypto.randomUUID().replaceAll("-", "")}`;
  const expiresAt = Date.now() + 9e4;
  liveConfirmations.set(token, { userId, payload, expiresAt });
  return { token, expiresAt };
}
function consumeLiveConfirmation(userId, token, payload) {
  const stored = liveConfirmations.get(token);
  liveConfirmations.delete(token);
  return Boolean(
    stored && stored.userId === userId && stored.expiresAt > Date.now() && JSON.stringify(stored.payload) === JSON.stringify(payload)
  );
}
async function getMt5Status(mode) {
  return request(
    `/v1/status?mode=${encodeURIComponent(mode)}`,
    bridgeStatusSchema
  );
}
async function discoverMt5Symbols() {
  return request(
    "/v1/symbols",
    z2.object({ symbols: z2.array(symbolSchema).max(2e3) })
  ).then((result) => result.symbols);
}
async function getMt5Account(mode) {
  return request(`/v1/account?mode=${encodeURIComponent(mode)}`, accountSchema);
}
async function getMt5Positions(mode) {
  return request(
    `/v1/positions?mode=${encodeURIComponent(mode)}`,
    z2.object({ positions: z2.array(positionSchema).max(500) })
  ).then((result) => result.positions);
}
async function placeMt5Order(order) {
  if (!isLiveOrderAllowed(order.mode, order.liveConfirmation)) {
    throw new Mt5BridgeError(
      "Order live memerlukan konfirmasi server yang valid.",
      "LIVE_CONFIRMATION_REQUIRED"
    );
  }
  if (!Number.isFinite(order.volume) || order.volume <= 0 || !order.symbol || !order.clientOrderId) {
    throw new Mt5BridgeError(
      "Parameter order MT5 tidak valid.",
      "MT5_INVALID_ORDER"
    );
  }
  return request("/v1/orders", orderSchema, {
    method: "POST",
    body: JSON.stringify(order)
  });
}
async function closeMt5Position(mode, ticket, volume, liveConfirmation) {
  if (!isLiveOrderAllowed(mode, liveConfirmation)) {
    throw new Mt5BridgeError(
      "Close posisi live memerlukan konfirmasi server yang valid.",
      "LIVE_CONFIRMATION_REQUIRED"
    );
  }
  return request("/v1/positions/close", orderSchema, {
    method: "POST",
    body: JSON.stringify({ mode, ticket, volume })
  });
}

// server/autoTrade.ts
import { createHash } from "node:crypto";

// client/src/lib/engine.ts
var BARS_PER_YEAR = {
  "1m": 525600 * (5 / 7),
  "5m": 105120 * (5 / 7),
  "15m": 35040 * (5 / 7),
  "1h": 8760 * (5 / 7)
};
function ema(values, period) {
  const out = new Array(values.length).fill(NaN);
  if (period <= 0 || values.length === 0) return out;
  const k = 2 / (period + 1);
  let prev = NaN;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    if (i < period - 1) {
      sum += values[i];
      continue;
    }
    if (i === period - 1) {
      sum += values[i];
      prev = sum / period;
      out[i] = prev;
      continue;
    }
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}
function sma(values, period) {
  const out = new Array(values.length).fill(NaN);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}
function atr(candles, period = 14) {
  const out = new Array(candles.length).fill(NaN);
  if (period <= 0 || candles.length <= period) return out;
  let prev = NaN;
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const p = candles[i - 1];
    const tr = Math.max(c.h - c.l, Math.abs(c.h - p.c), Math.abs(c.l - p.c));
    if (i < period) continue;
    if (i === period) {
      let sum = 0;
      for (let j = 1; j <= period; j++) {
        const cc = candles[j];
        const pp = candles[j - 1];
        sum += Math.max(cc.h - cc.l, Math.abs(cc.h - pp.c), Math.abs(cc.l - pp.c));
      }
      prev = sum / period;
      out[i] = prev;
      continue;
    }
    out[i] = (prev * (period - 1) + tr) / period;
    prev = out[i];
  }
  return out;
}
function pivots(candles, k = 2) {
  const highs = [];
  const lows = [];
  for (let i = k; i < candles.length - k; i++) {
    let isHigh = true;
    let isLow = true;
    for (let j = i - k; j <= i + k; j++) {
      if (j === i) continue;
      if (candles[j].h >= candles[i].h) isHigh = false;
      if (candles[j].l <= candles[i].l) isLow = false;
    }
    if (isHigh) highs.push(i);
    if (isLow) lows.push(i);
  }
  return { highs, lows };
}
function sessionId(timestamp2) {
  const hour = new Date(timestamp2).getUTCHours();
  const day = new Date(timestamp2).toISOString().slice(0, 10);
  if (hour >= 0 && hour < 7) return `${day}:asia`;
  if (hour >= 7 && hour < 13) return `${day}:london`;
  if (hour >= 13 && hour < 21) return `${day}:newyork`;
  return `${day}:off`;
}
function higherTimeframeBias(candles, end) {
  if (end < 8) return "neutral";
  const duration = Math.max(6e4, candles[Math.min(end, candles.length - 1)].t - candles[Math.max(0, end - 1)].t);
  const bucketMs = duration <= 5 * 6e4 ? 15 * 6e4 : 60 * 6e4;
  const closes = /* @__PURE__ */ new Map();
  for (let i = 0; i < end; i++) closes.set(Math.floor(candles[i].t / bucketMs), candles[i].c);
  const values = [...closes.values()];
  if (values.length < 4) return "neutral";
  const recent = values.slice(-4);
  const slope = Math.abs(recent[3] - recent[0]) / Math.max(1, Math.abs(recent[0]));
  const material = slope >= 15e-4;
  const up = material && recent[3] > recent[2] && recent[2] >= recent[1] && recent[1] >= recent[0];
  const down = material && recent[3] < recent[2] && recent[2] <= recent[1] && recent[1] <= recent[0];
  return up ? "bullish" : down ? "bearish" : "neutral";
}
function psychologicalLevels(price, step = 50) {
  const base = Math.floor(price / step) * step;
  return [base, base + step, base - step];
}
function liquidityLevels(candles, i, look) {
  const from = Math.max(0, i - look);
  let swingHigh = -Infinity;
  let swingLow = Infinity;
  for (let j = from; j < i; j++) {
    swingHigh = Math.max(swingHigh, candles[j].h);
    swingLow = Math.min(swingLow, candles[j].l);
  }
  const highs = [];
  const lows = [];
  for (let j = from; j < i; j++) {
    if (Math.abs(candles[j].h - swingHigh) <= Math.max(0.08, swingHigh * 15e-5)) highs.push(candles[j].h);
    if (Math.abs(candles[j].l - swingLow) <= Math.max(0.08, swingLow * 15e-5)) lows.push(candles[j].l);
  }
  const session = sessionId(candles[i].t);
  let sessionHigh = -Infinity;
  let sessionLow = Infinity;
  let previousSession = "";
  for (let j = from; j < i; j++) {
    if (sessionId(candles[j].t) === session) {
      sessionHigh = Math.max(sessionHigh, candles[j].h);
      sessionLow = Math.min(sessionLow, candles[j].l);
    }
  }
  for (let j = i - 1; j >= from; j--) {
    const candidate = sessionId(candles[j].t);
    if (candidate !== session) {
      previousSession = candidate;
      break;
    }
  }
  let previousSessionHigh = -Infinity;
  let previousSessionLow = Infinity;
  if (previousSession) {
    for (let j = from; j < i; j++) {
      if (sessionId(candles[j].t) === previousSession) {
        previousSessionHigh = Math.max(previousSessionHigh, candles[j].h);
        previousSessionLow = Math.min(previousSessionLow, candles[j].l);
      }
    }
  }
  const psych = psychologicalLevels(candles[i].c);
  const bsl = Math.max(swingHigh, ...highs, sessionHigh, previousSessionHigh, ...psych.filter((level) => level > candles[i].c));
  const ssl = Math.min(swingLow, ...lows, sessionLow, previousSessionLow, ...psych.filter((level) => level < candles[i].c));
  return { bsl, ssl };
}
function buildStrategySignals(candles, cfg) {
  const n = candles.length;
  const signals = new Array(n).fill(null);
  const p = cfg.params;
  const atrSeries = atr(candles, 14);
  const closes = candles.map((c) => c.c);
  if (cfg.strategy === "emacross") {
    const fast = ema(closes, Math.max(2, p.fastEma));
    const slow = ema(closes, Math.max(3, p.slowEma));
    for (let i = 1; i < n; i++) {
      if (!Number.isFinite(fast[i]) || !Number.isFinite(slow[i]) || !Number.isFinite(atrSeries[i])) continue;
      const crossedUp = fast[i - 1] <= slow[i - 1] && fast[i] > slow[i];
      const crossedDown = fast[i - 1] >= slow[i - 1] && fast[i] < slow[i];
      const risk = atrSeries[i] * p.atrMult;
      if (risk <= 0) continue;
      if (crossedUp) signals[i] = { side: "buy", stop: candles[i].c - risk, target: candles[i].c + risk * p.rr, reason: "EMA cross up", ref: candles[i].c };
      if (crossedDown) signals[i] = { side: "sell", stop: candles[i].c + risk, target: candles[i].c - risk * p.rr, reason: "EMA cross down", ref: candles[i].c };
    }
    return signals;
  }
  if (cfg.strategy === "orderflow") {
    const look = Math.max(5, Math.round(p.lookback));
    const volAvg = sma(candles.map((c) => c.v), look);
    const highest = new Array(n).fill(NaN);
    const lowest = new Array(n).fill(NaN);
    for (let i = look; i < n; i++) {
      let hi = -Infinity;
      let lo = Infinity;
      for (let j = i - look; j < i; j++) {
        if (candles[j].h > hi) hi = candles[j].h;
        if (candles[j].l < lo) lo = candles[j].l;
      }
      highest[i] = hi;
      lowest[i] = lo;
    }
    for (let i = look; i < n; i++) {
      const c = candles[i];
      const range = c.h - c.l;
      if (range <= 0 || !Number.isFinite(volAvg[i]) || !Number.isFinite(atrSeries[i])) continue;
      const closePos = (c.c - c.l) / range;
      const volumeOk = c.v >= volAvg[i] * p.volMult;
      const risk = atrSeries[i] * p.atrMult;
      if (risk <= 0) continue;
      if (c.c > highest[i] && volumeOk && closePos > 0.6) {
        signals[i] = { side: "buy", stop: c.c - risk, target: c.c + risk * p.rr, reason: `Breakout ${look}b + volume ${(c.v / volAvg[i]).toFixed(1)}x`, ref: c.c };
      } else if (c.c < lowest[i] && volumeOk && closePos < 0.4) {
        signals[i] = { side: "sell", stop: c.c + risk, target: c.c - risk * p.rr, reason: `Breakdown ${look}b + volume ${(c.v / volAvg[i]).toFixed(1)}x`, ref: c.c };
      }
    }
    return signals;
  }
  if (cfg.strategy === "liquidity") {
    const look = Math.max(8, Math.round(p.lookback));
    const structureLook = Math.max(3, Math.min(8, Math.round(look / 2)));
    const maxWait = Math.min(12, Math.max(4, Math.round(p.atrMult * 8)));
    const sweeps = [];
    for (let i = look; i < n; i++) {
      const c = candles[i];
      const atrNow = atrSeries[i];
      if (!Number.isFinite(atrNow) || atrNow <= 0) continue;
      const { bsl, ssl } = liquidityLevels(candles, i, look);
      const range = c.h - c.l;
      if (range <= 0) continue;
      const closePos = (c.c - c.l) / range;
      const rejectionBuffer = atrNow * 0.08;
      if (Number.isFinite(ssl) && c.l < ssl - rejectionBuffer && c.c > ssl && closePos >= 0.45) {
        sweeps.push({ side: "buy", index: i, extreme: c.l, level: ssl, bias: higherTimeframeBias(candles, i) });
      } else if (Number.isFinite(bsl) && c.h > bsl + rejectionBuffer && c.c < bsl && closePos <= 0.55) {
        sweeps.push({ side: "sell", index: i, extreme: c.h, level: bsl, bias: higherTimeframeBias(candles, i) });
      }
      for (let s = sweeps.length - 1; s >= 0; s--) {
        const sweep = sweeps[s];
        if (i <= sweep.index || i - sweep.index > maxWait) {
          if (i - sweep.index > maxWait) sweeps.splice(s, 1);
          continue;
        }
        const bar = candles[i];
        const priorFrom = Math.max(sweep.index - structureLook, 0);
        let structure = sweep.side === "buy" ? -Infinity : Infinity;
        for (let j = priorFrom; j < sweep.index; j++) {
          structure = sweep.side === "buy" ? Math.max(structure, candles[j].h) : Math.min(structure, candles[j].l);
        }
        if (sweep.mssIndex && i > sweep.mssIndex) {
          const entry2 = sweep.entry;
          const touched = sweep.side === "buy" ? bar.l <= sweep.zoneHi && bar.h >= sweep.zoneLo && bar.c >= entry2 : bar.h >= sweep.zoneLo && bar.l <= sweep.zoneHi && bar.c <= entry2;
          if (touched) {
            signals[i] = { side: sweep.side, stop: sweep.stop, target: sweep.target, reason: `${sweep.side === "buy" ? "SSL" : "BSL"} sweep \u2192 ${sweep.side === "buy" ? "bullish" : "bearish"} MSS + displacement \u2192 ${sweep.hasFvg ? "FVG" : "order block"} retrace`, ref: entry2 };
            sweeps.splice(s, 1);
          }
          continue;
        }
        const body = Math.abs(bar.c - bar.o);
        const displacement = body >= atrNow * 0.5 && (sweep.side === "buy" ? bar.c > bar.o : bar.c < bar.o);
        const mss = sweep.side === "buy" ? bar.c > structure : bar.c < structure;
        const biasAllows = sweep.bias === "neutral" || (sweep.side === "buy" ? sweep.bias === "bullish" : sweep.bias === "bearish");
        if (!mss || !displacement || !biasAllows) continue;
        const fvgLo = sweep.side === "buy" && i >= 2 ? candles[i - 2].h : sweep.side === "sell" && i >= 2 ? candles[i].h : NaN;
        const fvgHi = sweep.side === "buy" && i >= 2 ? candles[i].l : sweep.side === "sell" && i >= 2 ? candles[i - 2].l : NaN;
        const hasFvg = Number.isFinite(fvgLo) && Number.isFinite(fvgHi) && fvgHi > fvgLo;
        const zoneLo = hasFvg ? Math.min(fvgLo, fvgHi) : Math.min(bar.o, bar.c);
        const zoneHi = hasFvg ? Math.max(fvgLo, fvgHi) : Math.max(bar.o, bar.c);
        if (!Number.isFinite(zoneLo) || !Number.isFinite(zoneHi) || zoneHi <= zoneLo) continue;
        const entry = (zoneLo + zoneHi) / 2;
        const stop = sweep.side === "buy" ? sweep.extreme - atrNow * 0.25 : sweep.extreme + atrNow * 0.25;
        const risk = Math.abs(entry - stop);
        if (risk <= 0 || !Number.isFinite(risk)) continue;
        const { bsl: bsl2, ssl: ssl2 } = liquidityLevels(candles, sweep.index, look * 2);
        const liquidityTarget = sweep.side === "buy" ? bsl2 : ssl2;
        const target = sweep.side === "buy" && liquidityTarget > entry + risk ? liquidityTarget : sweep.side === "sell" && liquidityTarget < entry - risk ? liquidityTarget : sweep.side === "buy" ? entry + risk * p.rr : entry - risk * p.rr;
        sweep.mssIndex = i;
        sweep.zoneLo = zoneLo;
        sweep.zoneHi = zoneHi;
        sweep.entry = entry;
        sweep.stop = stop;
        sweep.target = target;
        sweep.hasFvg = hasFvg;
      }
    }
    return signals;
  }
  if (cfg.strategy === "breakout") {
    const look = Math.max(5, Math.round(p.lookback));
    const volAvg = sma(candles.map((c) => c.v), look);
    for (let i = look; i < n; i++) {
      const c = candles[i];
      const range = c.h - c.l;
      const body = Math.abs(c.c - c.o);
      if (range <= 0 || !Number.isFinite(volAvg[i]) || !Number.isFinite(atrSeries[i])) continue;
      let priorHigh = -Infinity;
      let priorLow = Infinity;
      for (let j = i - look; j < i; j++) {
        priorHigh = Math.max(priorHigh, candles[j].h);
        priorLow = Math.min(priorLow, candles[j].l);
      }
      const bodyRatio = body / range;
      const closePos = (c.c - c.l) / range;
      const volumeOk = c.v >= volAvg[i] * p.volMult;
      const candleStrength = bodyRatio >= 0.55;
      if (!volumeOk || !candleStrength) continue;
      if (c.c > priorHigh && c.o <= priorHigh && closePos >= 0.7) {
        const stop = priorHigh - atrSeries[i] * Math.max(0.35, p.atrMult * 0.35);
        const risk = c.c - stop;
        if (risk > 0) {
          signals[i] = {
            side: "buy",
            stop,
            target: c.c + risk * p.rr,
            reason: `Bullish breakout ${look}b \xB7 body ${(bodyRatio * 100).toFixed(0)}%`,
            ref: c.c
          };
        }
      } else if (c.c < priorLow && c.o >= priorLow && closePos <= 0.3) {
        const stop = priorLow + atrSeries[i] * Math.max(0.35, p.atrMult * 0.35);
        const risk = stop - c.c;
        if (risk > 0) {
          signals[i] = {
            side: "sell",
            stop,
            target: c.c - risk * p.rr,
            reason: `Bearish breakout ${look}b \xB7 body ${(bodyRatio * 100).toFixed(0)}%`,
            ref: c.c
          };
        }
      }
    }
    return signals;
  }
  if (cfg.strategy === "imbalance") {
    const gaps = [];
    const maxAge = Math.max(10, Math.round(p.lookback)) * 2;
    for (let i = 2; i < n; i++) {
      const bar = candles[i];
      for (let g = gaps.length - 1; g >= 0; g--) {
        const gap = gaps[g];
        const mid = (gap.lo + gap.hi) / 2;
        if (i - gap.born > maxAge) {
          gaps.splice(g, 1);
          continue;
        }
        if (gap.side === "buy" && bar.l <= mid && bar.h >= gap.lo) {
          if (!signals[i] && Number.isFinite(atrSeries[i])) {
            const stop = Math.min(gap.lo, bar.l) - atrSeries[i] * 0.25;
            const entry = mid;
            signals[i] = { side: "buy", stop, target: entry + (entry - stop) * p.rr, reason: "FVG bullish retrace 50%", ref: entry };
          }
          gaps.splice(g, 1);
          continue;
        }
        if (gap.side === "sell" && bar.h >= mid && bar.l <= gap.hi) {
          if (!signals[i] && Number.isFinite(atrSeries[i])) {
            const stop = Math.max(gap.hi, bar.h) + atrSeries[i] * 0.25;
            const entry = mid;
            signals[i] = { side: "sell", stop, target: entry - (stop - entry) * p.rr, reason: "FVG bearish retrace 50%", ref: entry };
          }
          gaps.splice(g, 1);
          continue;
        }
        if (gap.side === "buy" && bar.c < gap.lo || gap.side === "sell" && bar.c > gap.hi) gaps.splice(g, 1);
      }
      const a = candles[i - 2];
      const c = candles[i];
      if (c.l > a.h) gaps.push({ side: "buy", lo: a.h, hi: c.l, born: i });
      if (c.h < a.l) gaps.push({ side: "sell", lo: c.h, hi: a.l, born: i });
      if (gaps.length > 6) gaps.shift();
    }
    return signals;
  }
  const { highs, lows } = pivots(candles, 2);
  const levels = [];
  let hiPtr = 0;
  let loPtr = 0;
  const tolerance = 6e-4;
  for (let i = 1; i < n; i++) {
    const bar = candles[i];
    while (hiPtr < highs.length && highs[hiPtr] < i - 1) {
      levels.push({ price: candles[highs[hiPtr]].h, kind: "res", broken: false, born: highs[hiPtr], tested: false });
      hiPtr++;
    }
    while (loPtr < lows.length && lows[loPtr] < i - 1) {
      levels.push({ price: candles[lows[loPtr]].l, kind: "sup", broken: false, born: lows[loPtr], tested: false });
      loPtr++;
    }
    if (levels.length > 12) levels.splice(0, levels.length - 12);
    for (const lv of levels) {
      if (i - lv.born > 240) continue;
      const near = Math.abs(bar.c - lv.price) / lv.price < tolerance * 3;
      if (lv.kind === "res") {
        if (!lv.broken && bar.c > lv.price * (1 + tolerance)) {
          lv.broken = true;
          lv.tested = false;
        } else if (lv.broken && !lv.tested && bar.l <= lv.price * (1 + tolerance) && bar.c > lv.price && near) {
          lv.tested = true;
          if (!signals[i] && Number.isFinite(atrSeries[i])) {
            const stop = lv.price - atrSeries[i] * Math.max(0.6, p.atrMult * 0.5);
            signals[i] = { side: "buy", stop, target: lv.price + (lv.price - stop) * p.rr, reason: `Retest resistance ${lv.price.toFixed(2)}`, ref: lv.price };
          }
        }
      } else {
        if (!lv.broken && bar.c < lv.price * (1 - tolerance)) {
          lv.broken = true;
          lv.tested = false;
        } else if (lv.broken && !lv.tested && bar.h >= lv.price * (1 - tolerance) && bar.c < lv.price && near) {
          lv.tested = true;
          if (!signals[i] && Number.isFinite(atrSeries[i])) {
            const stop = lv.price + atrSeries[i] * Math.max(0.6, p.atrMult * 0.5);
            signals[i] = { side: "sell", stop, target: lv.price - (stop - lv.price) * p.rr, reason: `Retest support ${lv.price.toFixed(2)}`, ref: lv.price };
          }
        }
      }
    }
  }
  return signals;
}

// server/autoTrade.ts
var AutoTradeError = class extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
    this.name = "AutoTradeError";
  }
};
var registry = /* @__PURE__ */ new Map();
function configId(config) {
  if (config.id) return config.id;
  return createHash("sha256").update(JSON.stringify(config)).digest("hex").slice(0, 24);
}
function sanitized(entry) {
  return { ...entry.status, processedSignalCount: entry.processed.size };
}
function assertConfig(config) {
  if (config.mode === "live")
    throw new AutoTradeError(
      "Auto-trade live ditolak: mode live belum di-arm.",
      "LIVE_MODE_NOT_ARMED"
    );
  if (!config.symbol || !Number.isFinite(config.maxSpread) || config.maxSpread < 0 || !Number.isInteger(config.maxPositions) || config.maxPositions < 1 || !Number.isFinite(config.dailyLossPct) || config.dailyLossPct < 0) {
    throw new AutoTradeError(
      "Konfigurasi auto-trade tidak valid.",
      "INVALID_CONFIG"
    );
  }
}
function startAutoTrade(config) {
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
  const entry = {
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
      error: null
    },
    processed: /* @__PURE__ */ new Set(),
    day: new Date(now).toISOString().slice(0, 10),
    dayStartBalance: NaN
  };
  registry.set(id, entry);
  return sanitized(entry);
}
function stopAutoTrade(id) {
  const entry = registry.get(id);
  if (!entry) return null;
  entry.status.state = "stopped";
  entry.status.error = null;
  return sanitized(entry);
}
function stopAutoTradeForUser(id, ownerId) {
  const entry = registry.get(id);
  if (!entry || entry.config.ownerId !== ownerId) return null;
  return stopAutoTrade(id);
}
function getAutoTradeStatusForUser(ownerId) {
  return [...registry.values()].filter((entry) => entry.config.ownerId === ownerId).map(sanitized);
}

// server/_core/voiceTranscription.ts
async function transcribeAudio(options) {
  try {
    const audioUrl = new URL(options.audioUrl);
    const blockedHost = /^(localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|::1|169\.254\.\d{1,3}\.\d{1,3})$/i.test(audioUrl.hostname);
    if (audioUrl.protocol !== "https:" || blockedHost) {
      return {
        error: "Audio URL must use a public HTTPS address",
        code: "INVALID_FORMAT"
      };
    }
    if (!ENV.forgeApiUrl) {
      return {
        error: "Voice transcription service is not configured",
        code: "SERVICE_ERROR",
        details: "MANUS_API_URL is not set"
      };
    }
    if (!ENV.forgeApiKey) {
      return {
        error: "Voice transcription service authentication is missing",
        code: "SERVICE_ERROR",
        details: "MANUS_API_KEY is not set"
      };
    }
    let audioBuffer;
    let mimeType;
    try {
      const response2 = await fetch(audioUrl, { redirect: "error" });
      if (!response2.ok) {
        return {
          error: "Failed to download audio file",
          code: "INVALID_FORMAT",
          details: `HTTP ${response2.status}: ${response2.statusText}`
        };
      }
      audioBuffer = Buffer.from(await response2.arrayBuffer());
      mimeType = response2.headers.get("content-type") || "audio/mpeg";
      const sizeMB = audioBuffer.length / (1024 * 1024);
      if (sizeMB > 16) {
        return {
          error: "Audio file exceeds maximum size limit",
          code: "FILE_TOO_LARGE",
          details: `File size is ${sizeMB.toFixed(2)}MB, maximum allowed is 16MB`
        };
      }
    } catch (error) {
      return {
        error: "Failed to fetch audio file",
        code: "SERVICE_ERROR",
        details: error instanceof Error ? error.message : "Unknown error"
      };
    }
    const formData = new FormData();
    const filename = `audio.${getFileExtension(mimeType)}`;
    const audioBlob = new Blob([new Uint8Array(audioBuffer)], { type: mimeType });
    formData.append("file", audioBlob, filename);
    formData.append("model", "whisper-1");
    formData.append("response_format", "verbose_json");
    const prompt = options.prompt || (options.language ? `Transcribe the user's voice to text, the user's working language is ${getLanguageName(options.language)}` : "Transcribe the user's voice to text");
    formData.append("prompt", prompt);
    const baseUrl = ENV.forgeApiUrl.endsWith("/") ? ENV.forgeApiUrl : `${ENV.forgeApiUrl}/`;
    const fullUrl = new URL(
      "v1/audio/transcriptions",
      baseUrl
    ).toString();
    const response = await fetch(fullUrl, {
      method: "POST",
      headers: {
        authorization: `Bearer ${ENV.forgeApiKey}`,
        "Accept-Encoding": "identity"
      },
      body: formData
    });
    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      return {
        error: "Transcription service request failed",
        code: "TRANSCRIPTION_FAILED",
        details: `${response.status} ${response.statusText}${errorText ? `: ${errorText}` : ""}`
      };
    }
    const whisperResponse = await response.json();
    if (!whisperResponse.text || typeof whisperResponse.text !== "string") {
      return {
        error: "Invalid transcription response",
        code: "SERVICE_ERROR",
        details: "Transcription service returned an invalid response format"
      };
    }
    return whisperResponse;
  } catch (error) {
    return {
      error: "Voice transcription failed",
      code: "SERVICE_ERROR",
      details: error instanceof Error ? error.message : "An unexpected error occurred"
    };
  }
}
function getFileExtension(mimeType) {
  const mimeToExt = {
    "audio/webm": "webm",
    "audio/mp3": "mp3",
    "audio/mpeg": "mp3",
    "audio/wav": "wav",
    "audio/wave": "wav",
    "audio/ogg": "ogg",
    "audio/m4a": "m4a",
    "audio/mp4": "m4a"
  };
  return mimeToExt[mimeType] || "audio";
}
function getLanguageName(langCode) {
  const langMap = {
    "en": "English",
    "es": "Spanish",
    "fr": "French",
    "de": "German",
    "it": "Italian",
    "pt": "Portuguese",
    "ru": "Russian",
    "ja": "Japanese",
    "ko": "Korean",
    "zh": "Chinese",
    "ar": "Arabic",
    "hi": "Hindi",
    "nl": "Dutch",
    "pl": "Polish",
    "tr": "Turkish",
    "sv": "Swedish",
    "da": "Danish",
    "no": "Norwegian",
    "fi": "Finnish"
  };
  return langMap[langCode] || langCode;
}

// server/direct/bybit.ts
import { createHmac } from "node:crypto";
import { z as z3 } from "zod";
var BASE_URL = {
  demo: "https://api-demo.bybit.com",
  live: "https://api.bybit.com"
};
var RECV_WINDOW = "5000";
var BybitError = class extends Error {
  constructor(message, code, retCode) {
    super(message);
    this.code = code;
    this.retCode = retCode;
    this.name = "BybitError";
  }
};
function bybitSignature(secret, timestamp2, apiKey, recvWindow, payload) {
  return createHmac("sha256", secret).update(`${timestamp2}${apiKey}${recvWindow}${payload}`).digest("hex");
}
function toNumber(value) {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : NaN;
}
function roundToStep(value, step) {
  if (!Number.isFinite(value) || !Number.isFinite(step) || step <= 0) return NaN;
  const decimals = Math.max(0, (String(step).split(".")[1] ?? "").length);
  return Number((Math.floor(value / step + 1e-9) * step).toFixed(decimals));
}
var envelope = z3.object({
  retCode: z3.number().int(),
  retMsg: z3.string(),
  result: z3.unknown().optional()
});
async function send(baseUrl, method, path, query = {}, body, credentials) {
  const search = new URLSearchParams(query).toString();
  const payload = body ? JSON.stringify(body) : search;
  const url = `${baseUrl}${path}${search ? `?${search}` : ""}`;
  const headers = { Accept: "application/json" };
  if (body) headers["Content-Type"] = "application/json";
  if (credentials) {
    const timestamp2 = Date.now().toString();
    headers["X-BAPI-API-KEY"] = credentials.apiKey;
    headers["X-BAPI-TIMESTAMP"] = timestamp2;
    headers["X-BAPI-RECV-WINDOW"] = RECV_WINDOW;
    headers["X-BAPI-SIGN"] = bybitSignature(
      credentials.apiSecret,
      timestamp2,
      credentials.apiKey,
      RECV_WINDOW,
      payload
    );
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12e3);
  try {
    const response = await fetch(url, {
      method,
      headers,
      body: body ? payload : void 0,
      signal: controller.signal
    });
    if (!response.ok) {
      throw new BybitError(
        `Bybit menolak request (HTTP ${response.status}).`,
        `BYBIT_HTTP_${response.status}`
      );
    }
    const parsed = envelope.safeParse(await response.json());
    if (!parsed.success) {
      throw new BybitError("Respons Bybit tidak valid.", "BYBIT_INVALID_RESPONSE");
    }
    if (parsed.data.retCode !== 0) {
      throw new BybitError(
        `Bybit: ${parsed.data.retMsg}`,
        "BYBIT_REJECTED",
        parsed.data.retCode
      );
    }
    return parsed.data.result;
  } catch (error) {
    if (error instanceof BybitError) throw error;
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new BybitError("Bybit timeout.", "BYBIT_TIMEOUT");
    }
    throw new BybitError("Bybit tidak dapat dihubungi.", "BYBIT_UNAVAILABLE");
  } finally {
    clearTimeout(timer);
  }
}
var instrumentSchema = z3.object({
  symbol: z3.string(),
  status: z3.string(),
  priceFilter: z3.object({ tickSize: z3.string() }),
  lotSizeFilter: z3.object({
    qtyStep: z3.string(),
    minOrderQty: z3.string(),
    maxOrderQty: z3.string()
  })
});
var ASSET_CLASS = {
  XAUTUSDT: "xau",
  PAXGUSDT: "xau",
  BTCUSDT: "btc"
};
var SUPPORTED_DIRECT_SYMBOLS = Object.keys(ASSET_CLASS);
async function getDirectInstruments(environment) {
  const base = BASE_URL[environment];
  const results = [];
  for (const symbol of SUPPORTED_DIRECT_SYMBOLS) {
    let info;
    let ticker;
    try {
      [info, ticker] = await Promise.all([
        send(base, "GET", "/v5/market/instruments-info", { category: "linear", symbol }),
        send(base, "GET", "/v5/market/tickers", { category: "linear", symbol })
      ]);
    } catch {
      continue;
    }
    const list = z3.object({ list: z3.array(instrumentSchema) }).safeParse(info);
    const tickers = z3.object({
      list: z3.array(
        z3.object({
          bid1Price: z3.string(),
          ask1Price: z3.string(),
          lastPrice: z3.string(),
          markPrice: z3.string().optional()
        })
      )
    }).safeParse(ticker);
    const item = list.success ? list.data.list[0] : void 0;
    if (!item) continue;
    const price = tickers.success ? tickers.data.list[0] : void 0;
    results.push({
      symbol: item.symbol,
      assetClass: ASSET_CLASS[item.symbol] ?? "btc",
      status: item.status,
      tickSize: toNumber(item.priceFilter.tickSize),
      qtyStep: toNumber(item.lotSizeFilter.qtyStep),
      minQty: toNumber(item.lotSizeFilter.minOrderQty),
      maxQty: toNumber(item.lotSizeFilter.maxOrderQty),
      bid: price ? toNumber(price.bid1Price) : null,
      ask: price ? toNumber(price.ask1Price) : null,
      last: price ? toNumber(price.lastPrice) : null,
      mark: price && price.markPrice ? toNumber(price.markPrice) : null
    });
  }
  return results;
}
var INTERVAL = { "1m": "1", "5m": "5", "15m": "15", "1h": "60" };
async function getDirectCandles(environment, symbol, timeframe, limit = 240) {
  const result = await send(BASE_URL[environment], "GET", "/v5/market/kline", {
    category: "linear",
    symbol,
    interval: INTERVAL[timeframe] ?? "5",
    limit: String(Math.min(1e3, Math.max(3, limit)))
  });
  const parsed = z3.object({ list: z3.array(z3.array(z3.string())) }).safeParse(result);
  if (!parsed.success) throw new BybitError("Data candle Bybit tidak valid.", "BYBIT_INVALID_CANDLES");
  return parsed.data.list.map((row) => ({
    t: Number(row[0]),
    o: toNumber(row[1]),
    h: toNumber(row[2]),
    l: toNumber(row[3]),
    c: toNumber(row[4]),
    v: toNumber(row[5])
  })).filter((row) => [row.t, row.o, row.h, row.l, row.c].every(Number.isFinite)).sort((a, b) => a.t - b.t);
}
var walletSchema = z3.object({
  list: z3.array(
    z3.object({
      totalEquity: z3.string(),
      totalWalletBalance: z3.string(),
      totalAvailableBalance: z3.string(),
      coin: z3.array(
        z3.object({
          coin: z3.string(),
          walletBalance: z3.string(),
          equity: z3.string().optional(),
          unrealisedPnl: z3.string().optional()
        })
      ).optional()
    })
  )
});
async function getDirectAccount(credentials) {
  const result = await send(
    BASE_URL[credentials.environment],
    "GET",
    "/v5/account/wallet-balance",
    { accountType: "UNIFIED" },
    void 0,
    credentials
  );
  const parsed = walletSchema.safeParse(result);
  if (!parsed.success || parsed.data.list.length === 0) {
    throw new BybitError("Data akun Bybit tidak valid.", "BYBIT_INVALID_ACCOUNT");
  }
  const wallet = parsed.data.list[0];
  const usdt = wallet.coin?.find((item) => item.coin === "USDT");
  return {
    environment: credentials.environment,
    equity: toNumber(wallet.totalEquity),
    walletBalance: toNumber(wallet.totalWalletBalance),
    availableBalance: toNumber(wallet.totalAvailableBalance),
    usdt: usdt ? toNumber(usdt.walletBalance) : 0
  };
}
var positionSchema2 = z3.object({
  symbol: z3.string(),
  side: z3.string(),
  size: z3.string(),
  avgPrice: z3.string(),
  markPrice: z3.string(),
  unrealisedPnl: z3.string(),
  stopLoss: z3.string().optional(),
  takeProfit: z3.string().optional(),
  positionIdx: z3.number().optional()
});
async function getDirectPositions(credentials, symbol) {
  const result = await send(
    BASE_URL[credentials.environment],
    "GET",
    "/v5/position/list",
    { category: "linear", ...symbol ? { symbol } : {} },
    void 0,
    credentials
  );
  const parsed = z3.object({ list: z3.array(positionSchema2) }).safeParse(result);
  if (!parsed.success) throw new BybitError("Data posisi Bybit tidak valid.", "BYBIT_INVALID_POSITIONS");
  return parsed.data.list.map((position) => ({
    symbol: position.symbol,
    side: position.side.toLowerCase() === "sell" ? "sell" : "buy",
    size: toNumber(position.size),
    entryPrice: toNumber(position.avgPrice),
    markPrice: toNumber(position.markPrice),
    unrealisedPnl: toNumber(position.unrealisedPnl),
    stopLoss: position.stopLoss ? toNumber(position.stopLoss) : null,
    takeProfit: position.takeProfit ? toNumber(position.takeProfit) : null
  })).filter((position) => position.size > 0);
}
async function placeDirectOrder(credentials, order) {
  const body = {
    category: "linear",
    symbol: order.symbol,
    side: order.side === "buy" ? "Buy" : "Sell",
    orderType: "Market",
    qty: String(order.qty),
    positionIdx: 0,
    orderLinkId: order.orderLinkId
  };
  if (order.reduceOnly) body.reduceOnly = true;
  if (!order.reduceOnly && order.stopLoss) body.stopLoss = String(order.stopLoss);
  if (!order.reduceOnly && order.takeProfit) body.takeProfit = String(order.takeProfit);
  const result = await send(
    BASE_URL[credentials.environment],
    "POST",
    "/v5/order/create",
    {},
    body,
    credentials
  );
  const parsed = z3.object({ orderId: z3.string(), orderLinkId: z3.string().optional() }).safeParse(result);
  if (!parsed.success) throw new BybitError("Respons order Bybit tidak valid.", "BYBIT_INVALID_ORDER");
  return {
    orderId: parsed.data.orderId,
    orderLinkId: parsed.data.orderLinkId ?? order.orderLinkId,
    symbol: order.symbol,
    side: order.side,
    qty: order.qty
  };
}

// server/direct/service.ts
import { randomUUID } from "node:crypto";

// server/direct/store.ts
import { and as and2, desc as desc2, eq as eq2, isNull, lt, or } from "drizzle-orm";

// server/direct/crypto.ts
import { createCipheriv, createDecipheriv, createHash as createHash2, randomBytes } from "node:crypto";
var VERSION = "v1";
var SecretBoxError = class extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
    this.name = "SecretBoxError";
  }
};
function encryptionKey() {
  const raw = ENV.exchangeEncryptionKey;
  if (!raw) {
    throw new SecretBoxError(
      "EXCHANGE_ENCRYPTION_KEY belum dikonfigurasi pada server.",
      "KEY_NOT_CONFIGURED"
    );
  }
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new SecretBoxError(
      "EXCHANGE_ENCRYPTION_KEY harus berupa base64 32 byte.",
      "KEY_INVALID"
    );
  }
  return key;
}
function sealSecret(plain, associatedData) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from(associatedData, "utf8"));
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    VERSION,
    iv.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url")
  ].join(".");
}
function openSecret(sealed, associatedData) {
  const parts = sealed.split(".");
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new SecretBoxError("Format secret tersimpan tidak valid.", "SECRET_INVALID");
  }
  const [, ivPart, tagPart, dataPart] = parts;
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      encryptionKey(),
      Buffer.from(ivPart, "base64url")
    );
    decipher.setAAD(Buffer.from(associatedData, "utf8"));
    decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(dataPart, "base64url")),
      decipher.final()
    ]);
    return plain.toString("utf8");
  } catch {
    throw new SecretBoxError(
      "Secret exchange tidak dapat dibuka (key salah atau data berubah).",
      "SECRET_UNREADABLE"
    );
  }
}
function keyFingerprint(apiKey) {
  return createHash2("sha256").update(apiKey).digest("hex").slice(0, 12);
}

// server/direct/store.ts
var DirectStoreError = class extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
    this.name = "DirectStoreError";
  }
};
async function requireDb() {
  const db = await getDb();
  if (!db) {
    throw new DirectStoreError(
      "Database belum dikonfigurasi; direct trading membutuhkan DATABASE_URL.",
      "DATABASE_REQUIRED"
    );
  }
  return db;
}
function aad(userId, exchange, environment) {
  return `${userId}:${exchange}:${environment}`;
}
async function saveExchangeAccount(input) {
  const db = await requireDb();
  const bound = aad(input.userId, input.exchange, input.environment);
  const apiKeySealed = sealSecret(input.apiKey, bound);
  const apiSecretSealed = sealSecret(input.apiSecret, bound);
  const fingerprint = keyFingerprint(input.apiKey);
  await db.insert(exchangeAccounts).values({
    userId: input.userId,
    exchange: input.exchange,
    environment: input.environment,
    label: input.label,
    apiKeySealed,
    apiSecretSealed,
    keyFingerprint: fingerprint
  }).onDuplicateKeyUpdate({
    set: { label: input.label, apiKeySealed, apiSecretSealed, keyFingerprint: fingerprint }
  });
  return { label: input.label, keyFingerprint: fingerprint, environment: input.environment };
}
async function getExchangeAccount(userId, environment) {
  const db = await requireDb();
  const rows = await db.select().from(exchangeAccounts).where(
    and2(
      eq2(exchangeAccounts.userId, userId),
      eq2(exchangeAccounts.exchange, "bybit"),
      eq2(exchangeAccounts.environment, environment)
    )
  ).limit(1);
  const row = rows[0];
  if (!row) return null;
  const bound = aad(row.userId, row.exchange, row.environment);
  return {
    id: row.id,
    userId: row.userId,
    exchange: row.exchange,
    environment: row.environment,
    label: row.label,
    keyFingerprint: row.keyFingerprint,
    apiKey: openSecret(row.apiKeySealed, bound),
    apiSecret: openSecret(row.apiSecretSealed, bound)
  };
}
async function listExchangeAccounts(userId) {
  const db = await requireDb();
  return db.select({
    environment: exchangeAccounts.environment,
    label: exchangeAccounts.label,
    keyFingerprint: exchangeAccounts.keyFingerprint,
    updatedAt: exchangeAccounts.updatedAt
  }).from(exchangeAccounts).where(eq2(exchangeAccounts.userId, userId));
}
async function deleteExchangeAccount(userId, environment) {
  const db = await requireDb();
  await db.delete(exchangeAccounts).where(
    and2(
      eq2(exchangeAccounts.userId, userId),
      eq2(exchangeAccounts.exchange, "bybit"),
      eq2(exchangeAccounts.environment, environment)
    )
  );
}
async function upsertAutoConfig(values) {
  const db = await requireDb();
  await db.insert(directAutoConfigs).values(values).onDuplicateKeyUpdate({
    set: {
      state: values.state ?? "stopped",
      lastReason: values.lastReason ?? null,
      lastError: null
    }
  });
}
async function updateAutoConfig(id, patch) {
  const db = await requireDb();
  await db.update(directAutoConfigs).set(patch).where(eq2(directAutoConfigs.id, id));
}
async function getAutoConfig(id) {
  const db = await requireDb();
  const rows = await db.select().from(directAutoConfigs).where(eq2(directAutoConfigs.id, id)).limit(1);
  return rows[0] ?? null;
}
async function listAutoConfigs(userId) {
  const db = await requireDb();
  return db.select().from(directAutoConfigs).where(eq2(directAutoConfigs.userId, userId)).orderBy(desc2(directAutoConfigs.updatedAt)).limit(20);
}
async function listRunningAutoConfigs(limit = 25) {
  const db = await requireDb();
  return db.select().from(directAutoConfigs).where(eq2(directAutoConfigs.state, "running")).orderBy(directAutoConfigs.updatedAt).limit(limit);
}
async function claimAutoConfig(id, token, leaseUntil) {
  const db = await requireDb();
  const result = await db.update(directAutoConfigs).set({ leaseToken: token, leaseUntil }).where(
    and2(
      eq2(directAutoConfigs.id, id),
      eq2(directAutoConfigs.state, "running"),
      or(isNull(directAutoConfigs.leaseUntil), lt(directAutoConfigs.leaseUntil, Date.now()))
    )
  );
  return Number(result.affectedRows ?? 0) === 1;
}
async function releaseAutoConfig(id, token) {
  const db = await requireDb();
  await db.update(directAutoConfigs).set({ leaseToken: null, leaseUntil: null }).where(and2(eq2(directAutoConfigs.id, id), eq2(directAutoConfigs.leaseToken, token)));
}
async function logDirectOrder(entry) {
  const db = await requireDb();
  await db.insert(directOrderLogs).values(entry);
}
async function listDirectOrderLogs(userId, limit = 25) {
  const db = await requireDb();
  return db.select().from(directOrderLogs).where(eq2(directOrderLogs.userId, userId)).orderBy(desc2(directOrderLogs.createdAt)).limit(limit);
}

// server/direct/service.ts
var DirectTradeError = class extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
    this.name = "DirectTradeError";
  }
};
function assertEnvironmentAllowed(environment) {
  if (environment === "live" && !ENV.directLiveEnabled) {
    throw new DirectTradeError(
      "Trading Live direct dinonaktifkan. Aktifkan DIRECT_LIVE_ENABLED=true hanya setelah uji Demo stabil.",
      "LIVE_DISABLED"
    );
  }
}
function credentialsOf(account) {
  if (!account) {
    throw new DirectTradeError(
      "Akun exchange belum terhubung. Simpan API key Bybit terlebih dahulu.",
      "ACCOUNT_NOT_CONNECTED"
    );
  }
  return {
    apiKey: account.apiKey,
    apiSecret: account.apiSecret,
    environment: account.environment
  };
}
async function connectExchange(input) {
  const credentials = {
    apiKey: input.apiKey.trim(),
    apiSecret: input.apiSecret.trim(),
    environment: input.environment
  };
  if (credentials.apiKey.length < 8 || credentials.apiSecret.length < 8) {
    throw new DirectTradeError("API key/secret terlalu pendek.", "INVALID_CREDENTIALS");
  }
  const account = await getDirectAccount(credentials);
  await saveExchangeAccount({
    userId: input.userId,
    exchange: "bybit",
    environment: input.environment,
    label: input.label,
    apiKey: credentials.apiKey,
    apiSecret: credentials.apiSecret
  });
  return {
    environment: input.environment,
    label: input.label,
    equity: account.equity,
    availableBalance: account.availableBalance
  };
}
async function disconnectExchange(userId, environment) {
  await deleteExchangeAccount(userId, environment);
  return { ok: true };
}
async function getDirectOverview(userId, environment) {
  const [accounts, account] = await Promise.all([
    listExchangeAccounts(userId),
    getExchangeAccount(userId, environment).catch(() => null)
  ]);
  if (!account) {
    return {
      connected: false,
      environment,
      liveEnabled: ENV.directLiveEnabled,
      accounts
    };
  }
  const credentials = credentialsOf(account);
  const [balance, positions] = await Promise.all([
    getDirectAccount(credentials),
    getDirectPositions(credentials)
  ]);
  return {
    connected: true,
    environment,
    liveEnabled: ENV.directLiveEnabled,
    label: account.label,
    keyFingerprint: account.keyFingerprint,
    accounts,
    balance,
    positions
  };
}
async function getDirectMarket(environment) {
  return getDirectInstruments(environment);
}
var confirmations = /* @__PURE__ */ new Map();
function issueDirectConfirmation(userId, payload) {
  const token = `${randomUUID()}${randomUUID().replaceAll("-", "")}`;
  const expiresAt = Date.now() + 9e4;
  confirmations.set(token, { userId, payload, expiresAt });
  return { token, expiresAt };
}
function consumeDirectConfirmation(userId, token, payload) {
  const stored = confirmations.get(token);
  confirmations.delete(token);
  return Boolean(
    stored && stored.userId === userId && stored.expiresAt > Date.now() && JSON.stringify(stored.payload) === JSON.stringify(payload)
  );
}
function instrumentOf(instruments, symbol) {
  const instrument = instruments.find((item) => item.symbol === symbol);
  if (!instrument) {
    throw new DirectTradeError("Simbol tidak didukung untuk direct trading.", "UNSUPPORTED_SYMBOL");
  }
  return instrument;
}
function validateOrderShape(instrument, order) {
  const { qty, side, stopLoss, takeProfit } = order;
  if (instrument.status !== "Trading" || !Number.isFinite(instrument.tickSize) || instrument.tickSize <= 0 || !Number.isFinite(instrument.qtyStep) || instrument.qtyStep <= 0 || !Number.isFinite(instrument.minQty) || !Number.isFinite(instrument.maxQty) || instrument.minQty <= 0 || instrument.maxQty < instrument.minQty) {
    throw new DirectTradeError("Instrumen exchange tidak sedang tradeable.", "INSTRUMENT_NOT_TRADEABLE");
  }
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new DirectTradeError("Quantity tidak valid.", "INVALID_QTY");
  }
  const rounded = roundToStep(qty, instrument.qtyStep);
  if (!Number.isFinite(rounded) || rounded < instrument.minQty || rounded > instrument.maxQty) {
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
  if (takeProfit !== null && (!Number.isFinite(takeProfit) || takeProfit <= 0)) {
    throw new DirectTradeError("Take profit tidak valid.", "INVALID_TARGET");
  }
  if (side === "buy" && stopLoss !== null && stopLoss >= reference) {
    throw new DirectTradeError("Stop loss BUY harus di bawah harga ask.", "INVALID_STOP");
  }
  if (side === "sell" && stopLoss !== null && stopLoss <= reference) {
    throw new DirectTradeError("Stop loss SELL harus di atas harga bid.", "INVALID_STOP");
  }
  if (side === "buy" && takeProfit !== null && takeProfit <= reference) {
    throw new DirectTradeError("Take profit BUY harus di atas harga ask.", "INVALID_TARGET");
  }
  if (side === "sell" && takeProfit !== null && takeProfit >= reference) {
    throw new DirectTradeError("Take profit SELL harus di bawah harga bid.", "INVALID_TARGET");
  }
  const notional = rounded * reference;
  if (notional > ENV.directMaxNotionalUsdt) {
    throw new DirectTradeError(
      `Notional ${notional.toFixed(2)} USDT melebihi batas ${ENV.directMaxNotionalUsdt} USDT.`,
      "NOTIONAL_LIMIT"
    );
  }
  return { qty: rounded, notional, reference };
}
async function placeOrder(userId, input) {
  assertEnvironmentAllowed(input.environment);
  const account = await getExchangeAccount(userId, input.environment);
  const credentials = credentialsOf(account);
  const instruments = await getDirectInstruments(input.environment);
  const instrument = instrumentOf(instruments, input.symbol);
  const { qty } = validateOrderShape(instrument, input);
  const payload = {
    environment: input.environment,
    symbol: input.symbol,
    side: input.side,
    qty,
    stopLoss: input.stopLoss,
    takeProfit: input.takeProfit
  };
  if (input.environment === "live" && (!input.liveConfirmation || !consumeDirectConfirmation(userId, input.liveConfirmation, payload))) {
    throw new DirectTradeError(
      "Order Live memerlukan konfirmasi server yang valid.",
      "LIVE_CONFIRMATION_REQUIRED"
    );
  }
  const orderLinkId = `xauterm_${randomUUID().replaceAll("-", "").slice(0, 30)}`;
  try {
    const result = await placeDirectOrder(credentials, {
      symbol: payload.symbol,
      side: payload.side,
      qty,
      stopLoss: payload.stopLoss,
      takeProfit: payload.takeProfit,
      orderLinkId
    });
    await logDirectOrder({
      userId,
      environment: payload.environment,
      symbol: payload.symbol,
      side: payload.side,
      qty,
      stopLoss: payload.stopLoss,
      takeProfit: payload.takeProfit,
      exchangeOrderId: result.orderId,
      status: "submitted"
    });
    return result;
  } catch (error) {
    await logDirectOrder({
      userId,
      environment: payload.environment,
      symbol: payload.symbol,
      side: payload.side,
      qty,
      stopLoss: payload.stopLoss,
      takeProfit: payload.takeProfit,
      status: "rejected",
      message: error instanceof Error ? error.message.slice(0, 500) : "order gagal"
    }).catch(() => void 0);
    throw error;
  }
}
async function closePosition(userId, input) {
  assertEnvironmentAllowed(input.environment);
  const account = await getExchangeAccount(userId, input.environment);
  const credentials = credentialsOf(account);
  const positions = await getDirectPositions(credentials, input.symbol);
  const position = positions[0];
  if (!position) throw new DirectTradeError("Tidak ada posisi untuk ditutup.", "NO_POSITION");
  const payload = {
    environment: input.environment,
    symbol: position.symbol,
    side: position.side === "buy" ? "sell" : "buy",
    qty: position.size,
    stopLoss: null,
    takeProfit: null
  };
  if (input.environment === "live" && (!input.liveConfirmation || !consumeDirectConfirmation(userId, input.liveConfirmation, payload))) {
    throw new DirectTradeError(
      "Close Live memerlukan konfirmasi server yang valid.",
      "LIVE_CONFIRMATION_REQUIRED"
    );
  }
  const result = await placeDirectOrder(credentials, {
    symbol: position.symbol,
    side: payload.side,
    qty: position.size,
    stopLoss: null,
    takeProfit: null,
    orderLinkId: `xauterm_close_${randomUUID().replaceAll("-", "").slice(0, 24)}`,
    reduceOnly: true
  });
  await logDirectOrder({
    userId,
    environment: input.environment,
    symbol: position.symbol,
    side: payload.side,
    qty: position.size,
    status: "closed",
    exchangeOrderId: result.orderId
  });
  return result;
}
async function getOrderLogs(userId) {
  return listDirectOrderLogs(userId);
}
async function startAutoTrade2(input) {
  assertEnvironmentAllowed(input.environment);
  const account = await getExchangeAccount(input.userId, input.environment);
  credentialsOf(account);
  const id = `direct_${input.userId}_${input.environment}_${input.symbol}_${input.timeframe}`.slice(0, 80);
  await upsertAutoConfig({
    id,
    userId: input.userId,
    exchange: "bybit",
    environment: input.environment,
    symbol: input.symbol,
    timeframe: input.timeframe,
    strategy: input.strategy.strategy,
    params: JSON.stringify(input.strategy.params),
    bars: Math.min(1e3, Math.max(60, input.strategy.bars)),
    balance: input.strategy.balance,
    spread: input.strategy.spread,
    commissionPerLot: input.strategy.commissionPerLot,
    maxSpread: input.maxSpread,
    maxPositions: input.maxPositions,
    dailyLossPct: input.dailyLossPct,
    riskPct: input.riskPct,
    state: "running",
    lastReason: "menunggu tick pertama"
  });
  return getAutoConfig(id);
}
async function stopAutoTrade2(userId, id) {
  const config = await getAutoConfig(id);
  if (!config || config.userId !== userId) {
    throw new DirectTradeError("Konfigurasi auto-trade tidak ditemukan.", "NOT_FOUND");
  }
  await updateAutoConfig(id, { state: "stopped", lastReason: "dihentikan oleh user" });
  return { ok: true };
}
async function getAutoTradeStatus(userId) {
  return listAutoConfigs(userId);
}
function configToBacktest(config) {
  return {
    strategy: config.strategy,
    params: JSON.parse(config.params),
    interval: config.timeframe,
    bars: config.bars,
    balance: config.balance,
    spread: config.spread,
    commissionPerLot: config.commissionPerLot
  };
}
function signalQty(equity, riskPct, signal, instrument) {
  const stopDistance = Math.abs(signal.ref - signal.stop);
  if (!Number.isFinite(stopDistance) || stopDistance <= 0) return null;
  const riskCash = equity * riskPct / 100;
  if (!Number.isFinite(riskCash) || riskCash <= 0) return null;
  const raw = riskCash / stopDistance;
  const clamped = Math.min(instrument.maxQty, Math.max(instrument.minQty, raw));
  const qty = roundToStep(clamped, instrument.qtyStep);
  if (!Number.isFinite(qty) || qty < instrument.minQty) return null;
  const price = instrument.ask ?? instrument.mark ?? 0;
  if (price > 0 && qty * price > ENV.directMaxNotionalUsdt) return null;
  return qty;
}
async function tickOne(config) {
  const patch = {
    lastTickAt: Date.now(),
    lastError: null
  };
  try {
    if (config.environment === "live" && !ENV.directLiveEnabled) {
      patch.lastReason = "Live direct dinonaktifkan server";
      return patch;
    }
    const account = await getExchangeAccount(config.userId, config.environment);
    const credentials = credentialsOf(account);
    const timeframe = config.timeframe;
    const candles = await getDirectCandles(
      credentials.environment,
      config.symbol,
      timeframe,
      config.bars
    );
    if (candles.length < 5) {
      patch.lastReason = "belum cukup candle";
      return patch;
    }
    const closed = candles.slice(0, -1);
    const barTime = closed[closed.length - 1].t;
    if (config.lastProcessedBar !== null && barTime <= config.lastProcessedBar) {
      patch.lastReason = "menunggu candle tertutup berikutnya";
      return patch;
    }
    const signals = buildStrategySignals(closed, configToBacktest(config));
    const signal = signals[signals.length - 1];
    if (!signal) {
      patch.lastReason = "tidak ada signal";
      return patch;
    }
    const instruments = await getDirectInstruments(credentials.environment);
    const instrument = instruments.find((item) => item.symbol === config.symbol);
    if (!instrument) {
      patch.lastReason = "instrumen tidak tersedia";
      return patch;
    }
    const bid = instrument.bid;
    const ask = instrument.ask;
    if (bid === null || ask === null || !Number.isFinite(bid) || !Number.isFinite(ask)) {
      patch.lastReason = "quote tidak tersedia";
      return patch;
    }
    if (ask - bid > config.maxSpread) {
      patch.lastReason = "spread melebihi batas";
      return patch;
    }
    const [balance, positions] = await Promise.all([
      getDirectAccount(credentials),
      getDirectPositions(credentials, config.symbol)
    ]);
    const dayKey = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    let dayStartEquity = config.dayStartEquity;
    if (config.dayKey !== dayKey || dayStartEquity === null) {
      dayStartEquity = balance.equity;
      patch.dayKey = dayKey;
      patch.dayStartEquity = dayStartEquity;
    }
    if (config.dailyLossPct > 0 && balance.equity <= dayStartEquity * (1 - config.dailyLossPct / 100)) {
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
    const orderLinkId = `xauterm_auto_${config.id.slice(-18)}_${barTime}`.slice(0, 36);
    const result = await placeDirectOrder(credentials, {
      symbol: config.symbol,
      side: signal.side,
      qty,
      stopLoss: signal.stop,
      takeProfit: signal.target,
      orderLinkId
    });
    patch.lastProcessedBar = barTime;
    patch.orderCount = config.orderCount + 1;
    patch.lastOrderAt = Date.now();
    await logDirectOrder({
      userId: config.userId,
      configId: config.id,
      environment: credentials.environment,
      symbol: config.symbol,
      side: signal.side,
      qty,
      stopLoss: signal.stop,
      takeProfit: signal.target,
      exchangeOrderId: result.orderId,
      status: "submitted",
      message: "auto-trade"
    });
    patch.lastReason = `order ${signal.side} ${qty} dikirim`;
    return patch;
  } catch (error) {
    patch.lastError = error instanceof Error ? error.message.slice(0, 500) : "auto-trade gagal";
    patch.lastReason = "error; dicoba pada tick berikutnya";
    return patch;
  }
}
async function tickAutoTrade(options) {
  let configs;
  if (options?.configId) {
    const config = await getAutoConfig(options.configId);
    configs = config ? [config] : [];
  } else {
    configs = await listRunningAutoConfigs();
  }
  if (options?.userId) {
    configs = configs.filter((config) => config.userId === options.userId);
  }
  const results = [];
  for (const config of configs) {
    const leaseToken = randomUUID();
    const claimed = await claimAutoConfig(config.id, leaseToken, Date.now() + 18e4);
    if (!claimed) {
      results.push({ id: config.id, reason: "tick sedang diproses worker lain" });
      continue;
    }
    try {
      const patch = await tickOne(config);
      await updateAutoConfig(config.id, patch);
      results.push({
        id: config.id,
        reason: typeof patch.lastReason === "string" ? patch.lastReason : void 0,
        error: typeof patch.lastError === "string" ? patch.lastError : void 0
      });
    } finally {
      await releaseAutoConfig(config.id, leaseToken);
    }
  }
  return { processed: results.length, results };
}

// server/providers.ts
function listTradingProviders() {
  const mt5Ready = Boolean(ENV.mt5BridgeUrl && ENV.mt5BridgeToken);
  const cTraderOAuthReady = Boolean(
    ENV.cTraderClientId && ENV.cTraderClientSecret && ENV.cTraderRedirectUri
  );
  return [
    {
      id: "valetax-mt5",
      label: "Valetax MT5",
      platform: "MT5",
      status: mt5Ready ? "available" : "needs_bridge",
      canConnect: mt5Ready,
      canTrade: mt5Ready,
      officialWebUrl: "https://valetax.com/trading-platforms/meta-trader-5-web-platform/",
      detail: mt5Ready ? "Terhubung melalui MT5 bridge server-side; akun Demo/Live harus terisolasi." : "Konfigurasikan MT5 bridge dengan terminal Valetax yang sudah login."
    },
    {
      id: "mt5-generic",
      label: "Broker MT5 lain",
      platform: "MT5",
      status: mt5Ready ? "available" : "needs_bridge",
      canConnect: mt5Ready,
      canTrade: mt5Ready,
      officialWebUrl: null,
      detail: mt5Ready ? "Symbol dan server dibaca dari broker bridge; suffix XAU broker tidak diasumsikan." : "Membutuhkan bridge MT5 server-side dan konfigurasi account/server broker."
    },
    {
      id: "mt4-generic",
      label: "Broker MT4",
      platform: "MT4",
      status: "not_implemented",
      canConnect: false,
      canTrade: false,
      officialWebUrl: "https://valetax.com/trading-platforms/",
      detail: "Memerlukan bridge/EA MT4 terpisah; tidak boleh memakai adapter MT5 secara paksa."
    },
    {
      id: "ctrader",
      label: "cTrader OAuth",
      platform: "cTrader",
      status: cTraderOAuthReady ? "needs_oauth" : "needs_oauth",
      canConnect: false,
      canTrade: false,
      officialWebUrl: "https://help.ctrader.com/open-api/account-authentication/",
      detail: "cTrader membutuhkan aplikasi Open API, redirect URI, OAuth state/PKCE, token refresh, dan adapter order yang belum terpasang."
    }
  ];
}

// server/routers.ts
var timeframeSchema = z4.enum(["1m", "5m", "15m", "1h"]);
var clientIdSchema = z4.string().regex(/^cli_[a-z0-9_]{8,60}$/, "clientId tidak valid");
var strategySchema = z4.enum(["orderflow", "liquidity", "imbalance", "snr", "emacross", "breakout"]);
var orderSideSchema = z4.enum(["buy", "sell"]);
var strategyParamsSchema = z4.object({
  riskPct: z4.number().finite().min(0.1).max(100),
  rr: z4.number().finite().min(0.5).max(20),
  fastEma: z4.number().int().min(2).max(400),
  slowEma: z4.number().int().min(3).max(400),
  lookback: z4.number().int().min(3).max(240),
  volMult: z4.number().finite().min(0.2).max(10),
  atrMult: z4.number().finite().min(0.2).max(10)
});
var autoTradeStrategySchema = z4.object({
  strategy: strategySchema,
  params: strategyParamsSchema,
  interval: timeframeSchema,
  bars: z4.number().int().min(60).max(3e3),
  balance: z4.number().finite().positive(),
  spread: z4.number().finite().nonnegative(),
  commissionPerLot: z4.number().finite().nonnegative()
});
var jsonText = (max) => z4.string().max(max).refine((value) => {
  try {
    const parsed = JSON.parse(value);
    return parsed !== null && typeof parsed === "object";
  } catch {
    return false;
  }
}, "payload JSON tidak valid");
var directEnvironmentSchema = z4.enum(["demo", "live"]);
var directSymbolSchema = z4.enum(["XAUTUSDT", "PAXGUSDT", "BTCUSDT"]);
var directOrderSchema = z4.object({
  environment: directEnvironmentSchema,
  symbol: directSymbolSchema,
  side: orderSideSchema,
  qty: z4.number().finite().positive().max(1e3),
  stopLoss: z4.number().finite().positive().nullable(),
  takeProfit: z4.number().finite().positive().nullable()
});
function mapDirectError(error) {
  if (error instanceof DirectTradeError || error instanceof DirectStoreError) {
    throw new TRPCError3({ code: "PRECONDITION_FAILED", message: error.message });
  }
  if (error instanceof BybitError) {
    throw new TRPCError3({ code: "BAD_GATEWAY", message: error.message });
  }
  throw error;
}
var appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query((opts) => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true
      };
    })
  }),
  voice: router({
    transcribe: protectedProcedure.input(z4.object({
      audioUrl: z4.string().url().max(2048),
      language: z4.string().trim().min(2).max(16).optional(),
      prompt: z4.string().trim().max(2e3).optional()
    })).mutation(async ({ input }) => {
      const result = await transcribeAudio(input);
      if ("error" in result) {
        throw new TRPCError3({ code: "BAD_REQUEST", message: result.error, cause: result });
      }
      return result;
    })
  }),
  market: router({
    quote: publicProcedure.query(async () => {
      try {
        return await getQuote();
      } catch {
        return null;
      }
    }),
    candles: publicProcedure.input(
      z4.object({
        interval: timeframeSchema.default("5m"),
        limit: z4.number().int().min(60).max(3e3).default(240)
      })
    ).query(async ({ input }) => {
      const interval = isTimeframe(input.interval) ? input.interval : "5m";
      const series = await getCandles(interval, input.limit);
      return series;
    })
  }),
  trading: router({
    providers: publicProcedure.query(() => listTradingProviders()),
    status: protectedProcedure.input(z4.object({ mode: mt5ModeSchema })).query(async ({ input }) => {
      try {
        return await getMt5Status(input.mode);
      } catch (error) {
        if (error instanceof Mt5BridgeError) throw new TRPCError3({ code: "BAD_GATEWAY", message: error.message });
        throw error;
      }
    }),
    symbols: protectedProcedure.query(async () => {
      try {
        return await discoverMt5Symbols();
      } catch (error) {
        if (error instanceof Mt5BridgeError) throw new TRPCError3({ code: "BAD_GATEWAY", message: error.message });
        throw error;
      }
    }),
    account: protectedProcedure.input(z4.object({ mode: mt5ModeSchema })).query(async ({ input }) => {
      try {
        return await getMt5Account(input.mode);
      } catch (error) {
        if (error instanceof Mt5BridgeError) throw new TRPCError3({ code: "BAD_GATEWAY", message: error.message });
        throw error;
      }
    }),
    positions: protectedProcedure.input(z4.object({ mode: mt5ModeSchema })).query(async ({ input }) => {
      try {
        return await getMt5Positions(input.mode);
      } catch (error) {
        if (error instanceof Mt5BridgeError) throw new TRPCError3({ code: "BAD_GATEWAY", message: error.message });
        throw error;
      }
    }),
    confirmLive: protectedProcedure.input(z4.object({
      mode: z4.literal("live"),
      symbol: z4.string().min(1).max(64),
      side: orderSideSchema,
      volume: z4.number().finite().positive().max(1e3),
      sl: z4.number().finite().positive().nullable(),
      tp: z4.number().finite().positive().nullable()
    })).mutation(({ ctx, input }) => issueLiveConfirmation(ctx.user.openId, input)),
    placeOrder: protectedProcedure.input(z4.object({
      mode: mt5ModeSchema,
      symbol: z4.string().min(1).max(64),
      side: orderSideSchema,
      volume: z4.number().finite().positive().max(1e3),
      sl: z4.number().finite().positive().nullable(),
      tp: z4.number().finite().positive().nullable(),
      clientOrderId: z4.string().regex(/^xauterm_[a-z0-9_-]{12,80}$/),
      liveConfirmation: z4.string().min(32).max(128).optional()
    })).mutation(async ({ ctx, input }) => {
      const confirmationValid = input.mode === "demo" || input.liveConfirmation !== void 0 && consumeLiveConfirmation(ctx.user.openId, input.liveConfirmation, {
        mode: input.mode,
        symbol: input.symbol,
        side: input.side,
        volume: input.volume,
        sl: input.sl,
        tp: input.tp
      });
      if (!confirmationValid) {
        throw new TRPCError3({ code: "PRECONDITION_FAILED", message: "Konfirmasi mode Live diperlukan sebelum order." });
      }
      try {
        return await placeMt5Order(input);
      } catch (error) {
        if (error instanceof Mt5BridgeError) throw new TRPCError3({ code: "BAD_GATEWAY", message: error.message });
        throw error;
      }
    }),
    closePosition: protectedProcedure.input(z4.object({ mode: mt5ModeSchema, ticket: z4.string().min(1).max(80), volume: z4.number().finite().positive(), liveConfirmation: z4.string().min(32).max(128).optional() })).mutation(async ({ input }) => {
      if (input.mode === "live") {
        throw new TRPCError3({ code: "PRECONDITION_FAILED", message: "Konfirmasi mode Live diperlukan sebelum close." });
      }
      try {
        return await closeMt5Position(input.mode, input.ticket, input.volume, input.liveConfirmation);
      } catch (error) {
        if (error instanceof Mt5BridgeError) throw new TRPCError3({ code: "BAD_GATEWAY", message: error.message });
        throw error;
      }
    })
  }),
  autoTrade: router({
    status: protectedProcedure.query(({ ctx }) => getAutoTradeStatusForUser(ctx.user.openId)),
    startDemo: protectedProcedure.input(z4.object({
      symbol: z4.string().min(1).max(64),
      timeframe: timeframeSchema,
      strategy: autoTradeStrategySchema,
      maxSpread: z4.number().finite().nonnegative().max(1e3),
      maxPositions: z4.number().int().min(1).max(20),
      dailyLossPct: z4.number().finite().min(0).max(100),
      candleLimit: z4.number().int().min(60).max(2e3).optional()
    })).mutation(({ ctx, input }) => {
      try {
        return startAutoTrade({ ...input, mode: "demo", ownerId: ctx.user.openId, id: `auto_${ctx.user.openId}_${input.symbol}_${input.timeframe}_${input.strategy.strategy}` });
      } catch (error) {
        if (error instanceof AutoTradeError) throw new TRPCError3({ code: "PRECONDITION_FAILED", message: error.message });
        throw error;
      }
    }),
    stop: protectedProcedure.input(z4.object({ id: z4.string().min(1).max(160) })).mutation(({ ctx, input }) => {
      const result = stopAutoTradeForUser(input.id, ctx.user.openId);
      if (!result) throw new TRPCError3({ code: "NOT_FOUND", message: "Konfigurasi auto-trade tidak ditemukan." });
      return result;
    })
  }),
  direct: router({
    overview: protectedProcedure.input(z4.object({ environment: directEnvironmentSchema })).query(async ({ ctx, input }) => {
      try {
        return await getDirectOverview(ctx.user.openId, input.environment);
      } catch (error) {
        mapDirectError(error);
      }
    }),
    market: protectedProcedure.input(z4.object({ environment: directEnvironmentSchema })).query(async ({ input }) => {
      try {
        return await getDirectMarket(input.environment);
      } catch (error) {
        mapDirectError(error);
      }
    }),
    connect: protectedProcedure.input(z4.object({
      environment: directEnvironmentSchema,
      label: z4.string().trim().min(1).max(96),
      apiKey: z4.string().trim().min(8).max(200),
      apiSecret: z4.string().trim().min(8).max(400)
    })).mutation(async ({ ctx, input }) => {
      try {
        return await connectExchange({ ...input, userId: ctx.user.openId });
      } catch (error) {
        mapDirectError(error);
      }
    }),
    disconnect: protectedProcedure.input(z4.object({ environment: directEnvironmentSchema })).mutation(async ({ ctx, input }) => {
      try {
        return await disconnectExchange(ctx.user.openId, input.environment);
      } catch (error) {
        mapDirectError(error);
      }
    }),
    confirmLive: protectedProcedure.input(directOrderSchema.extend({ environment: z4.literal("live") })).mutation(({ ctx, input }) => issueDirectConfirmation(ctx.user.openId, input)),
    placeOrder: protectedProcedure.input(directOrderSchema.extend({ liveConfirmation: z4.string().min(32).max(128).optional() })).mutation(async ({ ctx, input }) => {
      try {
        return await placeOrder(ctx.user.openId, input);
      } catch (error) {
        mapDirectError(error);
      }
    }),
    closePosition: protectedProcedure.input(z4.object({
      environment: directEnvironmentSchema,
      symbol: directSymbolSchema,
      liveConfirmation: z4.string().min(32).max(128).optional()
    })).mutation(async ({ ctx, input }) => {
      try {
        return await closePosition(ctx.user.openId, input);
      } catch (error) {
        mapDirectError(error);
      }
    }),
    logs: protectedProcedure.query(async ({ ctx }) => {
      try {
        return await getOrderLogs(ctx.user.openId);
      } catch (error) {
        mapDirectError(error);
      }
    }),
    autoStatus: protectedProcedure.query(async ({ ctx }) => {
      try {
        return await getAutoTradeStatus(ctx.user.openId);
      } catch (error) {
        mapDirectError(error);
      }
    }),
    startAuto: protectedProcedure.input(z4.object({
      environment: directEnvironmentSchema,
      symbol: directSymbolSchema,
      timeframe: timeframeSchema,
      strategy: autoTradeStrategySchema,
      maxSpread: z4.number().finite().nonnegative().max(1e3),
      maxPositions: z4.number().int().min(1).max(10),
      dailyLossPct: z4.number().finite().min(0).max(100),
      riskPct: z4.number().finite().min(0.1).max(10),
      candleLimit: z4.number().int().min(60).max(1e3).optional()
    })).mutation(async ({ ctx, input }) => {
      try {
        return await startAutoTrade2({ ...input, userId: ctx.user.openId });
      } catch (error) {
        mapDirectError(error);
      }
    }),
    stopAuto: protectedProcedure.input(z4.object({ id: z4.string().min(1).max(80) })).mutation(async ({ ctx, input }) => {
      try {
        return await stopAutoTrade2(ctx.user.openId, input.id);
      } catch (error) {
        mapDirectError(error);
      }
    }),
    tickNow: protectedProcedure.input(z4.object({ id: z4.string().min(1).max(80) })).mutation(async ({ ctx, input }) => {
      try {
        return await tickAutoTrade({ configId: input.id, userId: ctx.user.openId });
      } catch (error) {
        mapDirectError(error);
      }
    })
  }),
  terminal: router({
    load: protectedProcedure.input(z4.object({ clientId: clientIdSchema }).optional()).query(async ({ ctx }) => {
      const row = await getTerminalState(ctx.user.openId);
      if (!row) return null;
      try {
        return {
          state: JSON.parse(row.state),
          updatedAt: row.updatedAt.getTime()
        };
      } catch {
        return null;
      }
    }),
    save: protectedProcedure.input(
      z4.object({
        clientId: clientIdSchema.optional(),
        state: jsonText(4e5)
      })
    ).mutation(async ({ ctx, input }) => {
      const ok = await saveTerminalState(ctx.user.openId, input.state);
      return { ok };
    })
  }),
  backtest: router({
    saveRun: protectedProcedure.input(
      z4.object({
        clientId: clientIdSchema,
        strategy: strategySchema,
        strategyLabel: z4.string().min(1).max(96),
        timeframe: timeframeSchema,
        bars: z4.number().int().min(60).max(3e3),
        params: jsonText(2e4),
        metrics: jsonText(4e4),
        trades: jsonText(3e5),
        equity: jsonText(2e5),
        netProfit: z4.number().finite().int(),
        winRate: z4.number().finite().int().min(0).max(100)
      })
    ).mutation(async ({ ctx, input }) => {
      const id = await saveBacktestRun({ ...input, clientId: ctx.user.openId });
      return { id };
    }),
    listRuns: protectedProcedure.input(z4.object({ clientId: clientIdSchema.optional() }).optional()).query(async ({ ctx }) => {
      const rows = await listBacktestRuns(ctx.user.openId);
      return rows.map((r) => ({
        ...r,
        createdAt: r.createdAt.getTime()
      }));
    }),
    deleteRun: protectedProcedure.input(z4.object({ clientId: clientIdSchema.optional(), id: z4.number().int() })).mutation(async ({ ctx, input }) => {
      await deleteBacktestRun(ctx.user.openId, input.id);
      return { ok: true };
    })
  })
});

// server/_core/context.ts
async function createContext(opts) {
  let user = null;
  try {
    user = await sdk.authenticateRequest(opts.req);
  } catch (error) {
    user = null;
  }
  return {
    req: opts.req,
    res: opts.res,
    user
  };
}

// server/_core/automation.ts
import { timingSafeEqual } from "node:crypto";
function safeEqual(left, right) {
  const a = Buffer.from(left, "utf8");
  const b = Buffer.from(right, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}
function registerAutomationRoutes(app) {
  app.post("/api/automation/direct-tick", async (req, res) => {
    const secret = ENV.automationSecret;
    if (!secret) {
      res.status(503).json({ ok: false, error: "AUTOMATION_SECRET is not configured" });
      return;
    }
    const provided = req.header("x-automation-secret") ?? "";
    if (!safeEqual(provided, secret)) {
      res.status(401).json({ ok: false, error: "unauthorized" });
      return;
    }
    try {
      const result = await tickAutoTrade();
      res.json({ ok: true, at: (/* @__PURE__ */ new Date()).toISOString(), ...result });
    } catch (error) {
      res.status(500).json({
        ok: false,
        error: error instanceof Error ? error.message : "tick failed"
      });
    }
  });
}

// server/_core/apiApp.ts
async function createApiApp() {
  const app = express();
  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ limit: "128kb", extended: true }));
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app.get("/api/platform/config.js", (_req, res) => {
    res.set("Cache-Control", "no-store").type("application/javascript").send(publicPlatformScript());
  });
  registerOAuthRoutes(app);
  registerAutomationRoutes(app);
  const rate = /* @__PURE__ */ new Map();
  app.use("/api/trpc", (req, res, next) => {
    const now = Date.now();
    const key = req.ip || req.socket.remoteAddress || "unknown";
    const current = rate.get(key);
    if (!current || now - current.startedAt >= 6e4) {
      rate.set(key, { startedAt: now, count: 1 });
    } else {
      current.count++;
      if (current.count > 180) {
        res.status(429).json({ error: "Too many requests" });
        return;
      }
    }
    if (rate.size > 1e4) {
      for (const [entryKey, entry] of rate) {
        if (now - entry.startedAt >= 6e4) rate.delete(entryKey);
      }
    }
    next();
  });
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext
    })
  );
  return app;
}

// server/_core/vercelHandler.ts
var appPromise;
async function handler(req, res) {
  appPromise ??= createApiApp();
  const app = await appPromise;
  return app(req, res);
}
export {
  handler as default
};
