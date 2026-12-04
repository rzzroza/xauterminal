import { useMemo, useState } from "react";
import { toast } from "sonner";
import TerminalShell from "@/components/TerminalShell";
import {
  EmptyRow,
  Panel,
  Segmented,
  StatCell,
  StatusPill,
} from "@/components/ui-kit";
import { trpc } from "@/lib/trpc";
import { fmtMoney, fmtPrice, fmtTime } from "@/lib/format";
import { DEFAULT_PARAMS, type StrategyId, type Timeframe } from "@/lib/engine";

const ENVIRONMENTS: { value: "demo" | "live"; label: string }[] = [
  { value: "demo", label: "Demo" },
  { value: "live", label: "Live" },
];
const TF: { value: Timeframe; label: string }[] = [
  { value: "1m", label: "1m" },
  { value: "5m", label: "5m" },
  { value: "15m", label: "15m" },
  { value: "1h", label: "1H" },
];
const STRATEGIES: { value: StrategyId; label: string }[] = [
  { value: "orderflow", label: "Order Flow" },
  { value: "liquidity", label: "Liquidity Sweep + MSS" },
  { value: "imbalance", label: "Liquidity Imbalance" },
  { value: "snr", label: "SNR Break-Retest" },
  { value: "emacross", label: "EMA Cross" },
  { value: "breakout", label: "Price Action Breakout" },
];
function numeric(value: string) {
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : NaN;
}

