import { COOKIE_NAME, SESSION_TTL_MS } from "@shared/const";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { DEFAULT_PARAMS, STRATEGY_IDS } from "../client/src/lib/engine";
import { getSessionCookieOptions } from "./_core/cookies";
import { sdk } from "./_core/sdk";
import {
  clearLoginRateLimit,
  createLocalAccount,
  enforceRateLimit,
  getClientIp,
  normalizeUsername,
  verifyPassword,
} from "./_core/localAuth";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import {
  deleteBacktestRun,
  getUserByUsername,
  listBacktestRuns,
  revokeUserSessions,
  saveBacktestRun,
  upsertUser,
} from "./db";
import { getCandles, getQuote, isTimeframe } from "./market";
import { MEXCError } from "./direct/mexc";
import {
  connectExchange,
  DirectTradeError,
  disconnectExchange,
  getAutoTradeStatus as getDirectAutoStatus,
  getDirectMarket,
  getDirectOverview,
  getOrderLogs,
  reconcileAutoTrade,
  startAutoTrade as startDirectAuto,
  stopAutoTrade as stopDirectAuto,
} from "./direct/service";
import { DirectStoreError } from "./direct/store";

const timeframeSchema = z.enum(["1m", "5m", "15m", "1h"]);
const clientIdSchema = z
  .string()
  .regex(/^cli_[a-z0-9_]{8,60}$/, "clientId tidak valid");
const strategySchema = z.enum(STRATEGY_IDS);
const strategyParamsSchema = z.object({
  riskPct: z.number().finite().min(0.1).max(100),
  rr: z.number().finite().min(0.5).max(20),
  fastEma: z.number().int().min(2).max(400),
  slowEma: z.number().int().min(3).max(400),
  lookback: z.number().int().min(3).max(240),
  volMult: z.number().finite().min(0.2).max(10),
  atrMult: z.number().finite().min(0.2).max(10),
  scalpFast: z.number().int().min(2).max(50).default(DEFAULT_PARAMS.scalpFast),
  scalpSlow: z.number().int().min(3).max(100).default(DEFAULT_PARAMS.scalpSlow),
  stochPeriod: z
    .number()
    .int()
    .min(2)
    .max(100)
    .default(DEFAULT_PARAMS.stochPeriod),
  stochSmooth: z
    .number()
    .int()
    .min(1)
    .max(20)
    .default(DEFAULT_PARAMS.stochSmooth),
  stochLow: z.number().finite().min(1).max(49).default(DEFAULT_PARAMS.stochLow),
  stochHigh: z
    .number()
    .finite()
    .min(51)
    .max(99)
    .default(DEFAULT_PARAMS.stochHigh),
  bbPeriod: z.number().int().min(5).max(100).default(DEFAULT_PARAMS.bbPeriod),
  bbStd: z.number().finite().min(0.5).max(5).default(DEFAULT_PARAMS.bbStd),
  rsiPeriod: z.number().int().min(2).max(100).default(DEFAULT_PARAMS.rsiPeriod),
  rsiLow: z.number().finite().min(1).max(49).default(DEFAULT_PARAMS.rsiLow),
  rsiHigh: z.number().finite().min(51).max(99).default(DEFAULT_PARAMS.rsiHigh),
  adxPeriod: z.number().int().min(2).max(100).default(DEFAULT_PARAMS.adxPeriod),
  adxMin: z.number().finite().min(5).max(60).default(DEFAULT_PARAMS.adxMin),
  trendFast: z.number().int().min(5).max(200).default(DEFAULT_PARAMS.trendFast),
  trendSlow: z
    .number()
    .int()
    .min(20)
    .max(400)
    .default(DEFAULT_PARAMS.trendSlow),
  macdFast: z.number().int().min(2).max(100).default(DEFAULT_PARAMS.macdFast),
  macdSlow: z.number().int().min(3).max(200).default(DEFAULT_PARAMS.macdSlow),
  macdSignal: z
    .number()
    .int()
    .min(2)
    .max(100)
    .default(DEFAULT_PARAMS.macdSignal),
  fibLow: z.number().finite().min(0.1).max(0.9).default(DEFAULT_PARAMS.fibLow),
  fibHigh: z
    .number()
    .finite()
    .min(0.1)
    .max(0.95)
    .default(DEFAULT_PARAMS.fibHigh),
  newsAtrMult: z
    .number()
    .finite()
    .min(0)
    .max(10)
    .default(DEFAULT_PARAMS.newsAtrMult),
});
const autoTradeStrategySchema = z.object({
  strategy: strategySchema,
  params: strategyParamsSchema,
  interval: timeframeSchema,
  bars: z.number().int().min(60).max(3_000),
  balance: z.number().finite().positive(),
  spread: z.number().finite().nonnegative(),
  commissionPerLot: z.number().finite().nonnegative(),
});
const jsonText = (max: number) =>
  z
    .string()
    .max(max)
    .refine(value => {
      try {
        const parsed = JSON.parse(value);
        return parsed !== null && typeof parsed === "object";
      } catch {
        return false;
      }
    }, "payload JSON tidak valid");

