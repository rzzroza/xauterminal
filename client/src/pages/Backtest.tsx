import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from "react";
import { toast } from "sonner";
import { Link } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import CandleChart, { type ChartMarker } from "@/components/CandleChart";
import EquityCurve from "@/components/EquityCurve";
import TerminalShell from "@/components/TerminalShell";
import { EmptyRow, Panel, Segmented, StatCell } from "@/components/ui-kit";
import { useClientId } from "@/hooks/useMarket";
import { trpc } from "@/lib/trpc";
import {
  computeMetrics,
  DEFAULT_PARAMS,
  isStrategyId,
  normalizeParams,
  PARAM_DEFS,
  PARAM_KEYS,
  simulate,
  STRATEGIES,
  STRATEGY_PARAM_KEYS,
  type BacktestResult,
  type ParamKey,
  type StrategyId,
  type StrategyParams,
  type Timeframe,
} from "@/lib/engine";
import {
  fmtLots,
  fmtMoney,
  fmtPct,
  fmtPrice,
  fmtTime,
  signedClass,
} from "@/lib/format";

const TF: { value: Timeframe; label: string }[] = [
  { value: "1m", label: "1m" },
  { value: "5m", label: "5m" },
  { value: "15m", label: "15m" },
  { value: "1h", label: "1H" },
];

const BAR_OPTIONS = [
  { value: "800", label: "800" },
  { value: "1500", label: "1.500" },
  { value: "2500", label: "2.500" },
];

/** Fewer visible candles on narrow screens keep each bar readable. */
const chartWindowForWidth = (width: number) =>
  width < 640 ? 48 : width < 1024 ? 120 : 240;

type ParamText = Record<ParamKey, string>;

const initialText = (): ParamText =>
  Object.fromEntries(
    Object.entries(DEFAULT_PARAMS).map(([k, v]) => [k, String(v)])
  ) as ParamText;

const toParamText = (params: StrategyParams): ParamText =>
  Object.fromEntries(
    PARAM_KEYS.map(key => [key, String(params[key])])
  ) as ParamText;

const num = (raw: string, fallback: number) => {
  const n = Number(String(raw).replace(",", "."));
  return Number.isFinite(n) ? n : fallback;
};
const clamp = (n: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, n));

function TextField({
  label,
  value,
  onChange,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
}) {
  return (
    <label className="block">
      <span className="label mb-1 flex items-center justify-between">
        {label}
        {hint && (
          <span className="num text-[9px] normal-case tracking-normal text-[var(--muted-foreground)]">
            {hint}
          </span>
        )}
      </span>
      <input
        className="field"
        inputMode="decimal"
        value={value}
        onChange={e => onChange(e.target.value)}
      />
    </label>
  );
}

