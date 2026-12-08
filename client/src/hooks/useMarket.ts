import { useEffect, useMemo, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";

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
