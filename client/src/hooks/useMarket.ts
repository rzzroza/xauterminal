import { useEffect, useMemo, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import type { Candle, Timeframe } from "@/lib/engine";

export type Quote = {
  symbol: "XAU/USD";
  price: number;
  bid: number;
  ask: number;
  spread: number;
  feedSpread: number;
  change: number;
  changePct: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  spot: number;
  ratio: number;
  updatedAt: number;
  source: "live" | "degraded";
  sources: { spot: string; ticks: string };
};

export function useQuote() {
  const query = trpc.market.quote.useQuery(undefined, {
    refetchInterval: 1200,
    refetchOnWindowFocus: false,
    retry: 1,
    staleTime: 0,
  });
  const [last, setLast] = useState<Quote | null>(null);
  const [flash, setFlash] = useState<"up" | "down" | null>(null);
  const prevPrice = useRef<number | null>(null);

  const quote = (query.data as Quote | null | undefined) ?? null;
  const isStale =
    !last ||
    query.isError ||
    last.source !== "live" ||
    Date.now() - last.updatedAt > 15_000;

  useEffect(() => {
    if (!quote) return;
    setLast(quote);
    if (prevPrice.current !== null && quote.price !== prevPrice.current) {
      setFlash(quote.price > prevPrice.current ? "up" : "down");
      const t = setTimeout(() => setFlash(null), 600);
      prevPrice.current = quote.price;
      return () => clearTimeout(t);
    }
    prevPrice.current = quote.price;
  }, [quote]);

  return {
    quote: last,
    flash,
    isLoading: query.isLoading,
    isError: query.isError || (!last && !query.isLoading),
    isStale,
    refetch: query.refetch,
  };
}

export function useCandles(interval: Timeframe, limit: number) {
  const query = trpc.market.candles.useQuery(
    { interval, limit },
    {
      refetchInterval: 15_000,
      refetchOnWindowFocus: false,
      retry: 1,
      staleTime: 5_000,
    }
  );
  const [candles, setCandles] = useState<Candle[]>([]);

  // drop the previous interval's series so a switch never mixes timeframes
  useEffect(() => {
    setCandles([]);
  }, [interval]);

  useEffect(() => {
    if (query.data?.candles?.length) setCandles(query.data.candles);
  }, [query.data]);

  return {
    candles,
    ratio: query.data?.ratio ?? 1,
    source: query.data?.source ?? null,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
  };
}

/** Blend the live tick into the forming candle so the chart breathes between polls. */
export function withLivePrice(
  candles: Candle[],
  price: number | null | undefined,
  intervalMs: number
): Candle[] {
  if (
    !candles.length ||
    price === null ||
    price === undefined ||
    !Number.isFinite(price)
  )
    return candles;
  const last = candles[candles.length - 1];
  const bucket = Math.floor(Date.now() / intervalMs) * intervalMs;
  const out = candles.slice();
  if (bucket > last.t) {
    out.push({
      t: bucket,
      o: last.c,
      h: Math.max(last.c, price),
      l: Math.min(last.c, price),
      c: price,
      v: 0,
    });
    return out.slice(-400);
  }
  out[out.length - 1] = {
    ...last,
    c: price,
    h: Math.max(last.h, price),
    l: Math.min(last.l, price),
  };
  return out;
}

export const intervalMs: Record<Timeframe, number> = {
  "1m": 60_000,
  "5m": 300_000,
  "15m": 900_000,
  "1h": 3_600_000,
};

export function useClientId() {
  return useMemo(() => {
    const key = "xauterm.clientId";
    try {
      const existing = localStorage.getItem(key);
      if (existing && /^cli_[a-z0-9]{8,48}$/.test(existing)) return existing;
      const random =
        globalThis.crypto?.randomUUID?.().replaceAll("-", "") ??
        `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
      const id = `cli_${random.slice(0, 48)}`;
      localStorage.setItem(key, id);
      return id;
    } catch {
      return `cli_session_${Math.random().toString(36).slice(2, 14)}${Date.now().toString(36)}`;
    }
  }, []);
}
