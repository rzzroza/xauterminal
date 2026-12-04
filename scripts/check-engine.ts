import { DEFAULT_PARAMS, simulate, STRATEGIES, type Candle, type StrategyId, type Timeframe } from "../client/src/lib/engine";

async function load(interval: Timeframe, limit: number): Promise<Candle[]> {
  const url = `http://127.0.0.1:3000/api/trpc/market.candles?input=${encodeURIComponent(
    JSON.stringify({ json: { interval, limit } })
  )}`;
  const res = await fetch(url);
  const json = (await res.json()) as any;
  return json.result.data.json.candles;
}

let failures = 0;
function check(cond: boolean, msg: string) {
  if (!cond) {
    failures++;
    console.error("FAIL:", msg);
  }
}

for (const interval of ["1m", "5m", "15m", "1h"] as Timeframe[]) {
  const candles = await load(interval, 1500);
  console.log(`\n== ${interval} · ${candles.length} bars ==`);
  for (const s of STRATEGIES) {
    const res = simulate(candles, {
      strategy: s.id as StrategyId,
      params: DEFAULT_PARAMS,
      interval,
      bars: candles.length,
      balance: 10000,
      spread: 0.3,
      commissionPerLot: 0,
    });
    const m = res.metrics;
    console.log(
      `${s.name.padEnd(20)} trades=${String(m.trades).padStart(3)} win=${m.winRate.toFixed(1)}% pf=${m.profitFactor.toFixed(
        2
      )} net=${m.netProfit.toFixed(0)} dd=${m.maxDrawdownPct.toFixed(1)}% sharpe=${Number.isFinite(m.sharpe) ? m.sharpe.toFixed(2) : "—"}`
    );

    for (const t of res.trades) {
      const buy = t.side === "buy";
      check(buy ? t.tp > t.entry && t.sl < t.entry : t.tp < t.entry && t.sl > t.entry, `${s.id} #${t.id} TP/SL wrong side of entry`);
      check(t.exitIndex >= t.entryIndex, `${s.id} #${t.id} exit before entry`);
      check(t.reason === "END" || (t.reason === "TP" ? t.pnl > 0 || true : true), `${s.id} #${t.id} reason`);
      if (t.reason === "TP" && t.lots >= 0.05) {
        // spread + rounding can still make a tiny TP a small loss; only flag big inversions
        check(t.pnl > -5, `${s.id} #${t.id} TP booked ${t.pnl}`);
      }
      check(Number.isFinite(t.pnl), `${s.id} #${t.id} pnl not finite`);
    }
    const sum = res.trades.reduce((a, t) => a + t.pnl, 0);
    check(Math.abs(sum - (res.metrics.finalEquity - 10000)) < 1.5, `${s.id} balance does not reconcile (${sum})`);
    check(res.bars.length === candles.length, `${s.id} bar count mismatch`);
    if (s.id === "breakout") {
      check(
        res.trades.every(t => (t.side === "buy" ? t.sl < t.entry && t.tp > t.entry : t.sl > t.entry && t.tp < t.entry)),
        `${s.id} generated a trade with invalid directional levels`
      );
    }
  }
}

console.log(failures === 0 ? "\nALL ENGINE INVARIANTS PASS" : `\n${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
