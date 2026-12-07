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

const references = [
  {
    src: "/dashboard/references/reference-01.png",
    title: "Arah visual XAU//TERM",
    alt: "Sampul pixel-art rencana pembaruan web dengan tim di depan komputer.",
  },
  {
    src: "/dashboard/references/reference-02.png",
    title: "Sekilas rencana",
    alt: "Slide rencana berisi repositori Git, pilar teknis, dan fase rilis.",
  },
  {
    src: "/dashboard/references/reference-03.png",
    title: "Pilar teknis",
    alt: "Slide yang merangkum repo Git, terminal, dan database.",
  },
  {
    src: "/dashboard/references/reference-04.png",
    title: "Fase pengerjaan",
    alt: "Timeline empat fase pengerjaan dari setup repo hingga migrasi database.",
  },
  {
    src: "/dashboard/references/reference-05.png",
    title: "Komponen tampilan",
    alt: "Empat contoh komponen dashboard, navigasi, terminal, dan tabel data.",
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
              Pantau feed market dan uji strategi dari HP. Live trading tetap
              dikunci server sampai kontrol admin yang aman tersedia.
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
              "4 · Live tetap dikunci server",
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
              Live tetap diblokir server sampai konfigurasi server yang aman.
            </span>
          </div>
        </Panel>

        <Panel
          title="REFERENSI VISUAL"
          meta="arsip deck pembaruan"
          className="mt-3"
        >
          <div className="grid gap-px bg-[var(--hair)] sm:grid-cols-2 xl:grid-cols-3">
            {references.map(({ src, title, alt }) => (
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
