import { COOKIE_NAME } from "@shared/const";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import {
  deleteBacktestRun,
  getTerminalState,
  listBacktestRuns,
  saveBacktestRun,
  saveTerminalState,
} from "./db";
import { getCandles, getQuote, isTimeframe } from "./market";
import { closeMt5Position, consumeLiveConfirmation, discoverMt5Symbols, getMt5Account, getMt5Positions, getMt5Status, issueLiveConfirmation, Mt5BridgeError, mt5ModeSchema, placeMt5Order } from "./mt5";
import { AutoTradeError, getAutoTradeStatusForUser, startAutoTrade, stopAutoTradeForUser } from "./autoTrade";
import { transcribeAudio } from "./_core/voiceTranscription";
import { BybitError } from "./direct/bybit";
import {
  closePosition,
  connectExchange,
  DirectTradeError,
  disconnectExchange,
  getAutoTradeStatus as getDirectAutoStatus,
  getDirectMarket,
  getDirectOverview,
  getOrderLogs,
  issueDirectConfirmation,
  placeOrder,
  startAutoTrade as startDirectAuto,
  stopAutoTrade as stopDirectAuto,
  tickAutoTrade,
} from "./direct/service";
import { DirectStoreError } from "./direct/store";
import { listTradingProviders } from "./providers";

