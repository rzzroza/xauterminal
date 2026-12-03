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
const clientIdSchema = z.string().min(8).max(64);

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
          state: z.string().max(400_000),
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
          strategy: z.string().min(1).max(48),
          strategyLabel: z.string().min(1).max(96),
          timeframe: z.string().min(1).max(8),
          bars: z.number().int().min(0).max(100_000),
          params: z.string().max(20_000),
          metrics: z.string().max(40_000),
          trades: z.string().max(300_000),
          equity: z.string().max(200_000),
          netProfit: z.number().int(),
          winRate: z.number().int().min(0).max(100),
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
