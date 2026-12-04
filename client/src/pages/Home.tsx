import {
  Activity,
  ArrowUpRight,
  BarChart3,
  Database,
  Radio,
  ShieldCheck,
  Wifi,
  WifiOff,
} from "lucide-react";
import { Link } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { useQuote } from "@/hooks/useMarket";
import { Panel, StatCell, StatusPill } from "@/components/ui-kit";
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

function ServiceRow({
  icon: Icon,
  label,
  detail,
  state,
}: {
  icon: typeof Radio;
  label: string;
  detail: string;
  state: "ready" | "guarded" | "degraded";
}) {
  const tone =
    state === "ready" ? "live" : state === "guarded" ? "warn" : "dead";
  const text =
    state === "ready" ? "READY" : state === "guarded" ? "GUARDED" : "CHECK";
  return (
    <div className="flex items-center justify-between gap-3 border-b border-[var(--hair)] py-3 last:border-0">
      <div className="flex min-w-0 items-center gap-3">
        <Icon
          aria-hidden="true"
          size={15}
          className="shrink-0 text-[var(--muted-foreground)]"
        />
        <div className="min-w-0">
          <div className="label text-[var(--foreground)]">{label}</div>
          <div className="num truncate text-[10px] text-[var(--muted-foreground)]">
            {detail}
          </div>
        </div>
      </div>
      <StatusPill tone={tone}>{text}</StatusPill>
    </div>
  );
}

export default function Home() {
  const { quote, isLoading, isStale, isError } = useQuote();
  const { isAuthenticated, loading: authLoading } = useAuth();
  const online = typeof navigator === "undefined" ? true : navigator.onLine;
  const marketTone = quote && quote.change >= 0 ? "up" : "down";

  return (
    <TerminalShell>
      <main className="page-shell" aria-labelledby="dashboard-title">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="label mb-2 text-[var(--amber)]">
              OPERATIONS / OVERVIEW
            </div>
            <h1
              id="dashboard-title"
              className="display text-[clamp(24px,6vw,40px)] leading-none text-[var(--foreground)]"
            >
              Trading workspace
            </h1>
            <p className="mt-2 max-w-xl text-sm text-[var(--muted-foreground)]">
              Satu panel untuk memantau feed, kesiapan koneksi, dan masuk ke
              modul trading dari HP.
            </p>
          </div>
          <StatusPill tone={online ? "live" : "dead"}>
            {online ? (
              <Wifi aria-hidden="true" size={12} />
            ) : (
              <WifiOff aria-hidden="true" size={12} />
            )}
            {online ? "ONLINE" : "OFFLINE"}
          </StatusPill>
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
            <div className="grid grid-cols-2 divide-x divide-y divide-[var(--hair)] sm:grid-cols-4 sm:divide-y-0">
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
                hint={quote ? `spread ${quote.spread.toFixed(2)}` : "—"}
              />
              <StatCell
                label="24H RANGE"
                className="col-span-2 sm:col-span-1"
                value={
                  quote
                    ? `${fmtPrice(quote.low)} — ${fmtPrice(quote.high)}`
                    : "—"
                }
                hint="spot reference"
              />
            </div>
          )}
        </Panel>

        <div className="grid gap-3 lg:grid-cols-[1.35fr_0.65fr]">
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
                      <h2 className="label text-[var(--foreground)]">
                        {title}
                      </h2>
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

          <Panel title="SYSTEM STATUS" meta="safe defaults">
            <div className="px-3">
              <ServiceRow
                icon={Database}
                label="Market feed"
                detail="Binance PAXG + spot reference"
                state={quote ? "ready" : "degraded"}
              />
              <ServiceRow
                icon={ShieldCheck}
                label="Risk gate"
                detail="Live auto-trade tetap guarded"
                state="guarded"
              />
              <ServiceRow
                icon={Radio}
                label="Session"
                detail={
                  authLoading
                    ? "checking auth…"
                    : isAuthenticated
                      ? "authenticated"
                      : "guest mode"
                }
                state={authLoading ? "degraded" : "ready"}
              />
            </div>
            <div className="border-t border-[var(--hair)] px-3 py-3 text-[11px] leading-relaxed text-[var(--muted-foreground)]">
              Tidak ada credential atau data akun yang ditampilkan di dashboard
              publik. API key MEXC hanya dihubungkan dari modul Live dan
              disimpan terenkripsi di server.
            </div>
          </Panel>
        </div>

        <Panel
          title="URUTAN PENGGUNAAN"
          meta="mulai dari sini"
          className="mt-3"
        >
          <div className="grid gap-px bg-[var(--hair)] sm:grid-cols-4">
            {[
              "1 · Masuk aplikasi",
              "2 · Uji strategi di Backtest",
              "3 · Hubungkan API MEXC",
              "4 · START auto-trade Live",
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
              Live tetap diblokir server sampai{" "}
              <span className="num text-[var(--foreground)]">
                DIRECT_LIVE_ENABLED=true
              </span>{" "}
              dipasang secara sadar di Vercel.
            </span>
          </div>
        </Panel>
      </main>
    </TerminalShell>
  );
}
