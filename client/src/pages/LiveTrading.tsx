import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ExternalLink } from "lucide-react";
import CandleChart from "@/components/CandleChart";
import TerminalShell from "@/components/TerminalShell";
import { EmptyRow, Panel, Segmented, StatCell, StatusPill } from "@/components/ui-kit";
import { useCandles, useQuote } from "@/hooks/useMarket";
import { trpc } from "@/lib/trpc";
import { fmtMoney, fmtPrice, fmtTime } from "@/lib/format";
import { DEFAULT_PARAMS, type BacktestConfig, type Side, type StrategyId, type Timeframe } from "@/lib/engine";

const TF: { value: Timeframe; label: string }[] = [
  { value: "1m", label: "1m" },
  { value: "5m", label: "5m" },
  { value: "15m", label: "15m" },
  { value: "1h", label: "1H" },
];

function parsePrice(value: string) {
  if (!value.trim()) return null;
  const result = Number(value.replace(",", "."));
  return Number.isFinite(result) && result > 0 ? result : null;
}

function orderId() {
  return `xauterm_${crypto.randomUUID().replaceAll("-", "")}`;
}

export default function LiveTrading() {
  const [mode, setMode] = useState<"demo" | "live">("demo");
  const [timeframe, setTimeframe] = useState<Timeframe>("5m");
  const [side, setSide] = useState<Side>("buy");
  const [volume, setVolume] = useState("0.01");
  const [sl, setSl] = useState("");
  const [tp, setTp] = useState("");
  const [selectedSymbol, setSelectedSymbol] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [autoConfig] = useState<BacktestConfig | null>(() => {
    try {
      const raw = localStorage.getItem("xauterm.autotrade.config");
      return raw ? (JSON.parse(raw) as BacktestConfig) : null;
    } catch {
      return null;
    }
  });

  const me = trpc.auth.me.useQuery();
  const providersQuery = trpc.trading.providers.useQuery(undefined, { retry: false });
  const brokerReady = Boolean(providersQuery.data?.some(provider => provider.platform === "MT5" && provider.canConnect && provider.canTrade));
  const symbolsQuery = trpc.trading.symbols.useQuery(undefined, { enabled: !!me.data && brokerReady, refetchInterval: 10_000, retry: false });
  const symbols = symbolsQuery.data ?? [];
  const supportedSymbols = useMemo(
    () => symbols.filter(item => item.assetClass === "xau" || item.assetClass === "btc"),
    [symbols]
  );
  const symbol = supportedSymbols.find(item => item.symbol === selectedSymbol) ?? supportedSymbols[0];
  const activeSymbol = symbol?.symbol ?? selectedSymbol;
  const accountQuery = trpc.trading.account.useQuery({ mode }, { enabled: !!me.data && brokerReady, refetchInterval: 5_000, retry: false });
  const positionsQuery = trpc.trading.positions.useQuery({ mode }, { enabled: !!me.data && brokerReady, refetchInterval: 3_000, retry: false });
  const statusQuery = trpc.trading.status.useQuery({ mode }, { enabled: !!me.data && brokerReady, refetchInterval: 5_000, retry: false });
  const publicQuote = useQuote();
  const candlesQuery = useCandles(timeframe, 240);
  const confirmLive = trpc.trading.confirmLive.useMutation();
  const placeOrder = trpc.trading.placeOrder.useMutation({
    onSuccess: result => toast.success(`Order ${result.status}`, { description: `${result.symbol} · ${result.orderId}` }),
    onError: error => setFormError(error.message),
    onSettled: () => {
      void accountQuery.refetch();
      void positionsQuery.refetch();
    },
  });
  const autoStatus = trpc.autoTrade.status.useQuery(undefined, { enabled: !!me.data && brokerReady, refetchInterval: 3_000 });
  const startAuto = trpc.autoTrade.startDemo.useMutation({
    onSuccess: () => { toast.success("Auto-trade Demo aktif"); void autoStatus.refetch(); },
    onError: error => toast.error("Auto-trade tidak dimulai", { description: error.message }),
  });
  const stopAuto = trpc.autoTrade.stop.useMutation({
    onSuccess: () => void autoStatus.refetch(),
    onError: error => toast.error("Auto-trade tidak dapat dihentikan", { description: error.message }),
  });

  const execute = async () => {
    setFormError(null);
    const numericVolume = Number(volume.replace(",", "."));
    const numericSl = parsePrice(sl);
    const numericTp = parsePrice(tp);
    if (!symbol || !activeSymbol || !Number.isFinite(numericVolume) || numericVolume <= 0) {
      setFormError("Pilih simbol hasil discovery broker dan volume yang valid.");
      return;
    }
    if (!symbol.tradeAllowed || symbol.bid === null || symbol.ask === null) {
      setFormError("Simbol broker belum tradeable atau quote broker belum tersedia.");
      return;
    }
    const payload = { mode, symbol: activeSymbol, side, volume: numericVolume, sl: numericSl, tp: numericTp } as const;
    let liveConfirmation: string | undefined;
    if (mode === "live") {
      const confirmation = await confirmLive.mutateAsync({ ...payload, mode: "live" });
      liveConfirmation = confirmation.token;
    }
    placeOrder.mutate({ ...payload, clientOrderId: orderId(), liveConfirmation });
  };

  const executionLabel = symbol ? `${fmtPrice(side === "buy" ? symbol.ask : symbol.bid)}` : "—";
  const bridgeError = symbolsQuery.error?.message ?? statusQuery.error?.message;
  const account = accountQuery.data;
  const positions = positionsQuery.data ?? [];
  const activeAuto = autoStatus.data?.find(item => item.symbol === activeSymbol && item.timeframe === timeframe);
  const startConfiguredAutoTrade = () => {
    if (!activeSymbol) return toast.error("Pilih simbol broker terlebih dahulu.");
    const config = autoConfig ?? { strategy: "orderflow" as StrategyId, params: DEFAULT_PARAMS, interval: timeframe, bars: 240, balance: account?.balance ?? 10_000, spread: 0, commissionPerLot: 0 };
    startAuto.mutate({
      symbol: activeSymbol,
      timeframe,
      strategy: { ...config, interval: timeframe, bars: Math.min(3_000, Math.max(60, config.bars)) },
      maxSpread: Math.max(0, (symbol?.ask ?? 0) - (symbol?.bid ?? 0)) * 2 || 1,
      maxPositions: 1,
      dailyLossPct: 3,
      candleLimit: Math.min(2_000, Math.max(60, config.bars)),
    });
  };

  return (
    <TerminalShell>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border border-[var(--hair)] bg-[var(--panel)] px-3 py-2">
        <div>
          <div className="num text-[12px] tracking-[0.18em] text-[var(--amber)]">{brokerReady ? "MT5 EXECUTION GATEWAY" : "OFFICIAL TERMINAL HANDOFF"}</div>
          <div className="label mt-1">{brokerReady ? "Tidak ada simulator pada halaman live. Feed publik hanya referensi chart." : "Tidak ada bridge broker aktif. Gunakan terminal resmi Valetax untuk login dan eksekusi dari HP."}</div>
        </div>
        <div className="flex items-center gap-2">
          <StatusPill tone={brokerReady && statusQuery.data?.connected ? "live" : "dead"}>{brokerReady && statusQuery.data?.connected ? "bridge connected" : "official only"}</StatusPill>
          {!me.data && <span className="label text-[var(--down)]">login diperlukan</span>}
        </div>
      </div>

      {(symbolsQuery.isError || accountQuery.isError || positionsQuery.isError || statusQuery.isError || candlesQuery.isError || providersQuery.isError) && (
        <div role="alert" className="mb-3 flex flex-wrap items-center gap-2 border border-[var(--down)]/40 bg-[var(--panel)] px-3 py-2 text-[11px] text-[var(--down)]">
          <span>{symbolsQuery.error?.message ?? accountQuery.error?.message ?? positionsQuery.error?.message ?? statusQuery.error?.message ?? providersQuery.error?.message ?? "Feed MT5 gagal dimuat."}</span>
          <button type="button" className="btn-ghost min-h-9 px-2 py-1" onClick={() => { void symbolsQuery.refetch(); void accountQuery.refetch(); void positionsQuery.refetch(); void statusQuery.refetch(); void providersQuery.refetch(); void candlesQuery.refetch(); }}>Coba lagi</button>
        </div>
      )}

      <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1fr)_352px]">
        <div className="flex min-w-0 flex-col gap-3">
          <Panel
            title={`${symbol ? symbol.assetClass.toUpperCase() : "Broker instrument"} · ${activeSymbol || "discovery pending"}`}
            meta={publicQuote.quote ? `${fmtPrice(publicQuote.quote.price)} · public feed` : "menunggu feed"}
            action={<Segmented options={TF} value={timeframe} onChange={setTimeframe} />}
            bodyClassName="p-0"
          >
            <CandleChart candles={candlesQuery.candles} showEma height={420} lastPrice={publicQuote.quote?.price ?? null} emptyLabel="Reference feed belum tersedia" />
            <div className="grid grid-cols-2 border-t border-[var(--hair)] sm:grid-cols-4">
              <StatCell label="Broker bid" value={fmtPrice(symbol?.bid)} />
              <StatCell label="Broker ask" value={fmtPrice(symbol?.ask)} />
              <StatCell label="Digits" value={symbol ? String(symbol.digits) : "—"} />
              <StatCell label="Tick size" value={symbol ? String(symbol.tickSize) : "—"} />
            </div>
          </Panel>

          {brokerReady ? <Panel title="Posisi broker" meta={`${positions.length} posisi`} bodyClassName="overflow-x-auto scroll-thin">
            <table className="w-full min-w-[680px] border-collapse">
              <thead><tr className="border-b border-[var(--hair)] text-left">{["Ticket", "Symbol", "Side", "Volume", "Open", "Current", "P/L"].map(h => <th key={h} className="label px-3 py-2 font-normal">{h}</th>)}</tr></thead>
              <tbody>
                {positions.length === 0 && <EmptyRow colSpan={7}>Belum ada posisi pada akun MT5 ini.</EmptyRow>}
                {positions.map(position => <tr key={position.ticket} className="border-b border-[var(--hair)] last:border-0">
                  <td className="num px-3 py-2 text-[11px]">{position.ticket}</td><td className="num px-3 py-2 text-[11px]">{position.symbol}</td><td className="num px-3 py-2 text-[11px]">{position.side.toUpperCase()}</td><td className="num px-3 py-2 text-[11px]">{position.volume}</td><td className="num px-3 py-2 text-[11px]">{fmtPrice(position.priceOpen)}</td><td className="num px-3 py-2 text-[11px]">{fmtPrice(position.priceCurrent)}</td><td className="num px-3 py-2 text-[11px]">{fmtMoney(position.profit)}</td>
                </tr>)}
              </tbody>
            </table>
          </Panel> : <Panel title="Terminal resmi Valetax" meta="tanpa bridge server-side">
            <div className="space-y-3 p-3">
              <p className="label leading-relaxed">Mode ini sengaja tidak mengirim order dari website dan tidak menyimpan password broker. Buka terminal resmi, login di sana, lalu lakukan trading langsung melalui Valetax.</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {(providersQuery.data ?? []).filter(provider => (provider.platform === "MT4" || provider.platform === "MT5") && provider.officialWebUrl).map(provider => <a key={provider.id} className="btn-ghost inline-flex min-h-11 items-center justify-between gap-2 px-3 py-2 text-[11px]" href={provider.officialWebUrl ?? undefined} target="_blank" rel="noopener noreferrer"><span>{provider.label} resmi</span><ExternalLink aria-hidden="true" size={13} /></a>)}
              </div>
              <p className="text-[10px] leading-relaxed text-[var(--muted-foreground)]">Auto-trade, posisi broker, order dari website, dan login broker internal tetap nonaktif sampai bridge yang menjalankan terminal MetaTrader tersedia.</p>
            </div>
          </Panel>}
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <Panel title="Broker & metode login" meta="capability registry" bracket>
            <div className="space-y-2 p-3">
              <p className="label leading-relaxed">{brokerReady ? "Password broker tidak pernah dikirim ke browser. MT5 Valetax/broker lain harus login di terminal yang berada di belakang bridge server-side." : "Belum ada bridge server-side pada deployment ini. Link di bawah hanya menuju halaman resmi Valetax; tidak ada login broker atau order yang diproses oleh aplikasi."}</p>
              <div className="space-y-1" aria-live="polite">
                {(providersQuery.data ?? []).map(provider => {
                  const tone = provider.canConnect ? "live" : provider.status === "not_implemented" ? "dead" : "warn";
                  const status = provider.canTrade ? "READY" : provider.status === "not_implemented" ? "BELUM TERSEDIA" : "PERLU KONFIGURASI";
                  return <div key={provider.id} className="flex items-start justify-between gap-2 border-b border-[var(--hair)] py-2 last:border-0"><div className="min-w-0"><div className="label text-[var(--foreground)]">{provider.label}</div><div className="mt-0.5 text-[10px] leading-relaxed text-[var(--muted-foreground)]">{provider.detail}</div>{provider.officialWebUrl && <a className="mt-1 inline-flex min-h-8 items-center gap-1 text-[10px] text-[var(--amber)] underline-offset-2 hover:underline" href={provider.officialWebUrl} target="_blank" rel="noopener noreferrer">Buka terminal/dokumentasi resmi <ExternalLink aria-hidden="true" size={11} /></a>}</div><StatusPill tone={tone}>{status}</StatusPill></div>;
                })}
                {!me.data && brokerReady && <p className="text-[11px] text-[var(--muted-foreground)]">Login aplikasi diperlukan untuk memakai gateway yang sudah terhubung.</p>}
              </div>
            </div>
          </Panel>

          {brokerReady && <Panel title="Akun MT5" meta={account ? `${account.server} · ${account.login}` : mode.toUpperCase()}>
            <div className="grid grid-cols-2"><StatCell label="Balance" value={account ? fmtMoney(account.balance) : "—"} /><StatCell label="Equity" value={account ? fmtMoney(account.equity) : "—"} /><StatCell label="Margin" value={account ? fmtMoney(account.margin) : "—"} /><StatCell label="Free margin" value={account ? fmtMoney(account.freeMargin) : "—"} /></div>
            {account && <div className="border-t border-[var(--hair)] px-3 py-2 label">Leverage 1:{account.leverage} · {account.tradeAllowed ? "trade enabled" : "trade disabled"}</div>}
          </Panel>}

          {brokerReady && <Panel title="Auto-trade strategi" meta={autoConfig ? `${autoConfig.strategy} · ${autoConfig.interval}` : "strategi default"}>
            <div className="space-y-2 p-3">
              <p className="label leading-relaxed">Arah BUY/SELL ditentukan oleh sinyal strategi, bukan dipilih manual. Demo-only fail-closed; strategi dan parameter dapat diambil dari tombol “Gunakan di Live” pada Backtest.</p>
              {activeAuto && <div className="border-l-2 border-[var(--amber)] bg-[var(--amber-soft)] px-2 py-1.5 text-[11px]">{activeAuto.state.toUpperCase()} · {activeAuto.lastReason ?? "menunggu poll"}</div>}
              <div className="grid grid-cols-2 gap-2">
                <button type="button" className="btn-amber py-2 disabled:opacity-40" disabled={!me.data || mode !== "demo" || !activeSymbol || startAuto.isPending || (activeAuto?.state === "running")} onClick={startConfiguredAutoTrade}>Mulai Demo</button>
                <button type="button" className="btn-ghost py-2 disabled:opacity-40" disabled={!activeAuto || stopAuto.isPending} onClick={() => activeAuto && stopAuto.mutate({ id: activeAuto.id })}>Stop / kill switch</button>
              </div>
              {mode === "live" && <p className="text-[10px] text-[var(--down)]">Auto-trade Live sengaja ditolak sampai flow arm Live selesai dan diverifikasi. Order Live manual tetap memakai nonce konfirmasi.</p>}
            </div>
          </Panel>}

          {brokerReady && <Panel title="Order manual (opsional)" meta="advanced operator" bracket>
            <details>
              <summary className="cursor-pointer list-none border-b border-[var(--hair)] px-3 py-2 text-[11px] text-[var(--muted-foreground)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--amber)]">Buka kontrol Buy/Sell manual</summary>
              <div className="p-3">
              <p className="mb-3 label leading-relaxed">Gunakan ini hanya untuk intervensi manual. Untuk trading mengikuti strategi web, gunakan panel Auto-trade strategi di atas.</p>
              <div className="mb-3 grid grid-cols-2 gap-1.5"><button type="button" className={`btn-ghost ${mode === "demo" ? "!border-[var(--amber)] !text-[var(--amber)]" : ""}`} onClick={() => setMode("demo")}>Demo</button><button type="button" className={`btn-ghost ${mode === "live" ? "!border-[var(--down)] !text-[var(--down)]" : ""}`} onClick={() => setMode("live")}>Live</button></div>
              <label className="mb-3 block"><span className="label mb-1 block">Instrumen broker hasil discovery</span><select className="field w-full" value={activeSymbol} onChange={event => setSelectedSymbol(event.target.value)}><option value="">Pilih instrumen</option>{supportedSymbols.map(item => <option key={item.symbol} value={item.symbol}>{item.assetClass.toUpperCase()} · {item.symbol} · {item.description ?? ""}</option>)}</select></label>
              {bridgeError && <p role="alert" className="mb-3 border-l-2 border-[var(--down)] bg-[var(--down-soft)] px-2 py-1.5 text-[11px] text-[var(--down)]">{bridgeError}</p>}
              <div className="mb-3 grid grid-cols-2 gap-2"><label><span className="label mb-1 block">Side</span><select className="field w-full" value={side} onChange={event => setSide(event.target.value as Side)}><option value="buy">BUY</option><option value="sell">SELL</option></select></label><label><span className="label mb-1 block">Volume</span><input className="field w-full" value={volume} onChange={event => setVolume(event.target.value)} inputMode="decimal" /></label></div>
              <div className="mb-3 grid grid-cols-2 gap-2"><label><span className="label mb-1 block">SL</span><input className="field w-full" value={sl} onChange={event => setSl(event.target.value)} inputMode="decimal" placeholder="—" /></label><label><span className="label mb-1 block">TP</span><input className="field w-full" value={tp} onChange={event => setTp(event.target.value)} inputMode="decimal" placeholder="—" /></label></div>
              {formError && <p role="alert" className="mb-2 border-l-2 border-[var(--down)] bg-[var(--down-soft)] px-2 py-1.5 text-[11px] text-[var(--down)]">{formError}</p>}
              <button type="button" className="btn-amber w-full py-2.5 disabled:opacity-40" disabled={!me.data || !symbol || !symbol.tradeAllowed || placeOrder.isPending || confirmLive.isPending} onClick={execute}>{mode === "live" ? "Konfirmasi & kirim Live" : "Kirim order Demo"} · {executionLabel}</button>
              <p className="num mt-2 text-center text-[9px] leading-relaxed text-[var(--muted-foreground)]">{mode === "live" ? "Preview dikunci di server selama 90 detik dan nonce hanya dapat dipakai sekali." : "Order Demo tetap dikirim ke akun MT5 Demo; tidak ada fake fill."}</p>
              </div>
            </details>
          </Panel>}

          {brokerReady ? <Panel title="Gateway audit"><div className="space-y-2 p-3"><div className="flex justify-between"><span className="label">Server</span><span className="num text-[11px]">{statusQuery.data?.server ?? "—"}</span></div><div className="flex justify-between"><span className="label">Last tick</span><span className="num text-[11px]">{statusQuery.data?.lastTickAt ? fmtTime(statusQuery.data.lastTickAt) : "—"}</span></div><div className="flex justify-between"><span className="label">Symbol count</span><span className="num text-[11px]">{supportedSymbols.length}</span></div></div></Panel> : <Panel title="Status eksekusi"><div className="p-3 text-[11px] leading-relaxed text-[var(--muted-foreground)]">Chart publik di atas hanya referensi. Aplikasi belum terhubung ke akun Valetax, sehingga tidak menampilkan posisi, balance, sinyal eksekusi, atau status order broker.</div></Panel>}
        </div>
      </div>
    </TerminalShell>
  );
}
