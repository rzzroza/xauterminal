import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import TerminalShell from "@/components/TerminalShell";
import { EmptyRow, Panel, StatCell, StatusPill } from "@/components/ui-kit";
import { trpc } from "@/lib/trpc";
import { fmtMoney, fmtPrice, fmtTime } from "@/lib/format";
import {
  DEFAULT_PARAMS,
  isStrategyId,
  normalizeParams,
  STRATEGIES,
  type StrategyId,
  type StrategyParams,
  type Timeframe,
} from "@/lib/engine";

const TF: { value: Timeframe; label: string }[] = [
  { value: "1m", label: "1m" },
  { value: "5m", label: "5m" },
  { value: "15m", label: "15m" },
  { value: "1h", label: "1H" },
];
const th = "label whitespace-nowrap px-3 py-2 text-left font-normal";
const td = "num whitespace-nowrap px-3 py-2 text-[11px]";
const HANDOFF_KEY = "xauterm.autotrade.config";
type ReconciliationOutcome = "matched" | "not_found" | "rejected";

function isStrategy(value: unknown): value is StrategyId {
  return isStrategyId(value);
}

function isTimeframe(value: unknown): value is Timeframe {
  return TF.some(item => item.value === value);
}

function readHandoff(): {
  strategy: StrategyId;
  timeframe: Timeframe;
  params: StrategyParams;
  bars: number;
  spread: number;
  commissionPerLot: number;
} | null {
  try {
    const raw = localStorage.getItem(HANDOFF_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      strategy?: unknown;
      interval?: unknown;
      params?: Partial<StrategyParams>;
      bars?: unknown;
      spread?: unknown;
      commissionPerLot?: unknown;
    };
    if (
      !isStrategy(parsed.strategy) ||
      !isTimeframe(parsed.interval) ||
      !parsed.params
    )
      return null;
    const numeric = (value: unknown, fallback: number) => {
      const number = Number(value);
      return Number.isFinite(number) ? number : fallback;
    };
    return {
      strategy: parsed.strategy,
      timeframe: parsed.interval,
      params: normalizeParams({ ...DEFAULT_PARAMS, ...parsed.params }),
      bars: Math.min(1_000, Math.max(60, Math.round(numeric(parsed.bars, 240)))),
      spread: Math.max(0, numeric(parsed.spread, 0)),
      commissionPerLot: Math.max(0, numeric(parsed.commissionPerLot, 0)),
    };
  } catch {
    return null;
  }
}

