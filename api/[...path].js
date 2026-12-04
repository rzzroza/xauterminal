var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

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
var init_publicConfig = __esm({
  "server/_core/publicConfig.ts"() {
    "use strict";
  }
});

// vite.config.ts
import { jsxLocPlugin } from "@builder.io/vite-plugin-jsx-loc";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import fs2 from "node:fs";
import path2 from "node:path";
import { defineConfig } from "vite";
function ensureLogDir() {
  if (!fs2.existsSync(LOG_DIR)) {
    fs2.mkdirSync(LOG_DIR, { recursive: true });
  }
}
function trimLogFile(logPath, maxSize) {
  try {
    if (!fs2.existsSync(logPath) || fs2.statSync(logPath).size <= maxSize) {
      return;
    }
    const lines = fs2.readFileSync(logPath, "utf-8").split("\n");
    const keptLines = [];
    let keptBytes = 0;
    const targetSize = TRIM_TARGET_BYTES;
    for (let i = lines.length - 1; i >= 0; i--) {
      const lineBytes = Buffer.byteLength(`${lines[i]}
`, "utf-8");
      if (keptBytes + lineBytes > targetSize) break;
      keptLines.unshift(lines[i]);
      keptBytes += lineBytes;
    }
    fs2.writeFileSync(logPath, keptLines.join("\n"), "utf-8");
  } catch {
  }
}
function writeToLogFile(source, entries) {
  if (entries.length === 0) return;
  ensureLogDir();
  const logPath = path2.join(LOG_DIR, `${source}.log`);
  const lines = entries.map((entry) => {
    const ts = (/* @__PURE__ */ new Date()).toISOString();
    return `[${ts}] ${JSON.stringify(entry)}`;
  });
  fs2.appendFileSync(logPath, `${lines.join("\n")}
`, "utf-8");
  trimLogFile(logPath, MAX_LOG_SIZE_BYTES);
}
function vitePluginManusDebugCollector() {
  return {
    name: "manus-debug-collector",
    transformIndexHtml(html) {
      if (process.env.NODE_ENV === "production") {
        return html;
      }
      return {
        html,
        tags: [
          {
            tag: "script",
            attrs: {
              src: "/__manus__/debug-collector.js"
            },
            injectTo: "head"
          }
        ]
      };
    },
    configureServer(server) {
      server.middlewares.use("/__manus__/logs", (req, res, next) => {
        if (req.method !== "POST") {
          return next();
        }
        const handlePayload = (payload) => {
          if (payload.consoleLogs?.length > 0) {
            writeToLogFile("browserConsole", payload.consoleLogs);
          }
          if (payload.networkRequests?.length > 0) {
            writeToLogFile("networkRequests", payload.networkRequests);
          }
          if (payload.sessionEvents?.length > 0) {
            writeToLogFile("sessionReplay", payload.sessionEvents);
          }
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ success: true }));
        };
        const reqBody = req.body;
        if (reqBody && typeof reqBody === "object") {
          try {
            handlePayload(reqBody);
          } catch (e) {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, error: String(e) }));
          }
          return;
        }
        let body = "";
        req.on("data", (chunk) => {
          body += chunk.toString();
        });
        req.on("end", () => {
          try {
            const payload = JSON.parse(body);
            handlePayload(payload);
          } catch (e) {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, error: String(e) }));
          }
        });
      });
    }
  };
}
function vitePluginPublicPlatformConfig() {
  return {
    name: "manus-public-platform-config",
    configureServer(server) {
      server.middlewares.use("/api/platform/config.js", (_req, res) => {
        res.setHeader("Content-Type", "application/javascript");
        res.setHeader("Cache-Control", "no-store");
        res.end(publicPlatformScript());
      });
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "api/platform/config.js", source: publicPlatformScript() });
    }
  };
}
var PROJECT_ROOT, LOG_DIR, MAX_LOG_SIZE_BYTES, TRIM_TARGET_BYTES, plugins, vite_config_default;
var init_vite_config = __esm({
  "vite.config.ts"() {
    "use strict";
    init_publicConfig();
    PROJECT_ROOT = import.meta.dirname;
    LOG_DIR = path2.join(PROJECT_ROOT, ".manus-logs");
    MAX_LOG_SIZE_BYTES = 1 * 1024 * 1024;
    TRIM_TARGET_BYTES = Math.floor(MAX_LOG_SIZE_BYTES * 0.6);
    plugins = [vitePluginPublicPlatformConfig(), react(), tailwindcss(), jsxLocPlugin(), vitePluginManusDebugCollector()];
    vite_config_default = defineConfig({
      plugins,
      resolve: {
        alias: {
          "@": path2.resolve(import.meta.dirname, "client", "src"),
          "@shared": path2.resolve(import.meta.dirname, "shared"),
          "@assets": path2.resolve(import.meta.dirname, "attached_assets")
        }
      },
      envDir: path2.resolve(import.meta.dirname),
      root: path2.resolve(import.meta.dirname, "client"),
      publicDir: path2.resolve(import.meta.dirname, "client", "public"),
      build: {
        outDir: path2.resolve(import.meta.dirname, "dist/public"),
        emptyOutDir: true
      },
      server: {
        host: true,
        allowedHosts: [
          ".manuspre.computer",
          ".manus.computer",
          ".manus-asia.computer",
          ".manuscomputer.ai",
          ".manusvm.computer",
          "localhost",
          "127.0.0.1"
        ],
        fs: {
          strict: true,
          // Setting deny replaces Vite's defaults, so they are repeated here first. Then dotfiles, and the
          // browser debug logs: they can hold request data of the people testing the Preview.
          deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/.*", "**/.manus-logs/**"]
        }
      }
    });
  }
});

// server/_core/vite.ts
var vite_exports = {};
__export(vite_exports, {
  serveStatic: () => serveStatic2,
  setupVite: () => setupVite
});
import express2 from "express";
import fs3 from "fs";
import { nanoid } from "nanoid";
import path3 from "path";
import { createServer as createViteServer } from "vite";
async function setupVite(app, server) {
  const serverOptions = {
    middlewareMode: true,
    hmr: { server },
    allowedHosts: true
  };
  const vite = await createViteServer({
    ...vite_config_default,
    configFile: false,
    // Keep the file-serving limits of vite.config.ts; only the options above differ here.
    server: { ...vite_config_default.server, ...serverOptions },
    appType: "custom"
  });
  app.use(vite.middlewares);
  app.use("*", async (req, res, next) => {
    const url = req.originalUrl;
    try {
      const clientTemplate = path3.resolve(
        import.meta.dirname,
        "../..",
        "client",
        "index.html"
      );
      let template = await fs3.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(
        `src="/src/main.tsx"`,
        `src="/src/main.tsx?v=${nanoid()}"`
      );
      const page = await vite.transformIndexHtml(url, template);
      res.status(200).set({ "Content-Type": "text/html" }).end(page);
    } catch (e) {
      vite.ssrFixStacktrace(e);
      next(e);
    }
  });
}
function serveStatic2(app) {
  const distPath = process.env.NODE_ENV === "development" ? path3.resolve(import.meta.dirname, "../..", "dist", "public") : path3.resolve(import.meta.dirname, "public");
  if (!fs3.existsSync(distPath)) {
    console.error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`
    );
  }
  app.use(express2.static(distPath));
  app.get("/404", (_req, res) => {
    res.status(404).sendFile(path3.resolve(distPath, "index.html"));
  });
  app.use("*", (_req, res) => {
    res.sendFile(path3.resolve(distPath, "index.html"));
  });
}
var init_vite = __esm({
  "server/_core/vite.ts"() {
    "use strict";
    init_vite_config();
  }
});

// server/_core/index.ts
import "dotenv/config";
import express3 from "express";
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
import { index, int, mediumtext, mysqlEnum, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";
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
  get autoTradeWorkerEnabled() {
    return process.env.AUTO_TRADE_WORKER_ENABLED === "true";
  },
  get autoTradePollMs() {
    const value = Number(process.env.AUTO_TRADE_POLL_MS ?? 15e3);
    return Number.isFinite(value) && value >= 1e3 ? value : 15e3;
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

// server/_core/index.ts
init_publicConfig();

// server/routers.ts
import { z as z3 } from "zod";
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
async function request(path4, schema, init) {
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
      `${ENV.mt5BridgeUrl.replace(/\/$/, "")}${path4}`,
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

// server/routers.ts
var timeframeSchema = z3.enum(["1m", "5m", "15m", "1h"]);
var clientIdSchema = z3.string().regex(/^cli_[a-z0-9_]{8,60}$/, "clientId tidak valid");
var strategySchema = z3.enum(["orderflow", "imbalance", "snr", "emacross", "breakout"]);
var orderSideSchema = z3.enum(["buy", "sell"]);
var strategyParamsSchema = z3.object({
  riskPct: z3.number().finite().min(0.1).max(100),
  rr: z3.number().finite().min(0.5).max(20),
  fastEma: z3.number().int().min(2).max(400),
  slowEma: z3.number().int().min(3).max(400),
  lookback: z3.number().int().min(3).max(240),
  volMult: z3.number().finite().min(0.2).max(10),
  atrMult: z3.number().finite().min(0.2).max(10)
});
var autoTradeStrategySchema = z3.object({
  strategy: strategySchema,
  params: strategyParamsSchema,
  interval: timeframeSchema,
  bars: z3.number().int().min(60).max(3e3),
  balance: z3.number().finite().positive(),
  spread: z3.number().finite().nonnegative(),
  commissionPerLot: z3.number().finite().nonnegative()
});
var jsonText = (max) => z3.string().max(max).refine((value) => {
  try {
    const parsed = JSON.parse(value);
    return parsed !== null && typeof parsed === "object";
  } catch {
    return false;
  }
}, "payload JSON tidak valid");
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
  market: router({
    quote: publicProcedure.query(async () => {
      try {
        return await getQuote();
      } catch {
        return null;
      }
    }),
    candles: publicProcedure.input(
      z3.object({
        interval: timeframeSchema.default("5m"),
        limit: z3.number().int().min(60).max(3e3).default(240)
      })
    ).query(async ({ input }) => {
      const interval = isTimeframe(input.interval) ? input.interval : "5m";
      const series = await getCandles(interval, input.limit);
      return series;
    })
  }),
  trading: router({
    status: protectedProcedure.input(z3.object({ mode: mt5ModeSchema })).query(async ({ input }) => {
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
    account: protectedProcedure.input(z3.object({ mode: mt5ModeSchema })).query(async ({ input }) => {
      try {
        return await getMt5Account(input.mode);
      } catch (error) {
        if (error instanceof Mt5BridgeError) throw new TRPCError3({ code: "BAD_GATEWAY", message: error.message });
        throw error;
      }
    }),
    positions: protectedProcedure.input(z3.object({ mode: mt5ModeSchema })).query(async ({ input }) => {
      try {
        return await getMt5Positions(input.mode);
      } catch (error) {
        if (error instanceof Mt5BridgeError) throw new TRPCError3({ code: "BAD_GATEWAY", message: error.message });
        throw error;
      }
    }),
    confirmLive: protectedProcedure.input(z3.object({
      mode: z3.literal("live"),
      symbol: z3.string().min(1).max(64),
      side: orderSideSchema,
      volume: z3.number().finite().positive().max(1e3),
      sl: z3.number().finite().positive().nullable(),
      tp: z3.number().finite().positive().nullable()
    })).mutation(({ ctx, input }) => issueLiveConfirmation(ctx.user.openId, input)),
    placeOrder: protectedProcedure.input(z3.object({
      mode: mt5ModeSchema,
      symbol: z3.string().min(1).max(64),
      side: orderSideSchema,
      volume: z3.number().finite().positive().max(1e3),
      sl: z3.number().finite().positive().nullable(),
      tp: z3.number().finite().positive().nullable(),
      clientOrderId: z3.string().regex(/^xauterm_[a-z0-9_-]{12,80}$/),
      liveConfirmation: z3.string().min(32).max(128).optional()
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
    closePosition: protectedProcedure.input(z3.object({ mode: mt5ModeSchema, ticket: z3.string().min(1).max(80), volume: z3.number().finite().positive(), liveConfirmation: z3.string().min(32).max(128).optional() })).mutation(async ({ input }) => {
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
    startDemo: protectedProcedure.input(z3.object({
      symbol: z3.string().min(1).max(64),
      timeframe: timeframeSchema,
      strategy: autoTradeStrategySchema,
      maxSpread: z3.number().finite().nonnegative().max(1e3),
      maxPositions: z3.number().int().min(1).max(20),
      dailyLossPct: z3.number().finite().min(0).max(100),
      candleLimit: z3.number().int().min(60).max(2e3).optional()
    })).mutation(({ ctx, input }) => {
      try {
        return startAutoTrade({ ...input, mode: "demo", ownerId: ctx.user.openId, id: `auto_${ctx.user.openId}_${input.symbol}_${input.timeframe}_${input.strategy.strategy}` });
      } catch (error) {
        if (error instanceof AutoTradeError) throw new TRPCError3({ code: "PRECONDITION_FAILED", message: error.message });
        throw error;
      }
    }),
    stop: protectedProcedure.input(z3.object({ id: z3.string().min(1).max(160) })).mutation(({ ctx, input }) => {
      const result = stopAutoTradeForUser(input.id, ctx.user.openId);
      if (!result) throw new TRPCError3({ code: "NOT_FOUND", message: "Konfigurasi auto-trade tidak ditemukan." });
      return result;
    })
  }),
  terminal: router({
    load: publicProcedure.input(z3.object({ clientId: clientIdSchema })).query(async ({ input }) => {
      const row = await getTerminalState(input.clientId);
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
    save: publicProcedure.input(
      z3.object({
        clientId: clientIdSchema,
        state: jsonText(4e5)
      })
    ).mutation(async ({ input }) => {
      const ok = await saveTerminalState(input.clientId, input.state);
      return { ok };
    })
  }),
  backtest: router({
    saveRun: publicProcedure.input(
      z3.object({
        clientId: clientIdSchema,
        strategy: strategySchema,
        strategyLabel: z3.string().min(1).max(96),
        timeframe: timeframeSchema,
        bars: z3.number().int().min(60).max(3e3),
        params: jsonText(2e4),
        metrics: jsonText(4e4),
        trades: jsonText(3e5),
        equity: jsonText(2e5),
        netProfit: z3.number().finite().int(),
        winRate: z3.number().finite().int().min(0).max(100)
      })
    ).mutation(async ({ input }) => {
      const id = await saveBacktestRun(input);
      return { id };
    }),
    listRuns: publicProcedure.input(z3.object({ clientId: clientIdSchema })).query(async ({ input }) => {
      const rows = await listBacktestRuns(input.clientId);
      return rows.map((r) => ({
        ...r,
        createdAt: r.createdAt.getTime()
      }));
    }),
    deleteRun: publicProcedure.input(z3.object({ clientId: clientIdSchema, id: z3.number().int() })).mutation(async ({ input }) => {
      await deleteBacktestRun(input.clientId, input.id);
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

// server/_core/static.ts
import express from "express";
import fs from "fs";
import path from "path";
function serveStatic(app) {
  const distPath = path.resolve(import.meta.dirname, "public");
  if (!fs.existsSync(distPath)) {
    console.error(`Could not find the build directory: ${distPath}, make sure to build the client first`);
  }
  app.use(express.static(distPath));
  app.get("/404", (_req, res) => {
    res.status(404).sendFile(path.resolve(distPath, "index.html"));
  });
  app.use("*", (_req, res) => {
    res.sendFile(path.resolve(distPath, "index.html"));
  });
}

// server/_core/index.ts
async function createApp(devServer) {
  const app = express3();
  app.use(express3.json({ limit: "2mb" }));
  app.use(express3.urlencoded({ limit: "128kb", extended: true }));
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app.get("/api/platform/config.js", (_req, res) => {
    res.set("Cache-Control", "no-store").type("application/javascript").send(publicPlatformScript());
  });
  registerOAuthRoutes(app);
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
      for (const [entryKey, entry] of rate) if (now - entry.startedAt >= 6e4) rate.delete(entryKey);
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
  if (process.env.NODE_ENV === "development") {
    if (!devServer) throw new Error("Development app requires an HTTP server.");
    const { setupVite: setupVite2 } = await Promise.resolve().then(() => (init_vite(), vite_exports));
    await setupVite2(app, devServer);
  } else {
    serveStatic(app);
  }
  return app;
}

// server/_core/vercelHandler.ts
var appPromise;
async function handler(req, res) {
  appPromise ??= createApp();
  const app = await appPromise;
  return app(req, res);
}
export {
  handler as default
};
