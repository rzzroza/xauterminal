import { Fragment, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import CandleChart from "@/components/CandleChart";
import TerminalShell from "@/components/TerminalShell";
import { EmptyRow, Panel, Segmented, StatCell, StatusPill, Toggle } from "@/components/ui-kit";
import { intervalMs, useCandles, useQuote, withLivePrice } from "@/hooks/useMarket";
import { useTerminalAccount } from "@/hooks/useTerminal";
import type { Side, Timeframe } from "@/lib/engine";
import { fmtLots, fmtMoney, fmtPct, fmtPrice, fmtSigned, fmtTime, signedClass } from "@/lib/format";
import { CONTRACT, snapshot } from "@/lib/terminal";

const TF: { value: Timeframe; label: string }[] = [
  { value: "1m", label: "1m" },
  { value: "5m", label: "5m" },
  { value: "15m", label: "15m" },
  { value: "1h", label: "1H" },
];

function parseNum(v: string): number | null {
  if (v.trim() === "") return null;
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

export default function LiveTrading() {
  const [timeframe, setTimeframe] = useState<Timeframe>("5m");
  const [showEma, setShowEma] = useState(true);
  const [showVolume, setShowVolume] = useState(true);
  const [side, setSide] = useState<Side>("buy");
  const [lots, setLots] = useState("0.10");
  const [slInput, setSlInput] = useState("");
  const [tpInput, setTpInput] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editSl, setEditSl] = useState("");
  const [editTp, setEditTp] = useState("");

  const { quote, flash, isLoading: quoteLoading, isStale: quoteStale } = useQuote();
  const { candles: rawCandles, isLoading: candleLoading, isError: candleError } = useCandles(timeframe, 320);
  const { account, savedAt, lastHit, clearLastHit, open, close, modify, reset, vaultError } =
    useTerminalAccount(quote?.bid ?? null, quote?.ask ?? null, !!quote && !quoteStale);

  const candles = useMemo(
    () => withLivePrice(rawCandles, quote?.price, intervalMs[timeframe]),
    [rawCandles, quote?.price, timeframe]
  );

  const session = useMemo(() => {
    if (!candles.length) return null;
    let hi = -Infinity;
    let lo = Infinity;
    for (const c of candles) {
      if (c.h > hi) hi = c.h;
      if (c.l < lo) lo = c.l;
    }
    return { high: hi, low: lo, count: candles.length };
  }, [candles]);

  const execPrice = quote ? (side === "buy" ? quote.ask : quote.bid) : null;
  const snap = useMemo(() => snapshot(account, quote?.price ?? null), [account, quote?.price]);
  const lotsNum = Number(lots.replace(",", ".")) || 0;
  const marginNeeded = quote ? (lotsNum * CONTRACT * quote.price) / account.leverage : 0;
  const perPoint = lotsNum * CONTRACT;

  useEffect(() => {
    if (!lastHit) return;
    toast[lastHit.reason === "TP" ? "success" : "error"](
      `${lastHit.reason === "TP" ? "Take profit" : "Stop loss"} kena · ${lastHit.side.toUpperCase()} ${fmtLots(
        lastHit.lots
      )} lot`,
      { description: `${fmtMoney(lastHit.pnl)} · exit ${fmtPrice(lastHit.exit)}` }
    );
    clearLastHit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastHit]);

  const submit = () => {
    if (!quote || quoteStale) {
      setFormError("Feed harga stale atau degraded. Order dinonaktifkan sampai quote live kembali.");
      return;
    }
    const res = open({
      side,
      lots: lotsNum,
      sl: parseNum(slInput),
      tp: parseNum(tpInput),
      price: side === "buy" ? quote.ask : quote.bid,
    });
    if (!res.ok) {
      setFormError(res.error ?? "Order ditolak.");
      return;
    }
    setFormError(null);
    setSlInput("");
    setTpInput("");
    toast.success(`Order ${side === "buy" ? "BUY" : "SELL"} tereksekusi`, {
      description: `${fmtLots(lotsNum)} lot @ ${fmtPrice(execPrice)}`,
    });
  };

  const quickOffset = (target: "sl" | "tp", offset: number) => {
    if (!quote) return;
    const base = side === "buy" ? quote.ask : quote.bid;
    const price = target === "sl" ? (side === "buy" ? base - offset : base + offset) : side === "buy" ? base + offset : base - offset;
    if (target === "sl") setSlInput(price.toFixed(2));
    else setTpInput(price.toFixed(2));
  };

  const marginUsePct = snap.margin > 0 && snap.equity > 0 ? Math.min(100, (snap.margin / snap.equity) * 100) : 0;

  return (
    <TerminalShell>
      <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1fr)_352px]">
        <div className="order-1 flex min-w-0 flex-col gap-3 lg:col-start-1 lg:row-start-1">
          <Panel
            title="XAU/USD · Candlestick"
            meta={quote ? `${fmtPrice(quote.price)} · ${fmtPct(quote.changePct)}` : "menunggu feed"}
            bracket
            action={
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Segmented options={TF} value={timeframe} onChange={setTimeframe} />
                <div className="flex items-center gap-3 border-l border-[var(--hair)] pl-3">
                  <Toggle checked={showEma} onChange={setShowEma} label="EMA 9/21" />
                  <Toggle checked={showVolume} onChange={setShowVolume} label="Vol" />
                </div>
              </div>
            }
            bodyClassName="p-0"
          >
            <div className="relative">
              <CandleChart
                candles={candles}
                showEma={showEma}
                showVolume={showVolume}
                lastPrice={quote?.price ?? null}
                height={420}
                emptyLabel={candleError ? "Feed candle gagal dimuat — mencoba lagi…" : "Mengambil candle XAU/USD…"}
              />
              {(quoteLoading || candleLoading) && candles.length === 0 && (
                <div className="absolute inset-x-0 bottom-0 h-px overflow-hidden bg-[var(--hair)]">
                  <div className="h-full w-1/3 animate-pulse bg-[var(--amber)]" />
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 border-t border-[var(--hair)] sm:grid-cols-3 xl:grid-cols-6">
              <StatCell label="Open 24h" value={fmtPrice(quote?.open)} />
              <StatCell label="High sesi" value={fmtPrice(session?.high ?? quote?.high)} tone="up" hint={session ? `${session.count} bar` : "24h"} />
              <StatCell label="Low sesi" value={fmtPrice(session?.low ?? quote?.low)} tone="down" hint={session ? timeframe : "24h"} />
              <StatCell label="Bid / Ask" value={`${fmtPrice(quote?.bid)} / ${fmtPrice(quote?.ask)}`} />
              <StatCell label="Spread" value={quote ? quote.spread.toFixed(2) : "—"} />
              <StatCell
                label="Kalibrasi"
                value={quote ? `×${quote.ratio.toFixed(5)}` : "—"}
                tone="muted"
                hint="PAXG → spot XAU"
              />
            </div>
          </Panel>
        </div>

        <div className="order-3 flex min-w-0 flex-col gap-3 lg:col-start-1 lg:row-start-2">
          <Panel
            title="Posisi terbuka"
            meta={`${snap.openCount} posisi · ${fmtLots(snap.openLots)} lot`}
            action={
              <span className={`num text-[12px] ${signedClass(snap.floating)}`}>
                {fmtMoney(snap.floating)}
              </span>
            }
            bodyClassName="overflow-x-auto scroll-thin"
          >
            <table className="w-full min-w-[720px] border-collapse">
              <thead>
                <tr className="border-b border-[var(--hair)] text-left">
                  {["Side", "Lot", "Entry", "Harga", "SL", "TP", "P/L", ""].map((h, i) => (
                    <th key={i} className="label px-3 py-2 font-normal">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {account.positions.length === 0 && (
                  <EmptyRow colSpan={8}>Belum ada posisi. Kirim order dari panel kanan.</EmptyRow>
                )}
                {account.positions.map(pos => {
                  const live = quote?.price ?? pos.entry;
                  const pnl = (live - pos.entry) * (pos.side === "buy" ? 1 : -1) * pos.lots * CONTRACT;
                  const isEditing = editing === pos.id;
                  const closePx = quote && !quoteStale ? (pos.side === "buy" ? quote.bid : quote.ask) : pos.entry;
                  const half = Math.max(0.01, Math.round((pos.lots / 2) * 100) / 100);
                  return (
                    <Fragment key={pos.id}>
                      <tr className="border-b border-[var(--hair)] last:border-0 hover:bg-white/[0.02]">
                        <td className="px-3 py-2">
                          <span
                            className="num border px-1.5 py-0.5 text-[10px] font-semibold tracking-wider"
                            style={{
                              color: pos.side === "buy" ? "var(--up)" : "var(--down)",
                              borderColor: pos.side === "buy" ? "rgba(47,191,113,0.4)" : "rgba(255,75,62,0.4)",
                              background: pos.side === "buy" ? "var(--up-soft)" : "var(--down-soft)",
                            }}
                          >
                            {pos.side === "buy" ? "BUY" : "SELL"}
                          </span>
                        </td>
                        <td className="num px-3 py-2 text-[12px]">{fmtLots(pos.lots)}</td>
                        <td className="num px-3 py-2 text-[12px]">{fmtPrice(pos.entry)}</td>
                        <td className="num px-3 py-2 text-[12px] text-[var(--muted-foreground)]">{fmtPrice(live)}</td>
                        <td className="num px-3 py-2 text-[12px] text-[var(--down)]">{pos.sl ? fmtPrice(pos.sl) : "—"}</td>
                        <td className="num px-3 py-2 text-[12px] text-[var(--up)]">{pos.tp ? fmtPrice(pos.tp) : "—"}</td>
                        <td className={`num px-3 py-2 text-[12px] font-medium ${signedClass(pnl)}`}>{fmtMoney(pnl)}</td>
                        <td className="px-3 py-2">
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditing(isEditing ? null : pos.id);
                                setEditSl(pos.sl ? String(pos.sl) : "");
                                setEditTp(pos.tp ? String(pos.tp) : "");
                              }}
                              className="btn-ghost px-2 py-1"
                            >
                              {isEditing ? "Tutup" : "SL/TP"}
                            </button>
                            {pos.lots > 0.01 && (
                              <button
                                type="button"
                                title={`Tutup ${fmtLots(half)} lot`}
                                disabled={!quote || quoteStale}
                                onClick={() => {
                                  const res = close(pos.id, half, closePx);
                                  if (res.ok) toast(`Tutup sebagian · ${fmtLots(half)} lot`);
                                  else toast.error(res.error ?? "Gagal menutup");
                                }}
                                className="btn-ghost px-2 py-1"
                              >
                                ½
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={!quote || quoteStale}
                              onClick={() => {
                                const res = close(pos.id, "all", closePx);
                                if (res.ok) toast(`Posisi ditutup · ${pos.side.toUpperCase()} ${fmtLots(pos.lots)} lot`);
                                else toast.error(res.error ?? "Gagal menutup");
                              }}
                              className="btn-ghost px-2 py-1 hover:!border-[var(--down)] hover:!text-[var(--down)]"
                            >
                              Close
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isEditing && (
                        <tr className="border-b border-[var(--hair)] bg-white/[0.015]">
                          <td colSpan={8} className="px-3 py-2.5">
                            <div className="flex flex-wrap items-end gap-2">
                              <label className="flex flex-col gap-1">
                                <span className="label">Stop loss</span>
                                <input className="field w-28" value={editSl} onChange={e => setEditSl(e.target.value)} placeholder="—" />
                              </label>
                              <label className="flex flex-col gap-1">
                                <span className="label">Take profit</span>
                                <input className="field w-28" value={editTp} onChange={e => setEditTp(e.target.value)} placeholder="—" />
                              </label>
                              <button
                                type="button"
                                className="btn-amber px-3 py-2"
                                disabled={!quote || quoteStale}
                                onClick={() => {
                                  const sl = parseNum(editSl);
                                  const tp = parseNum(editTp);
                                  if (sl !== null && pos.side === "buy" && sl >= (quote?.price ?? 0)) {
                                    toast.error("SL BUY harus di bawah harga pasar.");
                                    return;
                                  }
                                  if (sl !== null && pos.side === "sell" && sl <= (quote?.price ?? 0)) {
                                    toast.error("SL SELL harus di atas harga pasar.");
                                    return;
                                  }
                                  if (!quote || quoteStale) {
                                    toast.error("Feed harga stale atau degraded.");
                                    return;
                                  }
                                  if (tp !== null && pos.side === "buy" && tp <= quote.price) {
                                    toast.error("TP BUY harus di atas harga pasar.");
                                    return;
                                  }
                                  if (tp !== null && pos.side === "sell" && tp >= quote.price) {
                                    toast.error("TP SELL harus di bawah harga pasar.");
                                    return;
                                  }
                                  modify(pos.id, sl, tp);
                                  setEditing(null);
                                  toast.success("SL/TP diperbarui");
                                }}
                              >
                                Simpan
                              </button>
                              <span className="num ml-auto text-[10px] text-[var(--muted-foreground)]">
                                dibuka {fmtTime(pos.openedAt, true)}
                              </span>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </Panel>

          <Panel
            title="Riwayat trade"
            meta={`${account.history.length} terekam`}
            action={<span className="num text-[11px] text-[var(--muted-foreground)]">Trade Vault</span>}
            bodyClassName="max-h-[280px] overflow-auto scroll-thin"
          >
            <table className="w-full min-w-[640px] border-collapse">
              <thead className="sticky top-0 bg-[var(--panel)]">
                <tr className="border-b border-[var(--hair)] text-left">
                  {["Waktu", "Side", "Lot", "Entry → Exit", "Alasan", "P/L"].map(h => (
                    <th key={h} className="label px-3 py-2 font-normal">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {account.history.length === 0 && <EmptyRow colSpan={6}>Belum ada trade yang ditutup.</EmptyRow>}
                {account.history.slice(0, 40).map(t => (
                  <tr key={t.id} className="border-b border-[var(--hair)] last:border-0 hover:bg-white/[0.02]">
                    <td className="num px-3 py-2 text-[11px] text-[var(--muted-foreground)]">{fmtTime(t.closedAt, true)}</td>
                    <td className="px-3 py-2">
                      <span className="num text-[11px]" style={{ color: t.side === "buy" ? "var(--up)" : "var(--down)" }}>
                        {t.side.toUpperCase()}
                      </span>
                    </td>
                    <td className="num px-3 py-2 text-[11px]">{fmtLots(t.lots)}</td>
                    <td className="num px-3 py-2 text-[11px]">
                      {fmtPrice(t.entry)} <span className="text-[var(--muted-foreground)]">→</span> {fmtPrice(t.exit)}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className="num border px-1.5 py-0.5 text-[9px] tracking-wider"
                        style={{
                          color:
                            t.reason === "TP" ? "var(--up)" : t.reason === "SL" ? "var(--down)" : "var(--muted-foreground)",
                          borderColor: "var(--hair)",
                        }}
                      >
                        {t.reason}
                      </span>
                    </td>
                    <td className={`num px-3 py-2 text-[12px] ${signedClass(t.pnl)}`}>{fmtMoney(t.pnl)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </div>

        <div className="order-2 flex min-w-0 flex-col gap-3 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <Panel
            title="Ringkasan akun"
            meta="simulasi"
            action={<StatusPill tone={quote ? "live" : "dead"}>{quote ? "mark-to-market" : "offline"}</StatusPill>}
          >
            <div className="grid grid-cols-2">
              <StatCell label="Balance" value={fmtMoney(snap.balance)} />
              <StatCell label="Equity" value={fmtMoney(snap.equity)} tone={snap.equity >= snap.balance ? "up" : "down"} />
              <StatCell label="Floating P/L" value={fmtMoney(snap.floating)} tone={snap.floating >= 0 ? "up" : "down"} />
              <StatCell label="Margin" value={fmtMoney(snap.margin)} />
              <StatCell label="Free margin" value={fmtMoney(snap.freeMargin)} />
              <StatCell
                label="Margin level"
                value={snap.marginLevel ? `${snap.marginLevel.toFixed(0)}%` : "—"}
                tone={snap.marginLevel && snap.marginLevel < 200 ? "down" : "default"}
              />
            </div>
            <div className="border-t border-[var(--hair)] px-3 py-2">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="label">Penggunaan margin</span>
                <span className="num text-[10px] text-[var(--muted-foreground)]">{marginUsePct.toFixed(1)}%</span>
              </div>
              <div className="h-1 w-full bg-[var(--hair)]">
                <div
                  className="h-full transition-all duration-200"
                  style={{ width: `${marginUsePct}%`, background: marginUsePct > 70 ? "var(--down)" : "var(--amber)" }}
                />
              </div>
              <div className="mt-2 flex items-center justify-between">
                <span className="num text-[10px] text-[var(--muted-foreground)]">
                  leverage 1:{account.leverage} · realisasi {fmtMoney(snap.realized)}
                </span>
                <button
                  type="button"
                  className="num text-[10px] text-[var(--muted-foreground)] underline-offset-2 hover:text-[var(--amber)] hover:underline"
                  onClick={() => {
                    if (confirm("Reset akun ke saldo awal $10.000? Posisi dan riwayat akan dihapus.")) {
                      reset();
                      toast("Akun direset");
                    }
                  }}
                >
                  reset
                </button>
              </div>
            </div>
          </Panel>

          <Panel title="Order ticket" meta="market execution" bracket>
            <div className="p-3">
              <div className="mb-3 grid grid-cols-2 gap-1.5">
                {(["buy", "sell"] as Side[]).map(s => {
                  const active = side === s;
                  const color = s === "buy" ? "var(--up)" : "var(--down)";
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => {
                        setSide(s);
                        setFormError(null);
                      }}
                      className="flex flex-col items-start border px-3 py-2 transition-all"
                      style={{
                        borderColor: active ? color : "var(--hair)",
                        background: active ? (s === "buy" ? "var(--up-soft)" : "var(--down-soft)") : "transparent",
                        color: active ? color : "var(--muted-foreground)",
                      }}
                    >
                      <span className="num text-[13px] font-semibold tracking-[0.12em]">{s === "buy" ? "BUY" : "SELL"}</span>
                      <span className="num text-[10px] opacity-80">{fmtPrice(s === "buy" ? quote?.ask : quote?.bid)}</span>
                    </button>
                  );
                })}
              </div>

              <label className="mb-3 block">
                <div className="mb-1 flex items-center justify-between">
                  <span className="label">Volume (lot)</span>
                  <span className="num text-[10px] text-[var(--muted-foreground)]">
                    {fmtLots(lotsNum)} lot · ${perPoint.toFixed(2)}/$
                  </span>
                </div>
                <input
                  className="field"
                  type="number"
                  step="0.01"
                  min="0.01"
                  max="10"
                  value={lots}
                  onChange={e => setLots(e.target.value)}
                />
                <div className="mt-1.5 flex gap-1">
                  {["0.01", "0.05", "0.1", "0.5", "1"].map(v => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setLots(v)}
                      className={`num flex-1 border py-1 text-[10px] transition-colors ${
                        lots === v
                          ? "border-[var(--amber)] text-[var(--amber)]"
                          : "border-[var(--hair)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                      }`}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              </label>

              <div className="mb-3 grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="label mb-1 block">Stop loss</span>
                  <input
                    className="field"
                    placeholder="—"
                    value={slInput}
                    onChange={e => setSlInput(e.target.value)}
                    inputMode="decimal"
                  />
                </label>
                <label className="block">
                  <span className="label mb-1 block">Take profit</span>
                  <input
                    className="field"
                    placeholder="—"
                    value={tpInput}
                    onChange={e => setTpInput(e.target.value)}
                    inputMode="decimal"
                  />
                </label>
              </div>
              <div className="mb-3 flex flex-wrap items-center gap-1.5">
                <span className="label mr-1">Offset</span>
                {[2, 5, 10].map(v => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => quickOffset("sl", v)}
                    className="num border border-[var(--hair)] px-2 py-0.5 text-[10px] text-[var(--down)] hover:border-[var(--down)]"
                  >
                    SL -{v}
                  </button>
                ))}
                {[2, 5, 10].map(v => (
                  <button
                    key={`tp${v}`}
                    type="button"
                    onClick={() => quickOffset("tp", v)}
                    className="num border border-[var(--hair)] px-2 py-0.5 text-[10px] text-[var(--up)] hover:border-[var(--up)]"
                  >
                    TP +{v}
                  </button>
                ))}
              </div>

              <div className="mb-3 space-y-1 border-y border-[var(--hair)] py-2">
                <div className="flex justify-between">
                  <span className="num text-[10px] text-[var(--muted-foreground)]">Estimasi margin</span>
                  <span className="num text-[11px]">{fmtMoney(marginNeeded)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="num text-[10px] text-[var(--muted-foreground)]">Nilai per $1</span>
                  <span className="num text-[11px]">${perPoint.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="num text-[10px] text-[var(--muted-foreground)]">Spread</span>
                  <span className="num text-[11px]">{quote ? quote.spread.toFixed(2) : "—"}</span>
                </div>
              </div>

              {formError && (
                <p role="alert" className="mb-2 border-l-2 border-[var(--down)] bg-[var(--down-soft)] px-2 py-1.5 text-[11px] text-[var(--down)]">
                  {formError}
                </p>
              )}

              <button
                type="button"
                onClick={submit}
                disabled={!quote || quoteStale}
                className="btn-amber w-full py-2.5 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {side === "buy" ? "Buy" : "Sell"} {fmtLots(lotsNum)} lot @ {fmtPrice(execPrice)}
              </button>
              <p className="num mt-2 text-center text-[9px] leading-relaxed text-[var(--muted-foreground)]">
                Eksekusi pada harga {side === "buy" ? "ask" : "bid"} terakhir. Akun simulasi — bukan order ke broker riil.
              </p>
            </div>
          </Panel>

          <Panel title="Feed &amp; penyimpanan">
            <div className="space-y-2 p-3">
              <div className="flex items-center justify-between">
                <span className="label">Sumber spot</span>
                <span className="num text-[11px]">{quote?.sources.spot ?? "—"}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="label">Sumber tick</span>
                <span className="num text-[11px]">{quote?.sources.ticks ?? "—"}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="label">Spread feed / broker</span>
                <span className="num text-[11px]">
                  {quote ? `${quote.feedSpread.toFixed(2)} / ${quote.spread.toFixed(2)}` : "—"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="label">Update terakhir</span>
                <span className="num text-[11px]">{quote ? fmtTime(quote.updatedAt) : "—"}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="label">Tersimpan</span>
                <span className={`num text-[11px] ${vaultError ? "text-[var(--down)]" : ""}`}>
                  {vaultError ? "lokal saja" : savedAt ? fmtTime(savedAt) : "—"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="label">Ticker</span>
                <span className={`num text-[11px] ${flash === "up" ? "text-[var(--up)]" : flash === "down" ? "text-[var(--down)]" : ""}`}>
                  {quote ? fmtSigned(quote.price - quote.open) : "—"}
                </span>
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </TerminalShell>
  );
}