export default function DirectTrading() {
  const [label, setLabel] = useState("MEXC utama");
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [symbol, setSymbol] = useState("XAUT_USDT");
  const [timeframe, setTimeframe] = useState<Timeframe>("5m");
  const [strategy, setStrategy] = useState<StrategyId>("orderflow");
  const [params, setParams] = useState<StrategyParams>(DEFAULT_PARAMS);
  const [bars, setBars] = useState(240);
  const [spread, setSpread] = useState(0);
  const [commissionPerLot, setCommissionPerLot] = useState(0);
  const [handoff, setHandoff] = useState(false);
  const [riskPct, setRiskPct] = useState("0.5");
  const [dailyLossPct, setDailyLossPct] = useState("3");
  const [maxPositions, setMaxPositions] = useState("1");
  const [reconciliationOutcome, setReconciliationOutcome] = useState<
    Record<string, "" | ReconciliationOutcome>
  >({});
  const [reconciliationOrderId, setReconciliationOrderId] = useState<
    Record<string, string>
  >({});

  useEffect(() => {
    const saved = readHandoff();
    if (!saved) return;
    setStrategy(saved.strategy);
    setTimeframe(saved.timeframe);
    setParams(saved.params);
    setBars(saved.bars);
    setSpread(saved.spread);
    setCommissionPerLot(saved.commissionPerLot);
    setHandoff(true);
    localStorage.removeItem(HANDOFF_KEY);
  }, []);

  const overview = trpc.direct.overview.useQuery(undefined, {
    refetchInterval: 5_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const market = trpc.direct.market.useQuery(undefined, {
    refetchInterval: 5_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const logs = trpc.direct.logs.useQuery(undefined, {
    refetchInterval: 10_000,
    refetchOnWindowFocus: false,
  });
  const autoStatus = trpc.direct.autoStatus.useQuery(undefined, {
    refetchInterval: 5_000,
    refetchOnWindowFocus: false,
  });

  const connect = trpc.direct.connect.useMutation({
    onSuccess: result => {
      toast.success("Akun exchange terhubung", {
        description: `${result.label} · equity ${fmtMoney(result.equity)}`,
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
      toast.success("Auto-trade Live aktif");
      void autoStatus.refetch();
    },
    onError: error =>
      toast.error("Auto-trade tidak dimulai", { description: error.message }),
  });
  const stopAuto = trpc.direct.stopAuto.useMutation({
    onSuccess: result => {
      if (result.pendingSubmission) {
        toast.info(
          "Tick baru dihentikan; attempt order masih perlu dituntaskan",
          {
            description:
              "Order yang sudah diotorisasi mungkin masih dikirim. Periksa status worker dan riwayat MEXC sebelum rekonsiliasi.",
          }
        );
      } else {
        toast.success("Auto-trade dihentikan");
      }
      void autoStatus.refetch();
    },
    onError: error => toast.error("Gagal stop", { description: error.message }),
  });
  const reconcileAuto = trpc.direct.reconcileAuto.useMutation({
    onSuccess: () => {
      toast.success(
        "Rekonsiliasi dicatat; START tetap memerlukan tindakan terpisah"
      );
      void autoStatus.refetch();
    },
    onError: error =>
      toast.error("Rekonsiliasi gagal", { description: error.message }),
  });

  const instruments = market.data ?? [];
  const instrument = useMemo(
    () => instruments.find(item => item.symbol === symbol),
    [instruments, symbol]
  );
  const connectedAccount = overview.data?.connected ? overview.data : null;
  const connected = connectedAccount !== null;
  const liveEnabled = overview.data?.liveEnabled ?? false;
  const balance = connectedAccount?.balance ?? null;
  const positions = connectedAccount?.positions ?? [];
  const accountLabel = connectedAccount?.label ?? "";
  const accountFingerprint = connectedAccount?.keyFingerprint ?? "";
  const canStart = connected && liveEnabled;

  const startConfiguredAuto = () => {
    startAuto.mutate({
      symbol: symbol as "XAUT_USDT" | "PAXG_USDT" | "BTC_USDT",
      timeframe,
      strategy: {
        strategy,
        params,
        interval: timeframe,
        bars,
        balance: balance?.equity ?? 1_000,
        spread,
        commissionPerLot,
      },
      maxSpread: instrument
        ? Math.max(1, (instrument.ask ?? 0) - (instrument.bid ?? 0)) * 2
        : 1,
      maxPositions: Math.max(1, Math.min(10, Number(maxPositions) || 1)),
      dailyLossPct: Math.max(0, Math.min(100, Number(dailyLossPct) || 0)),
      riskPct: Math.max(0.1, Math.min(10, Number(riskPct) || 0.5)),
      candleLimit: bars,
    });
  };

  return (
    <TerminalShell>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border border-[var(--hair)] bg-[var(--panel)] px-3 py-2.5">
        <div className="min-w-0">
          <h1 className="num text-[12px] tracking-[0.18em] text-[var(--amber)]">
            MEXC AUTO-TRADE · LIVE
          </h1>
          <p className="mt-1 text-[11px] leading-relaxed text-[var(--muted-foreground)]">
            Strategi berjalan pada candle tertutup. API key disimpan terenkripsi
            di server; tidak ada buy/sell manual.
          </p>
          {handoff && (
            <p className="mt-1 text-[10px] leading-relaxed text-[var(--amber)]">
              Konfigurasi dari Backtest diterapkan: {strategy} · {timeframe}.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill tone={connected ? "live" : "dead"}>
            {connected ? "exchange connected" : "belum terhubung"}
          </StatusPill>
          <StatusPill tone={liveEnabled ? "warn" : "dead"}>
            {liveEnabled ? "live diizinkan server" : "live diblokir server"}
          </StatusPill>
        </div>
      </div>

      {!liveEnabled && (
        <div
          role="alert"
          className="mb-3 border border-[var(--hair)] bg-[var(--panel)] px-3 py-2 text-[11px] text-[var(--muted-foreground)]"
        >
          Live trading dikunci server. Market data tetap publik, tetapi API key
          MEXC dan auto-trade tidak dapat diaktifkan dari browser ini.
        </div>
      )}

      {(overview.isError ||
        market.isError ||
        logs.isError ||
        autoStatus.isError) && (
        <div
          role="alert"
          className="mb-3 flex flex-wrap items-center gap-2 border border-[var(--down)] bg-[var(--panel)] px-3 py-2 text-[11px] text-[var(--down)]"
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
            className="btn-ghost min-h-11 px-2 py-1"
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

      {(!liveEnabled || !connected) && (
        <div
          role="alert"
          className="mb-3 border border-[var(--hair)] bg-[var(--panel)] px-3 py-2 text-[11px] text-[var(--muted-foreground)]"
        >
          <p className="mb-1">Hubungkan akun MEXC terlebih dahulu untuk melihat instrumen trading</p>
          <p className="text-[10px] text-[var(--muted-foreground)]">
            Setelah terhubung, Anda bisa memilih simbol (XAUT_USDT, PAXG_USDT, BTC_USDT) dan memulai auto-trade.
          </p>
        </div>
      )}

      <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1fr)_352px]">
        <div className="flex min-w-0 flex-col gap-3">
          <Panel
            title="Pasar exchange"
            meta={`${instruments.length} instrumen`}
            bodyClassName="overflow-x-auto scroll-thin"
          >
            <table className="w-full min-w-[330px] border-collapse">
              <thead>
                <tr className="border-b border-[var(--hair)]">
                  <th className={th}>Symbol</th>
                  <th className={`${th} hidden sm:table-cell`}>Status</th>
                  <th className={th}>Bid</th>
                  <th className={th}>Ask</th>
                  <th className={`${th} hidden sm:table-cell`}>Step</th>
                  <th className={`${th} hidden sm:table-cell`}>Min</th>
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
                    <td className={td}>
                      <button
                        type="button"
                        className="min-h-11 text-left"
                        onClick={() => setSymbol(item.symbol)}
                        aria-label={`Pilih ${item.symbol}`}
                      >
                        {item.assetClass.toUpperCase()} · {item.symbol}
                      </button>
                    </td>
                    <td className={`${td} hidden sm:table-cell`}>
                      {item.status}
                    </td>
                    <td className={td}>{fmtPrice(item.bid)}</td>
                    <td className={td}>{fmtPrice(item.ask)}</td>
                    <td className={`${td} hidden sm:table-cell`}>
                      {item.qtyStep}
                    </td>
                    <td className={`${td} hidden sm:table-cell`}>
                      {item.minQty}
                    </td>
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
            <table className="w-full min-w-[330px] border-collapse">
              <thead>
                <tr className="border-b border-[var(--hair)]">
                  <th className={th}>Symbol</th>
                  <th className={th}>Side</th>
                  <th className={`${th} hidden sm:table-cell`}>Size</th>
                  <th className={th}>Entry</th>
                  <th className={`${th} hidden sm:table-cell`}>Mark</th>
                  <th className={th}>P/L</th>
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
                    <td className={td}>{position.symbol}</td>
                    <td className={td}>{position.side.toUpperCase()}</td>
                    <td className={`${td} hidden sm:table-cell`}>
                      {position.size}
                    </td>
                    <td className={td}>{fmtPrice(position.entryPrice)}</td>
                    <td className={`${td} hidden sm:table-cell`}>
                      {fmtPrice(position.markPrice)}
                    </td>
                    <td
                      className={`${td} ${position.unrealisedPnl >= 0 ? "text-[var(--up)]" : "text-[var(--down)]"}`}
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
            <table className="w-full min-w-[340px] border-collapse">
              <thead>
                <tr className="border-b border-[var(--hair)]">
                  <th className={th}>Waktu</th>
                  <th className={th}>Symbol</th>
                  <th className={th}>Side</th>
                  <th className={`${th} hidden sm:table-cell`}>Qty</th>
                  <th className={th}>Status</th>
                  <th className={th}>MEXC / Link ID</th>
                </tr>
              </thead>
              <tbody>
                {(logs.data ?? []).length === 0 && (
                  <EmptyRow colSpan={6}>Belum ada order tercatat.</EmptyRow>
                )}
                {(logs.data ?? []).map(log => (
                  <tr
                    key={log.id}
                    className="border-b border-[var(--hair)] last:border-0"
                  >
                    <td className={td}>
                      {fmtTime(new Date(log.createdAt).getTime())}
                    </td>
                    <td className={td}>{log.symbol}</td>
                    <td className={td}>{log.side}</td>
                    <td className={`${td} hidden sm:table-cell`}>{log.qty}</td>
                    <td className={td}>{log.status}</td>
                    <td className={td}>
                      {log.exchangeOrderId ?? log.orderLinkId ?? "-"}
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
              connected ? `${accountLabel} · ${accountFingerprint}` : "LIVE"
            }
          >
            {!liveEnabled ? (
              <div className="p-3 text-[11px] leading-relaxed text-[var(--muted-foreground)]">
                Koneksi exchange belum tersedia. Administrator harus
                mengaktifkan kontrol live secara eksplisit di server terlebih
                dahulu. Jangan memasukkan API key selama status ini aktif.
              </div>
            ) : connected && balance ? (
              <>
                <div className="grid grid-cols-2 gap-px bg-[var(--hair)]">
                  <StatCell
                    className="bg-[var(--panel)]"
                    label="Equity"
                    value={fmtMoney(balance.equity)}
                  />
                  <StatCell
                    className="bg-[var(--panel)]"
                    label="Wallet"
                    value={fmtMoney(balance.walletBalance)}
                  />
                  <StatCell
                    className="bg-[var(--panel)]"
                    label="Available"
                    value={fmtMoney(balance.availableBalance)}
                  />
                  <StatCell
                    className="bg-[var(--panel)]"
                    label="USDT"
                    value={fmtMoney(balance.usdt)}
                  />
                </div>
                <div className="border-t border-[var(--hair)] p-3">
                  <button
                    type="button"
                    className="btn-ghost w-full py-2 text-[11px]"
                    disabled={disconnect.isPending}
                    onClick={() => disconnect.mutate()}
                  >
                    Lepas akun
                  </button>
                </div>
              </>
            ) : (
              <div className="space-y-2 p-3">
                <p className="text-[11px] leading-relaxed text-[var(--muted-foreground)]">
                  Gunakan API key MEXC tanpa izin Withdraw. Kredensial
                  divalidasi sebelum disimpan dan tidak pernah ditampilkan
                  kembali.
                </p>
                <label className="block">
                  <span className="label mb-1 block">Label</span>
                  <input
                    className="field w-full"
                    value={label}
                    onChange={event => setLabel(event.target.value)}
                    autoComplete="off"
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
                    !liveEnabled ||
                    connect.isPending ||
                    apiKey.length < 8 ||
                    apiSecret.length < 8
                  }
                  onClick={() => connect.mutate({ label, apiKey, apiSecret })}
                >
                  {connect.isPending ? "Memvalidasi…" : "Hubungkan akun"}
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
                      <option key={item.id} value={item.id}>
                        {item.name}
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
              <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-3">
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
                disabled={!canStart || startAuto.isPending}
                onClick={startConfiguredAuto}
              >
                START AUTO-TRADE LIVE
              </button>
              {!liveEnabled && (
                <p className="text-[10px] leading-relaxed text-[var(--muted-foreground)]">
                  START aktif setelah server mengizinkan eksekusi Live secara
                  eksplisit.
                </p>
              )}
              <p className="num text-[9px] leading-relaxed text-[var(--muted-foreground)]">
                Live hanya berjalan melalui scheduler server pada candle
                tertutup dan tidak bergantung pada browser yang terbuka.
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
                      {config.symbol} · {config.timeframe}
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
                  <div className="mt-1 text-[10px] leading-relaxed text-[var(--muted-foreground)]">
                    {config.lastError ?? config.lastReason ?? "menunggu tick"} ·
                    order {config.orderCount}
                  </div>
                  {config.needsReconciliation && (
                    <div
                      role="alert"
                      className="mt-2 border border-[var(--amber)] p-2 text-[10px] leading-relaxed"
                    >
                      STOP mencegah tick baru, tetapi attempt yang sudah
                      diotorisasi mungkin masih dikirim. Tunggu worker selesai,
                      lalu cocokkan ID korelasi di bawah dengan riwayat MEXC.
                      Rekonsiliasi ini dicatat manual dan tidak mengecek bursa.
                      {(logs.data ?? [])
                        .filter(
                          log =>
                            log.configId === config.id &&
                            (log.status === "pending" ||
                              log.status === "unknown")
                        )
                        .map(log => (
                          <div
                            key={log.id}
                            className="mt-1 break-all font-mono"
                          >
                            ID korelasi: {log.orderLinkId ?? "tidak tersedia"}
                          </div>
                        ))}
                    </div>
                  )}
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
                    {config.needsReconciliation &&
                      config.state === "stopped" && (
                        <div className="mt-2 space-y-2">
                          <label className="block">
                            <span className="label mb-1 block">
                              Hasil pencocokan manual
                            </span>
                            <select
                              className="field w-full"
                              value={reconciliationOutcome[config.id] ?? ""}
                              onChange={event =>
                                setReconciliationOutcome(current => ({
                                  ...current,
                                  [config.id]: event.target.value as
                                    | ReconciliationOutcome
                                    | "",
                                }))
                              }
                            >
                              <option value="">Pilih hasil…</option>
                              <option value="matched">
                                Order ditemukan dan cocok
                              </option>
                              <option value="not_found">
                                Tidak ditemukan setelah pemeriksaan
                              </option>
                              <option value="rejected">
                                Exchange menolak order
                              </option>
                            </select>
                          </label>
                          {reconciliationOutcome[config.id] === "matched" && (
                            <label className="block">
                              <span className="label mb-1 block">
                                Exchange order ID dari MEXC (wajib)
                              </span>
                              <input
                                className="field w-full"
                                value={reconciliationOrderId[config.id] ?? ""}
                                onChange={event =>
                                  setReconciliationOrderId(current => ({
                                    ...current,
                                    [config.id]: event.target.value,
                                  }))
                                }
                                autoComplete="off"
                              />
                            </label>
                          )}
                          <button
                            type="button"
                            className="btn-ghost py-1 text-[10px] disabled:opacity-40"
                            disabled={
                              reconcileAuto.isPending ||
                              (config.leaseUntil !== null &&
                                config.leaseUntil > Date.now()) ||
                              !reconciliationOutcome[config.id] ||
                              (reconciliationOutcome[config.id] === "matched" &&
                                !reconciliationOrderId[config.id]?.trim())
                            }
                            onClick={() => {
                              const outcome = reconciliationOutcome[config.id];
                              if (!outcome) return;
                              const confirmed = window.confirm(
                                `Saya telah memeriksa riwayat MEXC dan mengonfirmasi hasil: ${outcome}. Catat keputusan manual ini? Ini tidak mengecek MEXC otomatis.`
                              );
                              if (confirmed) {
                                reconcileAuto.mutate({
                                  id: config.id,
                                  outcome,
                                  ...(outcome === "matched"
                                    ? {
                                        exchangeOrderId:
                                          reconciliationOrderId[
                                            config.id
                                          ]!.trim(),
                                      }
                                    : {}),
                                  confirmed: true,
                                });
                              }
                            }}
                          >
                            Catat rekonsiliasi manual
                          </button>
                        </div>
                      )}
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
