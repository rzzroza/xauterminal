import { COOKIE_NAME } from "@shared/const";
import { z } from "zod";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import {
  deleteBacktestRun,
  getTerminalState,
  listBacktestRuns,
  saveBacktestRun,
  saveTerminalState,
} from "./db";
import { getCandles, getQuote, isTimeframe } from "./market";

const timeframeSchema = z.enum(["1m", "5m", "15m", "1h"]);
const clientIdSchema = z.string().regex(/^cli_[a-z0-9_]{8,60}$/, "clientId tidak valid");
const strategySchema = z.enum(["orderflow", "imbalance", "snr", "emacross", "breakout"]);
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
