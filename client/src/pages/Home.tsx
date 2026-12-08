import { Activity, ArrowUpRight, BarChart3, Radio } from "lucide-react";
import { Link } from "wouter";
import { useQuote } from "@/hooks/useMarket";
import { Panel, StatCell } from "@/components/ui-kit";
import { fmtPct, fmtPrice } from "@/lib/format";
import TerminalShell from "@/components/TerminalShell";

const modules = [
  {
    href: "/live",
    code: "01",
    title: "MEXC Auto-trade",
    text: "Strategi, risk gate, dan eksekusi XAUT_USDT dari server.",
    icon: Radio,
  },
  {
    href: "/backtest",
    code: "02",
    title: "Realtime Backtest",
    text: "Uji Liquidity Sweep + MSS secara deterministik.",
    icon: BarChart3,
  },
];

const workflowSteps = [
  {
    src: "/dashboard/references/workflow-01-market-feed.svg",
    title: "01 · Market Feed",
    alt: "Diagram langkah 1: chart candle XAU/USD naik dengan panel spot gold, candle XAUT_USDT, dan sumber feed gold-api + Binance.",
  },
  {
    src: "/dashboard/references/workflow-02-backtest.svg",
    title: "02 · Backtest",
    alt: "Diagram langkah 2: replay chart backtest dengan label SWEEP pada spike bawah, MSS saat struktur berubah, penanda BUY, serta garis SL dan TP.",
  },
  {
    src: "/dashboard/references/workflow-03-review-risk.svg",
    title: "03 · Tinjau Hasil & Risiko",
    alt: "Diagram langkah 3: equity curve hasil backtest dengan kartu metrik equity, win rate, drawdown, total trades, dan tombol simpan run ke vault.",
  },
  {
    src: "/dashboard/references/workflow-04-risk-gate.svg",
    title: "04 · Risk Gate Server",
    alt: "Diagram langkah 4: checklist syarat server — live enabled, API key MEXC Read+Trade tanpa withdraw, encryption key, automation secret — dengan perisai gembok.",
  },
  {
    src: "/dashboard/references/workflow-05-auto-trade.svg",
    title: "05 · Auto-Trade MEXC",
    alt: "Diagram langkah 5: alur scheduler, strategi, risk gate, lalu order MEXC XAUT_USDT dengan SL/TP, monitoring posisi, dan tombol STOP.",
  },
];

