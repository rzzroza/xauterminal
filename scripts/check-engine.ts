import {
  DEFAULT_PARAMS,
  normalizeParams,
  PARAM_KEYS,
  simulate,
  STRATEGIES,
  TF_MS,
  type Candle,
  type StrategyId,
  type Timeframe,
} from "../client/src/lib/engine";

let failures = 0;
function check(cond: boolean, msg: string) {
  if (!cond) {
    failures++;
    console.error("FAIL:", msg);
  }
}

function fixture(interval: Timeframe, count = 1500): Candle[] {
  const step = TF_MS[interval];
  const lastOpen = Math.floor(Date.now() / step) * step - step;
  const out: Candle[] = [];
  let previous = 2400;
  for (let i = 0; i < count; i++) {
    const close =
      2400 +
      0.001 * i +
      2.8 * Math.sin(i / 31) +
      1.1 * Math.sin(i / 7) +
      0.6 * Math.sin(i / 3.7);
    const open = previous;
    const wick = 0.12 + ((i * 17) % 13) / 100;
    out.push({
      t: lastOpen - (count - i - 1) * step,
      o: open,
      h: Math.max(open, close) + wick,
      l: Math.min(open, close) - wick,
      c: close,
      v: 90 + ((i * 29) % 80),
    });
    previous = close;
  }
  return out;
}

const normalized = normalizeParams({});
for (const key of PARAM_KEYS) {
  check(
    Number.isFinite(normalized[key]),
    `normalized param ${key} is not finite`
  );
}
check(
  normalized.scalpFast < normalized.scalpSlow,
  "normalized scalp EMA order invalid"
);
check(normalized.fastEma < normalized.slowEma, "normalized EMA order invalid");
check(
  normalized.stochLow < normalized.stochHigh,
  "normalized stochastic band invalid"
);
check(normalized.rsiLow < normalized.rsiHigh, "normalized RSI band invalid");
check(normalized.fibLow < normalized.fibHigh, "normalized fib zone invalid");

for (const interval of ["1m", "5m", "15m", "1h"] as Timeframe[]) {
  const candles = fixture(interval);
  console.log(`\n== ${interval} · ${candles.length} deterministic bars ==`);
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
      `${s.name.padEnd(26)} trades=${String(m.trades).padStart(3)} win=${m.winRate.toFixed(1)}% pf=${m.profitFactor.toFixed(
        2
      )} net=${m.netProfit.toFixed(0)} dd=${m.maxDrawdownPct.toFixed(1)}%`
    );
    check(m.trades === res.trades.length, `${s.id} trade count mismatch`);
    check(
      Number.isFinite(m.finalEquity) && m.finalEquity >= 0,
      `${s.id} invalid final equity`
    );
    check(
      Number.isFinite(m.winRate) && m.winRate >= 0 && m.winRate <= 100,
      `${s.id} invalid win rate`
    );
    check(
      Number.isFinite(m.maxDrawdownPct) &&
        m.maxDrawdownPct >= 0 &&
        m.maxDrawdownPct <= 100,
      `${s.id} invalid drawdown`
    );
    check(
      res.equity.every(Number.isFinite),
      `${s.id} equity contains non-finite values`
    );

    for (const t of res.trades) {
      const buy = t.side === "buy";
      check(
        buy
          ? t.tp > t.entry && t.sl < t.entry
          : t.tp < t.entry && t.sl > t.entry,
        `${s.id} #${t.id} TP/SL wrong side of entry`
      );
      check(t.exitIndex >= t.entryIndex, `${s.id} #${t.id} exit before entry`);
      check(
        t.entry > 0 && t.exit > 0 && t.sl > 0 && t.tp > 0,
        `${s.id} #${t.id} non-positive price level`
      );
      check(
        t.lots >= 0.01 && t.lots <= 5,
        `${s.id} #${t.id} lots out of range`
      );
      check(
        t.reason === "TP" || t.reason === "SL" || t.reason === "END",
        `${s.id} #${t.id} invalid exit reason`
      );
      check(Number.isFinite(t.pnl), `${s.id} #${t.id} pnl not finite`);
    }
    const sum = res.trades.reduce((a, t) => a + t.pnl, 0);
    check(
      Math.abs(sum - (res.metrics.finalEquity - 10000)) < 1.5,
      `${s.id} balance does not reconcile (${sum})`
    );
    check(res.bars.length === candles.length, `${s.id} bar count mismatch`);
  }
}

const unknown = simulate([], {
  strategy: "does-not-exist" as StrategyId,
  params: DEFAULT_PARAMS,
  interval: "1m",
  bars: 0,
  balance: 10000,
  spread: 0.3,
  commissionPerLot: 0,
});
check(
  unknown.trades.length === 0,
  "unknown strategy id must fail closed without trades"
);

console.log(
  failures === 0 ? "\nALL ENGINE INVARIANTS PASS" : `\n${failures} FAILURES`
);
process.exit(failures === 0 ? 0 : 1);