const directSymbolSchema = z.enum(["XAUT_USDT", "PAXG_USDT", "BTC_USDT"]);

function mapDirectError(error: unknown): never {
  if (error instanceof DirectTradeError || error instanceof DirectStoreError) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: error.message,
    });
  }
  if (error instanceof MEXCError) {
    throw new TRPCError({ code: "BAD_GATEWAY", message: error.message });
  }
  throw error;
}

export const appRouter = router({
  auth: router({
    me: publicProcedure.query(({ ctx }) => {
      const user = ctx.user;
      if (!user) return null;
      return {
        id: user.id,
        username: user.username,
        name: user.name,
        email: user.email,
        loginMethod: user.loginMethod,
        role: user.role,
      };
    }),
    register: publicProcedure
      .input(
        z.object({
          username: z.string().trim().min(3).max(32),
          password: z.string().min(10).max(128),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const ip = getClientIp(ctx.req);
        await enforceRateLimit("register", ip);
        const user = await createLocalAccount(input.username, input.password);
        const token = await sdk.createSessionToken(user.openId, {
          name: user.name ?? user.username ?? "",
          expiresInMs: SESSION_TTL_MS,
          sessionVersion: user.sessionVersion,
        });
        ctx.res.cookie(COOKIE_NAME, token, {
          ...getSessionCookieOptions(ctx.req),
          maxAge: SESSION_TTL_MS,
        });
        return { success: true } as const;
      }),
    login: publicProcedure
      .input(
        z.object({
          username: z.string().trim().min(1).max(32),
          password: z.string().min(1).max(128),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const ip = getClientIp(ctx.req);
        await enforceRateLimit("login", ip);
        const user = await getUserByUsername(normalizeUsername(input.username));
        const passwordMatches = await verifyPassword(
          input.password,
          user?.passwordHash ?? null
        );
        if (!user || !user.passwordHash || !passwordMatches) {
          throw new TRPCError({
            code: "UNAUTHORIZED",
            message: "Username atau password tidak cocok.",
          });
        }
        await clearLoginRateLimit(ip);
        await upsertUser({
          openId: user.openId,
          lastSignedIn: new Date(),
        });
        const token = await sdk.createSessionToken(user.openId, {
          name: user.name ?? user.username ?? "",
          expiresInMs: SESSION_TTL_MS,
          sessionVersion: user.sessionVersion,
        });
        ctx.res.cookie(COOKIE_NAME, token, {
          ...getSessionCookieOptions(ctx.req),
          maxAge: SESSION_TTL_MS,
        });
        return { success: true } as const;
      }),
    logout: protectedProcedure.mutation(async ({ ctx }) => {
      await revokeUserSessions(ctx.user.openId);
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),

  market: router({
    quote: publicProcedure.query(async () => {
      try {
        return await getQuote();
      } catch {
        return null;
      }
    }),
    candles: publicProcedure
      .input(
        z.object({
          interval: timeframeSchema.default("5m"),
          limit: z.number().int().min(60).max(3000).default(240),
          closedOnly: z.boolean().default(false),
        })
      )
      .query(async ({ input }) => {
        const interval = isTimeframe(input.interval) ? input.interval : "5m";
        const series = await getCandles(
          interval,
          input.limit,
          input.closedOnly
        );
        return series;
      }),
  }),

  direct: router({
    overview: protectedProcedure.query(async ({ ctx }) => {
      try {
        return await getDirectOverview(ctx.user.openId);
      } catch (error) {
        mapDirectError(error);
      }
    }),
    market: publicProcedure.query(async () => {
      try {
        return await getDirectMarket();
      } catch (error) {
        mapDirectError(error);
      }
    }),
    connect: protectedProcedure
      .input(
        z.object({
          label: z.string().trim().min(1).max(96),
          apiKey: z.string().trim().min(8).max(200),
          apiSecret: z.string().trim().min(8).max(400),
        })
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await connectExchange({ ...input, userId: ctx.user.openId });
        } catch (error) {
          mapDirectError(error);
        }
      }),
    disconnect: protectedProcedure.mutation(async ({ ctx }) => {
      try {
        return await disconnectExchange(ctx.user.openId);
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
        return await getDirectAutoStatus(ctx.user.openId);
      } catch (error) {
        mapDirectError(error);
      }
    }),
    startAuto: protectedProcedure
      .input(
        z.object({
          symbol: directSymbolSchema,
          timeframe: timeframeSchema,
          strategy: autoTradeStrategySchema,
          maxSpread: z.number().finite().nonnegative().max(1_000),
          maxPositions: z.number().int().min(1).max(10),
          dailyLossPct: z.number().finite().min(0).max(100),
          riskPct: z.number().finite().min(0.1).max(10),
          candleLimit: z.number().int().min(60).max(1_000).optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await startDirectAuto({ ...input, userId: ctx.user.openId });
        } catch (error) {
          mapDirectError(error);
        }
      }),
    stopAuto: protectedProcedure
      .input(z.object({ id: z.string().min(1).max(80) }))
      .mutation(async ({ ctx, input }) => {
        try {
          return await stopDirectAuto(ctx.user.openId, input.id);
        } catch (error) {
          mapDirectError(error);
        }
      }),
    reconcileAuto: protectedProcedure
      .input(
        z.object({
          id: z.string().min(1).max(80),
          outcome: z.enum(["matched", "not_found", "rejected"]),
          exchangeOrderId: z.string().trim().min(1).max(64).optional(),
          confirmed: z.literal(true),
        })
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await reconcileAutoTrade({
            userId: ctx.user.openId,
            id: input.id,
            outcome: input.outcome,
            exchangeOrderId: input.exchangeOrderId,
          });
        } catch (error) {
          mapDirectError(error);
        }
      }),
  }),

  backtest: router({
    saveRun: protectedProcedure
      .input(
        z.object({
          clientId: clientIdSchema,
          strategy: strategySchema,
          strategyLabel: z.string().min(1).max(96),
          timeframe: timeframeSchema,
          bars: z.number().int().min(60).max(3_000),
          params: jsonText(20_000),
          metrics: jsonText(40_000),
          trades: jsonText(300_000),
          equity: jsonText(200_000),
          netProfit: z.number().finite().int(),
          winRate: z.number().finite().int().min(0).max(100),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const id = await saveBacktestRun({
          ...input,
          clientId: ctx.user.openId,
        });
        return { id };
      }),
    listRuns: protectedProcedure
      .input(z.object({ clientId: clientIdSchema.optional() }).optional())
      .query(async ({ ctx }) => {
        const rows = await listBacktestRuns(ctx.user.openId);
        return rows.map(r => ({
          ...r,
          createdAt: r.createdAt.getTime(),
        }));
      }),
    deleteRun: protectedProcedure
      .input(
        z.object({ clientId: clientIdSchema.optional(), id: z.number().int() })
      )
      .mutation(async ({ ctx, input }) => {
        await deleteBacktestRun(ctx.user.openId, input.id);
        return { ok: true };
      }),
  }),
});

export type AppRouter = typeof appRouter;