const timeframeSchema = z.enum(["1m", "5m", "15m", "1h"]);
const clientIdSchema = z.string().regex(/^cli_[a-z0-9_]{8,60}$/, "clientId tidak valid");
const strategySchema = z.enum(["orderflow", "liquidity", "imbalance", "snr", "emacross", "breakout"]);
const orderSideSchema = z.enum(["buy", "sell"]);
const strategyParamsSchema = z.object({
  riskPct: z.number().finite().min(0.1).max(100),
  rr: z.number().finite().min(0.5).max(20),
  fastEma: z.number().int().min(2).max(400),
  slowEma: z.number().int().min(3).max(400),
  lookback: z.number().int().min(3).max(240),
  volMult: z.number().finite().min(0.2).max(10),
  atrMult: z.number().finite().min(0.2).max(10),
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
  z.string().max(max).refine(value => {
    try {
      const parsed = JSON.parse(value);
      return parsed !== null && typeof parsed === "object";
    } catch {
      return false;
    }
  }, "payload JSON tidak valid");

const directEnvironmentSchema = z.enum(["demo", "live"]);
const directSymbolSchema = z.enum(["XAUTUSDT", "PAXGUSDT", "BTCUSDT"]);
const directOrderSchema = z.object({
  environment: directEnvironmentSchema,
  symbol: directSymbolSchema,
  side: orderSideSchema,
  qty: z.number().finite().positive().max(1_000),
  stopLoss: z.number().finite().positive().nullable(),
  takeProfit: z.number().finite().positive().nullable(),
});

function mapDirectError(error: unknown): never {
  if (error instanceof DirectTradeError || error instanceof DirectStoreError) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: error.message });
  }
  if (error instanceof BybitError) {
    throw new TRPCError({ code: "BAD_GATEWAY", message: error.message });
  }
  throw error;
}

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),

  voice: router({
    transcribe: protectedProcedure
      .input(z.object({
        audioUrl: z.string().url().max(2_048),
        language: z.string().trim().min(2).max(16).optional(),
        prompt: z.string().trim().max(2_000).optional(),
      }))
      .mutation(async ({ input }) => {
        const result = await transcribeAudio(input);
        if ("error" in result) {
          throw new TRPCError({ code: "BAD_REQUEST", message: result.error, cause: result });
        }
        return result;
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
        })
      )
      .query(async ({ input }) => {
        const interval = isTimeframe(input.interval) ? input.interval : "5m";
        const series = await getCandles(interval, input.limit);
        return series;
      }),
  }),

  trading: router({
    providers: protectedProcedure.query(() => listTradingProviders()),
    status: protectedProcedure.input(z.object({ mode: mt5ModeSchema })).query(async ({ input }) => {
      try {
        return await getMt5Status(input.mode);
      } catch (error) {
        if (error instanceof Mt5BridgeError) throw new TRPCError({ code: "BAD_GATEWAY", message: error.message });
        throw error;
      }
    }),
    symbols: protectedProcedure.query(async () => {
      try {
        return await discoverMt5Symbols();
      } catch (error) {
        if (error instanceof Mt5BridgeError) throw new TRPCError({ code: "BAD_GATEWAY", message: error.message });
        throw error;
      }
    }),
    account: protectedProcedure.input(z.object({ mode: mt5ModeSchema })).query(async ({ input }) => {
      try {
        return await getMt5Account(input.mode);
      } catch (error) {
        if (error instanceof Mt5BridgeError) throw new TRPCError({ code: "BAD_GATEWAY", message: error.message });
        throw error;
      }
    }),
    positions: protectedProcedure.input(z.object({ mode: mt5ModeSchema })).query(async ({ input }) => {
      try {
        return await getMt5Positions(input.mode);
      } catch (error) {
        if (error instanceof Mt5BridgeError) throw new TRPCError({ code: "BAD_GATEWAY", message: error.message });
        throw error;
      }
    }),
    confirmLive: protectedProcedure
      .input(z.object({
        mode: z.literal("live"),
        symbol: z.string().min(1).max(64),
        side: orderSideSchema,
        volume: z.number().finite().positive().max(1_000),
        sl: z.number().finite().positive().nullable(),
        tp: z.number().finite().positive().nullable(),
      }))
      .mutation(({ ctx, input }) => issueLiveConfirmation(ctx.user.openId, input)),
    placeOrder: protectedProcedure
      .input(z.object({
        mode: mt5ModeSchema,
        symbol: z.string().min(1).max(64),
        side: orderSideSchema,
        volume: z.number().finite().positive().max(1_000),
        sl: z.number().finite().positive().nullable(),
        tp: z.number().finite().positive().nullable(),
        clientOrderId: z.string().regex(/^xauterm_[a-z0-9_-]{12,80}$/),
        liveConfirmation: z.string().min(32).max(128).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const confirmationValid = input.mode === "demo" || (
          input.liveConfirmation !== undefined &&
          consumeLiveConfirmation(ctx.user.openId, input.liveConfirmation, {
            mode: input.mode,
            symbol: input.symbol,
            side: input.side,
            volume: input.volume,
            sl: input.sl,
            tp: input.tp,
          })
        );
        if (!confirmationValid) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Konfirmasi mode Live diperlukan sebelum order." });
        }
        try {
          return await placeMt5Order(input);
        } catch (error) {
          if (error instanceof Mt5BridgeError) throw new TRPCError({ code: "BAD_GATEWAY", message: error.message });
          throw error;
        }
      }),
    closePosition: protectedProcedure
      .input(z.object({ mode: mt5ModeSchema, ticket: z.string().min(1).max(80), volume: z.number().finite().positive(), liveConfirmation: z.string().min(32).max(128).optional() }))
      .mutation(async ({ input }) => {
        if (input.mode === "live") {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Konfirmasi mode Live diperlukan sebelum close." });
        }
        try {
          return await closeMt5Position(input.mode, input.ticket, input.volume, input.liveConfirmation);
        } catch (error) {
          if (error instanceof Mt5BridgeError) throw new TRPCError({ code: "BAD_GATEWAY", message: error.message });
          throw error;
        }
      }),
  }),

  autoTrade: router({
    status: protectedProcedure.query(({ ctx }) => getAutoTradeStatusForUser(ctx.user.openId)),
    startDemo: protectedProcedure
      .input(z.object({
        symbol: z.string().min(1).max(64),
        timeframe: timeframeSchema,
        strategy: autoTradeStrategySchema,
        maxSpread: z.number().finite().nonnegative().max(1_000),
        maxPositions: z.number().int().min(1).max(20),
        dailyLossPct: z.number().finite().min(0).max(100),
        candleLimit: z.number().int().min(60).max(2_000).optional(),
      }))
      .mutation(({ ctx, input }) => {
        try {
          return startAutoTrade({ ...input, mode: "demo", ownerId: ctx.user.openId, id: `auto_${ctx.user.openId}_${input.symbol}_${input.timeframe}_${input.strategy.strategy}` });
        } catch (error) {
          if (error instanceof AutoTradeError) throw new TRPCError({ code: "PRECONDITION_FAILED", message: error.message });
          throw error;
        }
      }),
    stop: protectedProcedure
      .input(z.object({ id: z.string().min(1).max(160) }))
      .mutation(({ ctx, input }) => {
        const result = stopAutoTradeForUser(input.id, ctx.user.openId);
        if (!result) throw new TRPCError({ code: "NOT_FOUND", message: "Konfigurasi auto-trade tidak ditemukan." });
        return result;
      }),
  }),

  direct: router({
    overview: protectedProcedure
      .input(z.object({ environment: directEnvironmentSchema }))
      .query(async ({ ctx, input }) => {
        try {
          return await getDirectOverview(ctx.user.openId, input.environment);
        } catch (error) {
          mapDirectError(error);
        }
      }),
    market: protectedProcedure
      .input(z.object({ environment: directEnvironmentSchema }))
      .query(async ({ input }) => {
        try {
          return await getDirectMarket(input.environment);
        } catch (error) {
          mapDirectError(error);
        }
      }),
    connect: protectedProcedure
      .input(z.object({
        environment: directEnvironmentSchema,
        label: z.string().trim().min(1).max(96),
        apiKey: z.string().trim().min(8).max(200),
        apiSecret: z.string().trim().min(8).max(400),
      }))
      .mutation(async ({ ctx, input }) => {
        try {
          return await connectExchange({ ...input, userId: ctx.user.openId });
        } catch (error) {
          mapDirectError(error);
        }
      }),
    disconnect: protectedProcedure
      .input(z.object({ environment: directEnvironmentSchema }))
      .mutation(async ({ ctx, input }) => {
        try {
          return await disconnectExchange(ctx.user.openId, input.environment);
        } catch (error) {
          mapDirectError(error);
        }
      }),
    confirmLive: protectedProcedure
      .input(directOrderSchema.extend({ environment: z.literal("live") }))
      .mutation(({ ctx, input }) => issueDirectConfirmation(ctx.user.openId, input)),
    placeOrder: protectedProcedure
      .input(directOrderSchema.extend({ liveConfirmation: z.string().min(32).max(128).optional() }))
      .mutation(async ({ ctx, input }) => {
        try {
          return await placeOrder(ctx.user.openId, input);
        } catch (error) {
          mapDirectError(error);
        }
      }),
    closePosition: protectedProcedure
      .input(z.object({
        environment: directEnvironmentSchema,
        symbol: directSymbolSchema,
        liveConfirmation: z.string().min(32).max(128).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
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
        return await getDirectAutoStatus(ctx.user.openId);
      } catch (error) {
        mapDirectError(error);
      }
    }),
    startAuto: protectedProcedure
      .input(z.object({
        environment: directEnvironmentSchema,
        symbol: directSymbolSchema,
        timeframe: timeframeSchema,
        strategy: autoTradeStrategySchema,
        maxSpread: z.number().finite().nonnegative().max(1_000),
        maxPositions: z.number().int().min(1).max(10),
        dailyLossPct: z.number().finite().min(0).max(100),
        riskPct: z.number().finite().min(0.1).max(10),
        candleLimit: z.number().int().min(60).max(1_000).optional(),
      }))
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
    tickNow: protectedProcedure
      .input(z.object({ id: z.string().min(1).max(80) }))
      .mutation(async ({ ctx, input }) => {
        try {
          return await tickAutoTrade({ configId: input.id, userId: ctx.user.openId });
        } catch (error) {
          mapDirectError(error);
        }
      }),
  }),

  terminal: router({
    load: protectedProcedure
      .input(z.object({ clientId: clientIdSchema }).optional())
      .query(async ({ ctx }) => {
        const row = await getTerminalState(ctx.user.openId);
        if (!row) return null;
        try {
          return {
            state: JSON.parse(row.state) as unknown,
            updatedAt: row.updatedAt.getTime(),
          };
        } catch {
          return null;
        }
      }),
    save: protectedProcedure
      .input(
        z.object({
          clientId: clientIdSchema.optional(),
          state: jsonText(400_000),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const ok = await saveTerminalState(ctx.user.openId, input.state);
        return { ok };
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
        const id = await saveBacktestRun({ ...input, clientId: ctx.user.openId });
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
      .input(z.object({ clientId: clientIdSchema.optional(), id: z.number().int() }))
      .mutation(async ({ ctx, input }) => {
        await deleteBacktestRun(ctx.user.openId, input.id);
        return { ok: true };
      }),
  }),
});

export type AppRouter = typeof appRouter;
