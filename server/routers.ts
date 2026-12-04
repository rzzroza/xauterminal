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

const timeframeSchema = z.enum(["1m", "5m", "15m", "1h"]);
const clientIdSchema = z.string().regex(/^cli_[a-z0-9_]{8,60}$/, "clientId tidak valid");
const strategySchema = z.enum(["orderflow", "imbalance", "snr", "emacross", "breakout"]);
const orderSideSchema = z.enum(["buy", "sell"]);
const jsonText = (max: number) =>
  z.string().max(max).refine(value => {
    try {
      const parsed = JSON.parse(value);
      return parsed !== null && typeof parsed === "object";
    } catch {
      return false;
    }
  }, "payload JSON tidak valid");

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

  terminal: router({
    load: publicProcedure
      .input(z.object({ clientId: clientIdSchema }))
      .query(async ({ input }) => {
        const row = await getTerminalState(input.clientId);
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
    save: publicProcedure
      .input(
        z.object({
          clientId: clientIdSchema,
          state: jsonText(400_000),
        })
      )
      .mutation(async ({ input }) => {
        const ok = await saveTerminalState(input.clientId, input.state);
        return { ok };
      }),
  }),

  backtest: router({
    saveRun: publicProcedure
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
      .mutation(async ({ input }) => {
        const id = await saveBacktestRun(input);
        return { id };
      }),
    listRuns: publicProcedure
      .input(z.object({ clientId: clientIdSchema }))
      .query(async ({ input }) => {
        const rows = await listBacktestRuns(input.clientId);
        return rows.map(r => ({
          ...r,
          createdAt: r.createdAt.getTime(),
        }));
      }),
    deleteRun: publicProcedure
      .input(z.object({ clientId: clientIdSchema, id: z.number().int() }))
      .mutation(async ({ input }) => {
        await deleteBacktestRun(input.clientId, input.id);
        return { ok: true };
      }),
  }),
});

export type AppRouter = typeof appRouter;