export default function Home() {
  const { quote, isLoading, isStale, isError } = useQuote();
  const marketTone = quote && quote.change >= 0 ? "up" : "down";

  return (
    <TerminalShell>
      <div className="page-shell" aria-labelledby="dashboard-title">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="label mb-2 text-[var(--amber)]">
              OPERATIONS / OVERVIEW
            </div>
            <h1
              id="dashboard-title"
              className="display text-[clamp(16px,2vw,24px)] leading-relaxed text-[var(--foreground)]"
            >
              Trading workspace
            </h1>
            <p className="mt-2 max-w-xl text-sm text-[var(--muted-foreground)]">
              Pantau feed market dan uji strategi dari HP. Live trading hanya
              berjalan lewat risk gate server.
            </p>
          </div>
        </div>

        <Panel
          title="XAU/USD · MARKET PULSE"
          meta={isStale ? "feed stale" : "spot feed"}
          bracket
          className="mb-3"
        >
          {isError ? (
            <div role="alert" className="p-4 text-sm text-[var(--down)]">
              Feed market belum tersedia. Coba buka ulang halaman atau periksa
              koneksi.
            </div>
          ) : (
            <div className="grid grid-cols-2 min-[360px]:grid-cols-3 divide-x divide-y divide-[var(--hair)] sm:grid-cols-4 sm:divide-y-0">
              <StatCell
                label="SPOT"
                value={isLoading ? "…" : fmtPrice(quote?.spot)}
                tone={marketTone}
                hint={quote ? fmtPct(quote.changePct) : "menunggu feed"}
              />
              <StatCell
                label="BID"
                value={fmtPrice(quote?.bid)}
                hint="live quote"
              />
              <StatCell
                label="ASK"
                value={fmtPrice(quote?.ask)}
                hint={quote ? `spread ${quote.spread.toFixed(2)}` : "-"}
              />
              <StatCell
                label="24H RANGE"
                className="col-span-2 min-[360px]:col-span-3 sm:col-span-1"
                value={
                  quote
                    ? `${fmtPrice(quote.low)} - ${fmtPrice(quote.high)}`
                    : "-"
                }
                hint="spot reference"
              />
            </div>
          )}
        </Panel>

        <Panel
          title="WORKSPACES"
          meta="auto-trade & backtest"
          className="self-start"
        >
          <div className="grid gap-px bg-[var(--hair)] sm:grid-cols-2">
            {modules.map(({ href, code, title, text, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className="group flex min-h-[120px] flex-col bg-[var(--panel)] p-4 transition-colors hover:bg-[var(--amber-soft)] focus-visible:bg-[var(--amber-soft)]"
              >
                <div className="flex items-center justify-between text-[var(--muted-foreground)]">
                  <span className="num text-[10px]">{code}</span>
                  <Icon aria-hidden="true" size={17} />
                </div>
                <div className="mt-4 flex items-end justify-between gap-2">
                  <div>
                    <h2 className="label text-[var(--foreground)]">{title}</h2>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--muted-foreground)]">
                      {text}
                    </p>
                  </div>
                  <ArrowUpRight
                    aria-hidden="true"
                    size={16}
                    className="shrink-0 text-[var(--amber)] transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                  />
                </div>
              </Link>
            ))}
          </div>
        </Panel>

        <Panel
          title="URUTAN PENGGUNAAN"
          meta="mulai dari sini"
          className="mt-3"
        >
          <div className="grid gap-px bg-[var(--hair)] sm:grid-cols-4">
            {[
              "1 · Buka market data",
              "2 · Uji strategi di Backtest",
              "3 · Tinjau hasil dan risiko",
              "4 · Lewati risk gate server",
            ].map(step => (
              <div
                key={step}
                className="bg-[var(--panel)] p-3 text-[11px] leading-relaxed text-[var(--muted-foreground)]"
              >
                {step}
              </div>
            ))}
          </div>
          <div className="flex items-start gap-2 border-t border-[var(--hair)] px-3 py-2.5 text-[11px] leading-relaxed text-[var(--muted-foreground)]">
            <Activity
              aria-hidden="true"
              size={14}
              className="mt-0.5 shrink-0 text-[var(--amber)]"
            />
            <span>
              Live hanya aktif bila semua syarat risk gate server terpenuhi.
            </span>
          </div>
        </Panel>

        <Panel
          title="ALUR KERJA TRADING"
          meta="5 tahap, feed sampai live"
          className="mt-3"
        >
          <div className="grid gap-px bg-[var(--hair)] sm:grid-cols-2 xl:grid-cols-3">
            {workflowSteps.map(({ src, title, alt }) => (
              <a
                key={src}
                href={src}
                target="_blank"
                rel="noreferrer"
                aria-label={`Buka gambar: ${title}`}
                className="group min-w-0 bg-[var(--panel)] p-3 transition-colors hover:bg-[var(--amber-soft)] focus-visible:bg-[var(--amber-soft)]"
              >
                <img
                  src={src}
                  alt={alt}
                  width="1280"
                  height="720"
                  loading="lazy"
                  className="aspect-video w-full border border-[var(--hair)] bg-[var(--panel-3)] object-contain"
                />
                <span className="mt-2 block text-xs font-bold text-[var(--foreground)]">
                  {title}
                </span>
                <span className="mt-1 block text-[10px] text-[var(--muted-foreground)]">
                  Buka gambar ukuran penuh
                </span>
              </a>
            ))}
          </div>
        </Panel>
      </div>
    </TerminalShell>
  );
}