export default function Backtest() {
  const clientId = useClientId();

  // Catatan: Candle yang digunakan adalah data historis real dari exchange,
  // bukan data acak atau sintetik. Setiap simulasi menggunakan data yang
  // sama-sama sumber, sehingga hasil bisa diulang (deterministik).
  const utils = trpc.useUtils();
  const { user, loading: authLoading } = useAuth();

  const [strategy, setStrategy] = useState<StrategyId>("orderflow");
  const [paramText, setParamText] = useState<ParamText>(initialText);
  const [timeframe, setTimeframe] = useState<Timeframe>("15m");
  const [barCount, setBarCount] = useState("1500");
  const [balanceInput, setBalanceInput] = useState("10000");
  const [spreadInput, setSpreadInput] = useState("0.30");
  const [commissionInput, setCommissionInput] = useState("0");
  const [chartWindow, setChartWindow] = useState(() =>
    chartWindowForWidth(window.innerWidth)
  );

  const [result, setResult] = useState<BacktestResult | null>(null);
  const [cursor, setCursor] = useState(0);
  const [running, setRunning] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [openRun, setOpenRun] = useState<number | null>(null);

  useEffect(() => {
    const updateChartWindow = () => {
      const next = chartWindowForWidth(window.innerWidth);
      setChartWindow(current => (current === next ? current : next));
    };
    window.addEventListener("resize", updateChartWindow, { passive: true });
    return () => window.removeEventListener("resize", updateChartWindow);
  }, []);

  const params: StrategyParams = useMemo(() => {
    const raw: Partial<StrategyParams> = {};
    for (const key of PARAM_KEYS)
      raw[key] = num(paramText[key], DEFAULT_PARAMS[key]);
    return normalizeParams(raw);
  }, [paramText]);

  const meta = STRATEGIES.find(s => s.id === strategy) ?? STRATEGIES[0];
  const deferredCursor = useDeferredValue(cursor);

  const runsQuery = trpc.backtest.listRuns.useQuery(
    { clientId },
    {
      // The vault is per account; avoid a guaranteed 401 for anonymous use.
      enabled: Boolean(user),
      refetchOnWindowFocus: false,
      retry: 1,
    }
  );
  const saveRun = trpc.backtest.saveRun.useMutation({
    onSuccess: () => {
      utils.backtest.listRuns.invalidate();
      toast.success("Run tersimpan di Trade Vault");
    },
    onError: e => toast.error(`Gagal menyimpan: ${e.message}`),
  });
  const deleteRun = trpc.backtest.deleteRun.useMutation({
    onSuccess: () => utils.backtest.listRuns.invalidate(),
  });

  const run = useCallback(async () => {
    setLoading(true);
    setError(null);
    setRunning(false);
    try {
      const requestedBars = Math.round(clamp(num(barCount, 1500), 60, 3000));
      const data = await utils.market.candles.fetch({
        interval: timeframe,
        limit: requestedBars,
        closedOnly: true,
      });
      if (!data?.candles?.length)
        throw new Error("Feed mengembalikan data kosong.");
      const res = simulate(data.candles, {
        strategy,
        params,
        interval: timeframe,
        bars: data.candles.length,
        balance: Math.max(500, num(balanceInput, 10000)),
        spread: Math.max(0, num(spreadInput, 0.3)),
        commissionPerLot: Math.max(0, num(commissionInput, 0)),
      });
      if (res.bars.length === 0)
        throw new Error("Data candle tidak valid setelah pembersihan.");
      setResult(res);
      setCursor(Math.max(0, Math.min(60, res.bars.length - 1)));
      setRunning(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menjalankan simulasi.");
    } finally {
      setLoading(false);
    }
  }, [
    utils,
    timeframe,
    barCount,
    strategy,
    params,
    balanceInput,
    spreadInput,
    commissionInput,
  ]);

  // Playback loop — advances the cursor at a steady, readable pace.
  useEffect(() => {
    if (!running || !result) return;
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const loop = (now: number) => {
      const dt = Math.min(250, now - last);
      last = now;
      acc += (dt / 1000) * 16;
      if (acc >= 1) {
        const steps = Math.floor(acc);
        acc -= steps;
        setCursor(c => Math.min(result.bars.length - 1, c + steps));
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [running, result]);

  useEffect(() => {
    if (result && cursor >= result.bars.length - 1 && running)
      setRunning(false);
  }, [cursor, result, running]);

  const finished = !!result && cursor >= result.bars.length - 1;

  // Keyboard: space = play/pause, → = one bar, R = reset.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
        return;
      if (!result) return;
      if (e.code === "Space") {
        e.preventDefault();
        if (cursor >= result.bars.length - 1) {
          setCursor(0);
          setRunning(true);
        } else {
          setRunning(r => !r);
        }
      } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        setRunning(false);
        setCursor(c =>
          e.key === "ArrowRight"
            ? Math.min(result.bars.length - 1, c + 1)
            : Math.max(0, c - 1)
        );
      } else if (e.key.toLowerCase() === "r") {
        setRunning(false);
        setCursor(0);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [result, cursor]);

  const view = useMemo(() => {
    if (!result) return null;
    const bars = result.bars.slice(0, cursor + 1);
    const eq = result.equity.slice(0, cursor + 1);
    const trades = result.trades.filter(t => t.exitIndex <= cursor);
    let inMarket = 0;
    for (const b of bars) if (b.pos) inMarket++;
    const metrics = computeMetrics(
      eq,
      trades,
      result.config.balance,
      result.config.interval,
      inMarket,
      result.candles.slice(0, cursor + 1).map(c => c.t)
    );
    return {
      bars,
      eq,
      trades,
      metrics,
      pos: bars[bars.length - 1]?.pos ?? null,
    };
  }, [result, cursor]);

  const windowStart = Math.max(0, cursor + 1 - chartWindow);
  const visibleCandles = useMemo(
    () => (result ? result.candles.slice(windowStart, cursor + 1) : []),
    [result, windowStart, cursor]
  );

  const markers: ChartMarker[] = useMemo(() => {
    if (!view) return [];
    const out: ChartMarker[] = [];
    for (const t of view.trades.slice(-120)) {
      if (t.entryIndex >= windowStart) {
        out.push({
          index: t.entryIndex - windowStart,
          price: t.entry,
          kind: "entry",
          side: t.side,
        });
      }
      if (t.exitIndex >= windowStart) {
        out.push({
          index: t.exitIndex - windowStart,
          price: t.exit,
          kind: "exit",
          side: t.side,
        });
      }
    }
    if (view.pos && view.pos.entryIndex >= windowStart) {
      out.push({
        index: view.pos.entryIndex - windowStart,
        price: view.pos.entry,
        kind: "entry",
        side: view.pos.side,
      });
    }
    return out;
  }, [view, windowStart]);

  const save = () => {
    if (!result) return;
    setSaving(true);
    // Always persist the completed run, independent of playback cursor; a user
    // pressing “Simpan ke vault” mid-replay must not save a truncated backtest.
    saveRun.mutate(
      {
        clientId,
        strategy: result.config.strategy,
        strategyLabel:
          STRATEGIES.find(s => s.id === result.config.strategy)?.name ??
          result.config.strategy,
        timeframe: result.config.interval,
        bars: result.bars.length,
        params: JSON.stringify(result.config.params),
        metrics: JSON.stringify(result.metrics),
        trades: JSON.stringify(result.trades),
        equity: JSON.stringify(result.equity.filter((_, i) => i % 8 === 0)),
        netProfit: Math.round(result.metrics.netProfit),
        winRate: Math.round(result.metrics.winRate),
      },
      { onSettled: () => setSaving(false) }
    );
  };

  const applySaved = (runRow: {
    strategy: string;
    timeframe: string;
    bars: number;
    params: string;
  }) => {
    try {
      const saved = normalizeParams(
        JSON.parse(runRow.params) as Partial<StrategyParams>
      );
      setStrategy(
        isStrategyId(runRow.strategy) ? runRow.strategy : "orderflow"
      );
      setTimeframe(
        TF.some(item => item.value === runRow.timeframe)
          ? (runRow.timeframe as Timeframe)
          : "15m"
      );
      setBarCount(String(runRow.bars));
      setParamText(toParamText(saved));
      toast("Konfigurasi diterapkan", {
        description: "Tekan jalankan untuk simulasi ulang.",
      });
    } catch {
      toast.error("Parameter tersimpan tidak valid.");
    }
  };

  const pf = view
    ? view.metrics.profitFactor >= 99
      ? "∞"
      : view.metrics.profitFactor.toFixed(2)
    : "-";
  const sharpe =
    view && Number.isFinite(view.metrics.sharpe)
      ? view.metrics.sharpe.toFixed(2)
      : "-";

  return (
    <TerminalShell>
      <h1 className="sr-only">Realtime Backtest</h1>
      <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(260px,318px)_minmax(0,1fr)]">
        {/* ---------------- config rail ---------------- */}
        <div className="flex min-w-0 flex-col gap-3">
          <Panel title="Strategi" meta={meta.tagline} bracket>
            <div className="scroll-thin flex max-h-72 flex-col overflow-y-auto lg:max-h-[520px]">
              {STRATEGIES.map(s => {
                const active = s.id === strategy;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setStrategy(s.id)}
                    aria-pressed={active}
                    className={`border-b border-[var(--hair)] px-3 py-2.5 text-left transition-colors last:border-0 ${
                      active
                        ? "bg-[var(--amber-soft)]"
                        : "hover:bg-[var(--panel-2)]"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${active ? "bg-[var(--amber)]" : "bg-[var(--hair-strong)]"}`}
                      />
                      <span
                        className={`num text-[12px] ${active ? "text-[var(--amber)]" : "text-[var(--foreground)]"}`}
                      >
                        {s.name}
                      </span>
                      <span className="num ml-auto text-[9px] text-[var(--muted-foreground)]">
                        {s.tagline}
                      </span>
                    </div>
                    <p className="mt-1 pl-3.5 text-[10px] leading-relaxed text-[var(--muted-foreground)]">
                      {s.blurb}
                    </p>
                  </button>
                );
              })}
            </div>
          </Panel>

          <Panel title="Parameter" meta="risiko & strategi">
            <div className="grid grid-cols-2 gap-2.5 p-3">
              <TextField
                label={PARAM_DEFS.riskPct.label}
                value={paramText.riskPct}
                hint={PARAM_DEFS.riskPct.hint}
                onChange={v => setParamText(p => ({ ...p, riskPct: v }))}
              />
              <TextField
                label={PARAM_DEFS.rr.label}
                value={paramText.rr}
                hint={PARAM_DEFS.rr.hint}
                onChange={v => setParamText(p => ({ ...p, rr: v }))}
              />
              {STRATEGY_PARAM_KEYS[strategy]
                .filter(key => key !== "riskPct" && key !== "rr")
                .map(key => (
                  <TextField
                    key={key}
                    label={PARAM_DEFS[key].label}
                    value={paramText[key]}
                    hint={PARAM_DEFS[key].hint}
                    onChange={v => setParamText(p => ({ ...p, [key]: v }))}
                  />
                ))}
              <TextField
                label="Spread"
                value={spreadInput}
                hint="$"
                onChange={setSpreadInput}
              />
              <TextField
                label="Saldo awal"
                value={balanceInput}
                hint="$"
                onChange={setBalanceInput}
              />
              <TextField
                label="Komisi / lot"
                value={commissionInput}
                hint="$"
                onChange={setCommissionInput}
              />
              <p className="col-span-2 text-[9px] leading-relaxed text-[var(--muted-foreground)]">
                Parameter mengikuti strategi terpilih. Filter spike berita
                adalah proksi volatilitas (range candle vs ATR), bukan kalender
                ekonomi; hindari rilis high-impact secara manual. Backtest
                memakai SL/TP tetap, trailing stop belum dimodelkan.
              </p>
            </div>
          </Panel>

          <Panel title="Data uji">
            <div className="space-y-3 p-3">
              <div>
                <span className="label mb-1.5 block">Timeframe</span>
                <Segmented
                  options={TF}
                  value={timeframe}
                  onChange={setTimeframe}
                  size="md"
                  className="w-full"
                />
              </div>
              <div>
                <span className="label mb-1.5 block">Jumlah bar</span>
                <Segmented
                  options={BAR_OPTIONS}
                  value={barCount}
                  onChange={setBarCount}
                  size="md"
                  className="w-full"
                />
              </div>
              <button
                type="button"
                onClick={run}
                disabled={loading}
                className="btn-amber w-full py-2.5 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading
                  ? "Mengambil data…"
                  : result
                    ? "Jalankan ulang"
                    : "Muat data & jalankan"}
              </button>
              {error && (
                <p
                  role="alert"
                  className="border-l-2 border-[var(--down)] bg-[var(--down-soft)] px-2 py-1.5 text-[11px] text-[var(--down)]"
                >
                  {error}
                </p>
              )}
              <p className="num text-[9px] leading-relaxed text-[var(--muted-foreground)]">
                Candle historis dikalibrasi ke spot XAU. Entry di open bar
                berikutnya, SL dicek sebelum TP, stop/target dihitung ulang dari
                harga fill, spread dibebankan saat entry dan exit.
              </p>
            </div>
          </Panel>
        </div>

        {/* ---------------- stage ---------------- */}
        <div className="flex min-w-0 flex-col gap-3">
          <Panel
            title="Simulasi bar-per-bar"
            meta={
              result
                ? `${result.config.interval} · ${result.bars.length} bar · ${meta.name}`
                : "belum dijalankan"
            }
            bracket
            action={
              result ? (
                <div className="flex w-full flex-wrap items-center justify-start gap-1.5 sm:w-auto sm:justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      if (finished) {
                        setCursor(0);
                        setRunning(true);
                        return;
                      }
                      setRunning(r => !r);
                    }}
                    className={`num px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider ${
                      running
                        ? "border border-[var(--amber)] text-[var(--amber)]"
                        : "btn-amber"
                    }`}
                  >
                    {running ? "Pause" : finished ? "Putar ulang" : "Play"}
                  </button>
                </div>
              ) : null
            }
            bodyClassName="p-0"
          >
            {result ? (
              <>
                <div className="relative">
                  <CandleChart
                    candles={visibleCandles}
                    showEma={false}
                    showVolume
                    markers={markers}
                    position={
                      view?.pos
                        ? {
                            side: view.pos.side,
                            entry: view.pos.entry,
                            sl: view.pos.sl,
                            tp: view.pos.tp,
                          }
                        : null
                    }
                    lastPrice={result.candles[cursor]?.c ?? null}
                    height={320}
                  />
                  {view?.pos && (
                    <div className="absolute right-2 top-2 flex items-center gap-2 border border-[var(--hair-strong)] bg-[var(--panel)] px-2 py-1">
                      <span
                        className="num text-[10px] font-semibold"
                        style={{
                          color:
                            view.pos.side === "buy"
                              ? "var(--up)"
                              : "var(--down)",
                        }}
                      >
                        {view.pos.side === "buy" ? "LONG" : "SHORT"}
                      </span>
                      <span className="num text-[10px]">
                        {fmtLots(view.pos.lots)} lot
                      </span>
                      <span className="num text-[10px] text-[var(--muted-foreground)]">
                        @ {fmtPrice(view.pos.entry)}
                      </span>
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3 border-t border-[var(--hair)] px-3 py-2">
                  <span className="num text-[10px] text-[var(--muted-foreground)]">
                    bar {cursor + 1} / {result.bars.length}
                  </span>
                  <div className="h-1 min-w-[120px] flex-1 bg-[var(--hair)]">
                    <div
                      className="h-full bg-[var(--amber)] transition-[width] duration-75"
                      style={{
                        width: `${((cursor + 1) / result.bars.length) * 100}%`,
                      }}
                    />
                  </div>
                  <span className="num text-[10px] text-[var(--muted-foreground)]">
                    {result.candles[cursor]
                      ? `${fmtTime(result.candles[cursor].t, true)} UTC`
                      : "-"}
                  </span>
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
                <h3 className="num text-[14px] text-[var(--foreground)]">
                  Mesin menunggu konfigurasi
                </h3>
                <p className="max-w-sm text-[12px] leading-relaxed text-[var(--muted-foreground)]">
                  Pilih strategi, atur risiko, lalu muat candle historis.
                  Simulasi berjalan bar demi bar dengan kecepatan yang nyaman
                  dibaca (spasi = play/pause, ←/→ = satu bar).
                </p>
              </div>
            )}
          </Panel>

          {view && result && (
            <>
              <Panel
                title="Ringkasan hasil"
                meta="7 metrik simulasi"
                bodyClassName="grid grid-cols-2 gap-px bg-[var(--hair)] sm:grid-cols-3 xl:grid-cols-7"
              >
                <StatCell
                  className="bg-[var(--panel)]"
                  label="Net profit"
                  value={fmtMoney(view.metrics.netProfit)}
                  tone={view.metrics.netProfit >= 0 ? "up" : "down"}
                  hint={fmtPct(view.metrics.returnPct)}
                />
                <StatCell
                  className="bg-[var(--panel)]"
                  label="Win rate"
                  value={`${view.metrics.winRate.toFixed(1)}%`}
                  hint={`${view.metrics.wins}W / ${view.metrics.losses}L`}
                />
                <StatCell
                  className="bg-[var(--panel)]"
                  label="Profit factor"
                  value={pf}
                  hint="gross win/loss"
                />
                <StatCell
                  className="bg-[var(--panel)]"
                  label="Max drawdown"
                  value={fmtMoney(view.metrics.maxDrawdown)}
                  tone="down"
                  hint={`${view.metrics.maxDrawdownPct.toFixed(2)}%`}
                />
                <StatCell
                  className="bg-[var(--panel)]"
                  label="Sharpe"
                  value={sharpe}
                  tone={
                    !Number.isFinite(view.metrics.sharpe)
                      ? "muted"
                      : view.metrics.sharpe >= 0
                        ? "default"
                        : "down"
                  }
                  hint="harian × √252"
                />
                <StatCell
                  className="bg-[var(--panel)]"
                  label="Trades"
                  value={String(view.metrics.trades)}
                  hint={`exposure ${view.metrics.exposure.toFixed(0)}%`}
                />
                <StatCell
                  className="col-span-2 bg-[var(--panel)] sm:col-span-3 xl:col-span-1"
                  label="Expectancy"
                  value={fmtMoney(view.metrics.expectancy)}
                  tone={view.metrics.expectancy >= 0 ? "up" : "down"}
                  hint={`avg W ${fmtMoney(view.metrics.avgWin)}`}
                />
              </Panel>

              <div className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
                <Panel
                  title="Equity curve"
                  meta={`${fmtMoney(view.metrics.finalEquity)} dari ${fmtMoney(result.config.balance)}`}
                  action={
                    <div className="flex w-full flex-wrap gap-1.5 sm:w-auto sm:justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          localStorage.setItem(
                            "xauterm.autotrade.config",
                            JSON.stringify(result.config)
                          );
                          window.location.assign("/live");
                        }}
                        className="btn-amber min-h-11 flex-1 px-2 py-1 sm:flex-none"
                      >
                        Gunakan di Live
                      </button>
                      {user ? (
                        <button
                          type="button"
                          onClick={save}
                          disabled={saving}
                          className="btn-amber min-h-11 flex-1 px-2 py-1 disabled:opacity-50 sm:flex-none"
                        >
                          {saving ? "Menyimpan…" : "Simpan ke vault"}
                        </button>
                      ) : (
                        <Link
                          href="/login?next=%2Fbacktest"
                          className="btn-ghost inline-flex min-h-11 flex-1 items-center justify-center px-2 py-1 sm:flex-none"
                        >
                          Masuk untuk menyimpan
                        </Link>
                      )}
                    </div>
                  }
                >
                  <div className="p-2">
                    <EquityCurve
                      equity={result.equity.slice(0, deferredCursor + 1)}
                      initial={result.config.balance}
                      times={result.candles
                        .slice(0, deferredCursor + 1)
                        .map(c => c.t)}
                    />
                  </div>
                </Panel>

                <Panel
                  title="Trade log"
                  meta={`${Math.min(60, view.trades.length)} / ${view.trades.length} tertutup`}
                  bodyClassName="min-w-0 max-h-[260px] overflow-auto scroll-thin"
                >
                  <table className="w-full min-w-[360px] border-collapse sm:min-w-[420px]">
                    <thead className="sticky top-0 bg-[var(--panel)]">
                      <tr className="border-b border-[var(--hair)] text-left">
                        {[
                          "#",
                          "Side",
                          "Entry",
                          "Exit",
                          "Lot",
                          "P/L",
                          "Exit",
                        ].map(h => (
                          <th key={h} className="label px-2.5 py-2 font-normal">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {view.trades.length === 0 && (
                        <EmptyRow colSpan={7}>
                          Belum ada trade yang tertutup.
                        </EmptyRow>
                      )}
                      {[...view.trades]
                        .reverse()
                        .slice(0, 60)
                        .map(t => (
                          <tr
                            key={t.id}
                            className="border-b border-[var(--hair)] last:border-0 hover:bg-[var(--panel-2)]"
                          >
                            <td className="num px-2.5 py-1.5 text-[10px] text-[var(--muted-foreground)]">
                              {t.id}
                            </td>
                            <td className="px-2.5 py-1.5">
                              <span
                                className="num text-[10px]"
                                style={{
                                  color:
                                    t.side === "buy"
                                      ? "var(--up)"
                                      : "var(--down)",
                                }}
                              >
                                {t.side === "buy" ? "LONG" : "SHORT"}
                              </span>
                            </td>
                            <td className="num px-2.5 py-1.5 text-[10px]">
                              {fmtPrice(t.entry)}
                            </td>
                            <td className="num px-2.5 py-1.5 text-[10px]">
                              {fmtPrice(t.exit)}
                            </td>
                            <td className="num px-2.5 py-1.5 text-[10px]">
                              {fmtLots(t.lots)}
                            </td>
                            <td
                              className={`num px-2.5 py-1.5 text-[11px] ${signedClass(t.pnl)}`}
                            >
                              {fmtMoney(t.pnl)}
                            </td>
                            <td className="px-2.5 py-1.5">
                              <span
                                className="num border border-[var(--hair)] px-1 py-0.5 text-[8px] tracking-wider"
                                style={{
                                  color:
                                    t.reason === "TP"
                                      ? "var(--up)"
                                      : t.reason === "SL"
                                        ? "var(--down)"
                                        : "var(--muted-foreground)",
                                }}
                              >
                                {t.reason}
                              </span>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </Panel>
              </div>
            </>
          )}

          <Panel
            title="Run tersimpan"
            meta="Trade Vault"
            bodyClassName="divide-y divide-[var(--hair)]"
          >
            {!authLoading && !user && (
              <div className="flex flex-wrap items-center gap-2 px-3 py-4 text-[11px] text-[var(--muted-foreground)]">
                <span>
                  Trade Vault menyimpan run per akun. Masuk untuk memuat
                  histori.
                </span>
                <Link
                  href="/login?next=%2Fbacktest"
                  className="btn-ghost inline-flex min-h-11 items-center px-2 py-1"
                >
                  Masuk
                </Link>
              </div>
            )}
            {runsQuery.isLoading && (
              <p className="px-3 py-4 text-[11px] text-[var(--muted-foreground)]">
                Memuat…
              </p>
            )}
            {runsQuery.isError && (
              <div
                role="alert"
                className="flex flex-wrap items-center gap-2 px-3 py-3 text-[11px] text-[var(--down)]"
              >
                <span>
                  Trade Vault tidak dapat dihubungi: {runsQuery.error.message}
                </span>
                <button
                  type="button"
                  className="btn-ghost min-h-11 px-2 py-1"
                  onClick={() => void runsQuery.refetch()}
                >
                  Coba lagi
                </button>
              </div>
            )}
            {runsQuery.data?.length === 0 && (
              <p className="px-3 py-4 text-[11px] text-[var(--muted-foreground)]">
                Belum ada run tersimpan. Jalankan simulasi lalu tekan “Simpan ke
                vault”.
              </p>
            )}
            {runsQuery.data?.map(r => {
              const expanded = openRun === r.id;
              let savedEquity: number[] = [];
              let savedMetrics: {
                profitFactor?: number;
                maxDrawdownPct?: number;
                sharpe?: number | null;
                trades?: number;
              } | null = null;
              try {
                savedEquity = JSON.parse(r.equity) as number[];
                savedMetrics = JSON.parse(r.metrics);
              } catch {
                savedEquity = [];
              }
              return (
                <div key={r.id}>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2">
                    <button
                      type="button"
                      onClick={() => setOpenRun(expanded ? null : r.id)}
                      aria-expanded={expanded}
                      className="num flex items-center gap-2 text-[11px] text-[var(--foreground)] hover:text-[var(--amber)]"
                    >
                      <span className="text-[var(--amber)]">
                        {expanded ? "−" : "+"}
                      </span>
                      {r.strategyLabel}
                    </button>
                    <span className="num text-[10px] text-[var(--muted-foreground)]">
                      {r.timeframe} · {r.bars} bar ·{" "}
                      {fmtTime(r.createdAt, true)}
                    </span>
                    <span
                      className={`num text-[11px] ${signedClass(r.netProfit)}`}
                    >
                      {fmtMoney(r.netProfit)}
                    </span>
                    <span className="num text-[10px] text-[var(--muted-foreground)]">
                      WR {r.winRate}%
                    </span>
                    <div className="ml-auto flex gap-1.5">
                      <button
                        type="button"
                        className="btn-ghost min-h-11 px-2 py-1"
                        onClick={() => applySaved(r)}
                      >
                        Terapkan
                      </button>
                      <button
                        type="button"
                        className="btn-ghost min-h-11 px-2 py-1 hover:!border-[var(--down)] hover:!text-[var(--down)]"
                        onClick={() => deleteRun.mutate({ clientId, id: r.id })}
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                  {expanded && (
                    <div className="grid gap-3 border-t border-[var(--hair)] bg-[var(--panel-2)] px-3 py-3 lg:grid-cols-[minmax(0,1fr)_280px]">
                      <div>
                        {savedEquity.length > 1 ? (
                          <EquityCurve
                            equity={savedEquity}
                            initial={savedEquity[0]}
                            height={132}
                          />
                        ) : (
                          <p className="num text-[10px] text-[var(--muted-foreground)]">
                            Equity curve tidak tersedia.
                          </p>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-x-3 gap-y-2 self-start">
                        <div>
                          <div className="label mb-1">Profit factor</div>
                          <div className="num text-[12px]">
                            {savedMetrics?.profitFactor?.toFixed(2) ?? "-"}
                          </div>
                        </div>
                        <div>
                          <div className="label mb-1">Max DD</div>
                          <div className="num text-[12px] text-[var(--down)]">
                            {savedMetrics?.maxDrawdownPct != null
                              ? `${savedMetrics.maxDrawdownPct.toFixed(1)}%`
                              : "-"}
                          </div>
                        </div>
                        <div>
                          <div className="label mb-1">Sharpe</div>
                          <div className="num text-[12px]">
                            {savedMetrics?.sharpe != null
                              ? savedMetrics.sharpe.toFixed(2)
                              : "-"}
                          </div>
                        </div>
                        <div>
                          <div className="label mb-1">Trades</div>
                          <div className="num text-[12px]">
                            {savedMetrics?.trades ?? "-"}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </Panel>
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={exportCsv}
              className="btn-amber min-h-11 px-4"
              disabled={saving || !runsQuery.data?.length}
            >
              Ekspor CSV
            </button>
          </div>
        </div>
      </div>
    </TerminalShell>
  );
  function exportCsv() {
  if (!runsQuery.data?.length) return;
  const runs = runsQuery.data as Array<{
    id: number;
    strategyLabel: string;
    timeframe: string;
    bars: number;
    createdAt: number;
    equity: string;
    metrics: string;
  }>;
  const toNum = (v: unknown, fallback = 0): number => {
    const n = typeof v === "number" ? v : Number(v);
    return Number.isFinite(n) ? n : fallback;
  };
  // Quote CSV fields containing commas, quotes, or newlines so one unusual
  // string in a run cannot break column alignment.
  const csvEscape = (value: string) =>
    /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
  const header =
    "ID,Strategy,Timeframe,Bars,Net Profit,Win Rate,Profit Factor,Max DD,Sharpe,Trades,Created At\n";
  const rows = runs.map(r => {
    let metrics: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(r.metrics || "{}");
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        metrics = parsed as Record<string, unknown>;
      }
    } catch {
      // Corrupted metric payload in one saved run must not break the whole
      // CSV export; emit a row with safe defaults instead of throwing.
    }
    const createdDate = new Date(r.createdAt);
    const created = Number.isNaN(createdDate.getTime())
      ? ""
      : createdDate.toISOString().split("T")[0];
    const maxDrawdownPct = Math.max(0, toNum(metrics.maxDrawdownPct));
    return [
      String(r.id),
      csvEscape(String(r.strategyLabel ?? "")),
      csvEscape(String(r.timeframe ?? "")),
      String(r.bars ?? 0),
      String(toNum(metrics.netProfit)),
      String(toNum(metrics.winRate)),
      String(toNum(metrics.profitFactor)),
      String(maxDrawdownPct.toFixed(1)),
      String(toNum(metrics.sharpe)),
      String(toNum(metrics.trades)),
      created,
    ].join(",");
  });
  const csvContent = header + rows.join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "backtest_runs.csv";
  a.click();
  URL.revokeObjectURL(url);
}
}