export default function DirectTrading() {
  const [environment, setEnvironment] = useState<"demo" | "live">("demo");
  const [label, setLabel] = useState("MEXC utama");
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [symbol, setSymbol] = useState("XAUT_USDT");
  const [timeframe, setTimeframe] = useState<Timeframe>("5m");
  const [strategy, setStrategy] = useState<StrategyId>("orderflow");
  const [riskPct, setRiskPct] = useState("0.5");
  const [dailyLossPct, setDailyLossPct] = useState("3");
  const [maxPositions, setMaxPositions] = useState("1");

  const me = trpc.auth.me.useQuery();
  const overview = trpc.direct.overview.useQuery(
    { environment },
    { enabled: !!me.data, refetchInterval: 5_000, retry: false }
  );
  const market = trpc.direct.market.useQuery(
    { environment },
    { enabled: !!me.data, refetchInterval: 5_000, retry: false }
  );
  const logs = trpc.direct.logs.useQuery(undefined, {
    enabled: !!me.data,
    refetchInterval: 10_000,
  });
  const autoStatus = trpc.direct.autoStatus.useQuery(undefined, {
    enabled: !!me.data,
    refetchInterval: 5_000,
  });

  const connect = trpc.direct.connect.useMutation({
    onSuccess: result => {
      toast.success("Akun exchange terhubung", {
        description: `${result.environment} · equity ${fmtMoney(result.equity)}`,
      });
      setApiKey("");
      setApiSecret("");
      void overview.refetch();
    },
    onError: error =>
      toast.error("Gagal menghubungkan akun", { description: error.message }),
  });
  const disconnect = trpc.direct.disconnect.useMutation({
    onSuccess: () => {
      toast.success("Akun exchange dilepas");
      void overview.refetch();
    },
    onError: error =>
      toast.error("Gagal melepas akun", { description: error.message }),
  });
  const startAuto = trpc.direct.startAuto.useMutation({
    onSuccess: () => {
      toast.success("Auto-trade direct aktif");
      void autoStatus.refetch();
    },
    onError: error =>
      toast.error("Auto-trade tidak dimulai", { description: error.message }),
  });
  const stopAuto = trpc.direct.stopAuto.useMutation({
    onSuccess: () => void autoStatus.refetch(),
    onError: error => toast.error("Gagal stop", { description: error.message }),
  });

  const instruments = market.data ?? [];
  const instrument = useMemo(
    () => instruments.find(item => item.symbol === symbol),
    [instruments, symbol]
  );
  const liveBlocked = environment === "live" && !overview.data?.liveEnabled;
  const connectedAccount = overview.data?.connected ? overview.data : null;
  const connected = connectedAccount !== null;
  const canStartAuto = environment === "demo" || connected;
  const balance = connectedAccount?.balance ?? null;
  const positions = connectedAccount?.positions ?? [];
  const accountLabel = connectedAccount?.label ?? "";
  const accountFingerprint = connectedAccount?.keyFingerprint ?? "";

  const startConfiguredAuto = () => {
    startAuto.mutate({
      environment,
      symbol: symbol as "XAUT_USDT" | "PAXG_USDT" | "BTC_USDT",
      timeframe,
      strategy: {
        strategy,
        params: DEFAULT_PARAMS,
        interval: timeframe,
        bars: 240,
        balance: balance?.equity ?? 1_000,
        spread: 0,
        commissionPerLot: 0,
      },
      maxSpread: instrument
        ? Math.max(1, (instrument.ask ?? 0) - (instrument.bid ?? 0)) * 2
        : 1,
      maxPositions: Math.max(1, Math.min(10, Number(maxPositions) || 1)),
      dailyLossPct: Math.max(0, Math.min(100, Number(dailyLossPct) || 0)),
      riskPct: Math.max(0.1, Math.min(10, Number(riskPct) || 0.5)),
      candleLimit: 240,
    });
  };

  return (
    <TerminalShell>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border border-[var(--hair)] bg-[var(--panel)] px-3 py-2">
        <div>
          <div className="num text-[12px] tracking-[0.18em] text-[var(--amber)]">
            MEXC AUTO-TRADE
          </div>
          <div className="label mt-1">
            Strategi berjalan pada candle tertutup. API key terenkripsi di
            server; Demo adalah paper trading tanpa order MEXC; Live tetap
            dikunci.
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill tone={connected ? "live" : "dead"}>
            {connected ? "exchange connected" : "belum terhubung"}
          </StatusPill>
          {environment === "live" && (
            <StatusPill tone={overview.data?.liveEnabled ? "warn" : "dead"}>
              {overview.data?.liveEnabled
                ? "live diizinkan server"
                : "live diblokir server"}
            </StatusPill>
          )}
        </div>
      </div>

      {(overview.isError ||
        market.isError ||
        logs.isError ||
        autoStatus.isError) && (
        <div
          role="alert"
          className="mb-3 flex flex-wrap items-center gap-2 border border-[var(--down)]/40 bg-[var(--panel)] px-3 py-2 text-[11px] text-[var(--down)]"
        >
          <span>
            {overview.error?.message ??
              market.error?.message ??
              logs.error?.message ??
              autoStatus.error?.message ??
              "Data direct trading gagal dimuat."}
          </span>
          <button
            type="button"
            className="btn-ghost min-h-9 px-2 py-1"
            onClick={() => {
              void overview.refetch();
              void market.refetch();
              void logs.refetch();
              void autoStatus.refetch();
            }}
          >
            Coba lagi
          </button>
        </div>
      )}

      <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1fr)_352px]">
        <div className="flex min-w-0 flex-col gap-3">
          <Panel
            title="Pasar exchange"
            meta={`${instruments.length} instrumen`}
            action={
              <Segmented
                options={ENVIRONMENTS}
                value={environment}
                onChange={setEnvironment}
              />
            }
            bodyClassName="overflow-x-auto scroll-thin"
          >
            <table className="w-full min-w-[560px] border-collapse">
              <thead>
                <tr className="border-b border-[var(--hair)] text-left">
                  {["Symbol", "Status", "Bid", "Ask", "Step", "Min"].map(h => (
                    <th key={h} className="label px-3 py-2 font-normal">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {market.isLoading && (
                  <EmptyRow colSpan={6}>Memuat instrumen exchange…</EmptyRow>
                )}
                {market.isError && (
                  <EmptyRow colSpan={6}>
                    Instrumen gagal dimuat. Tekan “Coba lagi”.
                  </EmptyRow>
                )}
                {!market.isLoading &&
                  !market.isError &&
                  instruments.length === 0 && (
                    <EmptyRow colSpan={6}>
                      Belum ada instrumen tersedia.
                    </EmptyRow>
                  )}
                {instruments.map(item => (
                  <tr
                    key={item.symbol}
                    className={`border-b border-[var(--hair)] last:border-0 ${item.symbol === symbol ? "bg-[var(--amber-soft)]" : ""}`}
                    aria-selected={item.symbol === symbol}
                  >
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        className="min-h-9 text-left"
                        onClick={() => setSymbol(item.symbol)}
                        aria-label={`Pilih ${item.symbol}`}
                      >
                        {item.assetClass.toUpperCase()} · {item.symbol}
                      </button>
                    </td>
                    <td className="num px-3 py-2 text-[11px]">{item.status}</td>
                    <td className="num px-3 py-2 text-[11px]">
                      {fmtPrice(item.bid)}
                    </td>
                    <td className="num px-3 py-2 text-[11px]">
                      {fmtPrice(item.ask)}
                    </td>
                    <td className="num px-3 py-2 text-[11px]">
                      {item.qtyStep}
                    </td>
                    <td className="num px-3 py-2 text-[11px]">{item.minQty}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>

          <Panel
            title="Posisi exchange"
            meta={`${positions.length} posisi`}
            bodyClassName="overflow-x-auto scroll-thin"
          >
            <table className="w-full min-w-[640px] border-collapse">
              <thead>
                <tr className="border-b border-[var(--hair)] text-left">
                  {["Symbol", "Side", "Size", "Entry", "Mark", "P/L"].map(h => (
                    <th key={h} className="label px-3 py-2 font-normal">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {positions.length === 0 && (
                  <EmptyRow colSpan={6}>
                    Belum ada posisi pada akun ini.
                  </EmptyRow>
                )}
                {positions.map(position => (
                  <tr
                    key={`${position.symbol}-${position.side}`}
                    className="border-b border-[var(--hair)] last:border-0"
                  >
                    <td className="num px-3 py-2 text-[11px]">
                      {position.symbol}
                    </td>
                    <td className="num px-3 py-2 text-[11px]">
                      {position.side.toUpperCase()}
                    </td>
                    <td className="num px-3 py-2 text-[11px]">
                      {position.size}
                    </td>
                    <td className="num px-3 py-2 text-[11px]">
                      {fmtPrice(position.entryPrice)}
                    </td>
                    <td className="num px-3 py-2 text-[11px]">
                      {fmtPrice(position.markPrice)}
                    </td>
                    <td
                      className={`num px-3 py-2 text-[11px] ${position.unrealisedPnl >= 0 ? "text-[var(--up)]" : "text-[var(--down)]"}`}
                    >
                      {fmtMoney(position.unrealisedPnl)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>

          <Panel
            title="Riwayat order"
            meta="audit server"
            bodyClassName="overflow-x-auto scroll-thin"
          >
            <table className="w-full min-w-[640px] border-collapse">
              <thead>
                <tr className="border-b border-[var(--hair)] text-left">
                  {[
                    "Waktu",
                    "Env",
                    "Symbol",
                    "Side",
                    "Qty",
                    "Status",
                    "Order ID",
                  ].map(h => (
                    <th key={h} className="label px-3 py-2 font-normal">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(logs.data ?? []).length === 0 && (
                  <EmptyRow colSpan={7}>Belum ada order tercatat.</EmptyRow>
                )}
                {(logs.data ?? []).map(log => (
                  <tr
                    key={log.id}
                    className="border-b border-[var(--hair)] last:border-0"
                  >
                    <td className="num px-3 py-2 text-[11px]">
                      {fmtTime(new Date(log.createdAt).getTime())}
                    </td>
                    <td className="num px-3 py-2 text-[11px]">
                      {log.environment}
                    </td>
                    <td className="num px-3 py-2 text-[11px]">{log.symbol}</td>
                    <td className="num px-3 py-2 text-[11px]">{log.side}</td>
                    <td className="num px-3 py-2 text-[11px]">{log.qty}</td>
                    <td className="num px-3 py-2 text-[11px]">{log.status}</td>
                    <td className="num px-3 py-2 text-[11px]">
                      {log.exchangeOrderId ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <Panel
            title="Akun exchange"
            meta={
              connected
                ? `${accountLabel} · ${accountFingerprint}`
                : environment.toUpperCase()
            }
          >
            {connected && balance ? (
              <>
                <div className="grid grid-cols-2">
                  <StatCell label="Equity" value={fmtMoney(balance.equity)} />
                  <StatCell
                    label="Wallet"
                    value={fmtMoney(balance.walletBalance)}
                  />
                  <StatCell
                    label="Available"
                    value={fmtMoney(balance.availableBalance)}
                  />
                  <StatCell label="USDT" value={fmtMoney(balance.usdt)} />
                </div>
                <div className="border-t border-[var(--hair)] p-3">
                  <button
                    type="button"
                    className="btn-ghost w-full py-2 text-[11px]"
                    disabled={disconnect.isPending}
                    onClick={() => disconnect.mutate({ environment })}
                  >
                    Lepas akun {environment}
                  </button>
                </div>
              </>
            ) : environment === "demo" ? (
              <div className="p-3">
                <p className="label leading-relaxed">
                  Mode Demo adalah <b>paper trading internal</b>. Tidak
                  membutuhkan API key dan tidak pernah mengirim order ke MEXC.
                </p>
              </div>
            ) : (
              <div className="space-y-2 p-3">
                <p className="label leading-relaxed">
                  Untuk Live, gunakan API key MEXC tanpa izin Withdraw. Live
                  tetap diblokir server sampai DIRECT_LIVE_ENABLED diaktifkan
                  secara sadar.
                </p>
                <label className="block">
                  <span className="label mb-1 block">Label</span>
                  <input
                    className="field w-full"
                    value={label}
                    onChange={event => setLabel(event.target.value)}
                  />
                </label>
                <label className="block">
                  <span className="label mb-1 block">API key</span>
                  <input
                    className="field w-full"
                    value={apiKey}
                    onChange={event => setApiKey(event.target.value)}
                    autoComplete="off"
                  />
                </label>
                <label className="block">
                  <span className="label mb-1 block">API secret</span>
                  <input
                    className="field w-full"
                    type="password"
                    value={apiSecret}
                    onChange={event => setApiSecret(event.target.value)}
                    autoComplete="off"
                  />
                </label>
                <button
                  type="button"
                  className="btn-amber w-full py-2.5 disabled:opacity-40"
                  disabled={
                    !me.data ||
                    connect.isPending ||
                    apiKey.length < 8 ||
                    apiSecret.length < 8
                  }
                  onClick={() =>
                    connect.mutate({ environment, label, apiKey, apiSecret })
                  }
                >
                  {connect.isPending
                    ? "Memvalidasi…"
                    : `Hubungkan ${environment}`}
                </button>
                <p className="num text-[9px] leading-relaxed text-[var(--muted-foreground)]">
                  Secret dienkripsi AES-256-GCM di server. Setelah tersimpan,
                  secret tidak dapat ditampilkan lagi.
                </p>
              </div>
            )}
          </Panel>

          <Panel title="Auto-trade direct" meta={`${strategy} · ${timeframe}`}>
            <div className="space-y-2 p-3">
              <div className="grid grid-cols-2 gap-2">
                <label>
                  <span className="label mb-1 block">Strategi</span>
                  <select
                    className="field w-full"
                    value={strategy}
                    onChange={event =>
                      setStrategy(event.target.value as StrategyId)
                    }
                  >
                    {STRATEGIES.map(item => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className="label mb-1 block">Timeframe</span>
                  <select
                    className="field w-full"
                    value={timeframe}
                    onChange={event =>
                      setTimeframe(event.target.value as Timeframe)
                    }
                  >
                    {TF.map(item => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <label>
                  <span className="label mb-1 block">Risk %</span>
                  <input
                    className="field w-full"
                    value={riskPct}
                    onChange={event => setRiskPct(event.target.value)}
                    inputMode="decimal"
                  />
                </label>
                <label>
                  <span className="label mb-1 block">Daily loss %</span>
                  <input
                    className="field w-full"
                    value={dailyLossPct}
                    onChange={event => setDailyLossPct(event.target.value)}
                    inputMode="decimal"
                  />
                </label>
                <label>
                  <span className="label mb-1 block">Max pos</span>
                  <input
                    className="field w-full"
                    value={maxPositions}
                    onChange={event => setMaxPositions(event.target.value)}
                    inputMode="numeric"
                  />
                </label>
              </div>
              <button
                type="button"
                className="btn-amber w-full py-2.5 disabled:opacity-40"
                disabled={!canStartAuto || startAuto.isPending || liveBlocked}
                onClick={startConfiguredAuto}
              >
                START auto-trade {environment}
              </button>
              <p className="num text-[9px] leading-relaxed text-[var(--muted-foreground)]">
                Demo berjalan sebagai paper trade internal; Live hanya berjalan
                melalui scheduler server pada candle tertutup. Butuh
                AUTOMATION_SECRET + workflow GitHub Actions 5 menit.
              </p>
              {(autoStatus.data ?? []).length === 0 && (
                <p className="label">Belum ada konfigurasi auto-trade.</p>
              )}
              {(autoStatus.data ?? []).map(config => (
                <div
                  key={config.id}
                  className="border border-[var(--hair)] p-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="num text-[10px]">
                      {config.environment} · {config.symbol} ·{" "}
                      {config.timeframe}
                    </span>
                    <span
                      className="label"
                      style={{
                        color:
                          config.state === "running"
                            ? "var(--up)"
                            : "var(--muted-foreground)",
                      }}
                    >
                      {config.state}
                    </span>
                  </div>
                  <div className="mt-1 text-[10px] text-[var(--muted-foreground)]">
                    {config.lastError ?? config.lastReason ?? "menunggu tick"} ·
                    order {config.orderCount}
                  </div>
                  <div className="mt-1.5">
                    <button
                      type="button"
                      className="btn-ghost py-1 text-[10px] disabled:opacity-40"
                      disabled={
                        stopAuto.isPending || config.state !== "running"
                      }
                      onClick={() => stopAuto.mutate({ id: config.id })}
                    >
                      STOP auto-trade
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </TerminalShell>
  );
}
