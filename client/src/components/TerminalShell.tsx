import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { LogIn, LogOut } from "lucide-react";
import { startLogin } from "@/const";
import { useAuth } from "@/_core/hooks/useAuth";
import { useQuote } from "@/hooks/useMarket";
import {
  fmtClockUtc,
  fmtPct,
  fmtPrice,
  fmtSigned,
  signedClass,
} from "@/lib/format";
import { StatusPill } from "./ui-kit";

function Wordmark() {
  return (
    <Link href="/" className="group flex items-center gap-2">
      <span className="relative flex h-6 w-6 items-center justify-center bg-[var(--amber)]">
        <span className="num text-[12px] font-semibold text-[#0a0a0a]">X</span>
      </span>
      <span className="num text-[13px] font-medium tracking-[0.18em] text-[var(--foreground)]">
        XAU<span className="text-[var(--amber)]">//</span>TERM
      </span>
    </Link>
  );
}

const NAV = [
  { href: "/", label: "Overview", code: "00" },
  { href: "/direct", label: "Auto-trade", code: "01" },
  { href: "/backtest", label: "Backtest", code: "02" },
];

function NavTabs({ location }: { location: string }) {
  return (
    <nav
      aria-label="Halaman terminal"
      className="flex items-stretch border border-[var(--hair)]"
    >
      {NAV.map(item => {
        const active =
          item.href === "/" ? location === "/" : location.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`relative flex items-center gap-2 px-3 py-1.5 transition-colors ${
              active
                ? "bg-[var(--amber-soft)] text-[var(--amber)]"
                : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            }`}
          >
            <span className="num text-[10px] opacity-60">{item.code}</span>
            <span
              className="label"
              style={{ color: active ? "var(--amber)" : undefined }}
            >
              {item.label}
            </span>
            {active && (
              <span className="absolute inset-x-0 -bottom-px h-px bg-[var(--amber)]" />
            )}
          </Link>
        );
      })}
    </nav>
  );
}

function AuthControl() {
  const { user, isAuthenticated, loading, logout } = useAuth();
  const label = isAuthenticated
    ? (user?.name ?? user?.email ?? "Akun")
    : "Masuk";

  return (
    <button
      type="button"
      className="btn-ghost inline-flex min-h-9 items-center gap-1.5 px-2.5 py-1 text-[10px] disabled:cursor-wait disabled:opacity-50"
      disabled={loading}
      onClick={() => {
        if (isAuthenticated) {
          void logout();
        } else {
          startLogin();
        }
      }}
      aria-label={
        isAuthenticated ? `Keluar dari ${label}` : "Masuk ke akun aplikasi"
      }
    >
      {isAuthenticated ? (
        <LogOut aria-hidden="true" size={12} />
      ) : (
        <LogIn aria-hidden="true" size={12} />
      )}
      <span className="max-w-20 truncate">{loading ? "…" : label}</span>
    </button>
  );
}

function TickerTape({
  quote,
}: {
  quote: ReturnType<typeof useQuote>["quote"];
}) {
  const items = quote
    ? [
        { k: "SPOT XAU", v: fmtPrice(quote.spot) },
        { k: "BID", v: fmtPrice(quote.bid) },
        { k: "ASK", v: fmtPrice(quote.ask) },
        { k: "SPREAD", v: quote.spread.toFixed(2) },
        { k: "24H HIGH", v: fmtPrice(quote.high) },
        { k: "24H LOW", v: fmtPrice(quote.low) },
        { k: "OPEN", v: fmtPrice(quote.open) },
        {
          k: "CHG",
          v: `${fmtSigned(quote.change)} (${fmtPct(quote.changePct)})`,
        },
        { k: "VOL PAXG", v: `${(quote.volume / 1000).toFixed(1)}K oz` },
        { k: "RATIO", v: quote.ratio.toFixed(5) },
      ]
    : [{ k: "FEED", v: "menghubungkan…" }];
  const strip = [...items, ...items];
  return (
    <div className="marquee-wrap relative overflow-hidden border-y border-[var(--hair)] bg-[var(--panel)]">
      <div className="marquee-track py-1.5">
        {strip.map((it, i) => (
          <span
            key={i}
            className="num flex items-center gap-2 whitespace-nowrap px-4 text-[10px]"
          >
            <span className="text-[var(--muted-foreground)]">{it.k}</span>
            <span className="text-[var(--foreground)]">{it.v}</span>
            <span className="text-[var(--hair-strong)]">|</span>
          </span>
        ))}
      </div>
    </div>
  );
}

export default function TerminalShell({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const { quote, flash } = useQuote();
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const stale = quote ? now - quote.updatedAt > 15_000 : false;

  return (
    <div className="flex min-h-full flex-col">
      <a href="#main" className="skip-link">
        Lewati ke konten
      </a>
      <header className="sticky top-0 z-30 border-b border-[var(--hair)] bg-[rgba(8,9,10,0.92)] backdrop-blur">
        <div className="flex items-center gap-3 px-3 py-2 sm:gap-x-4 sm:px-5">
          <div className="flex shrink-0 items-center gap-3">
            <Wordmark />
            <span className="hidden h-4 w-px bg-[var(--hair-strong)] sm:block" />
            <span className="hidden text-[10px] text-[var(--muted-foreground)] sm:block">
              XAU/USD · emas spot · kontrak 100 oz
            </span>
          </div>

          <div className="flex min-w-0 items-end gap-2 sm:gap-3">
            <div>
              <div className="label mb-1 hidden sm:block">XAU/USD</div>
              <div
                className={`num text-[17px] font-medium leading-none tracking-tight sm:text-[26px] ${
                  flash === "up"
                    ? "tick-flash-up"
                    : flash === "down"
                      ? "tick-flash-down"
                      : ""
                }`}
              >
                {quote ? fmtPrice(quote.price) : "—"}
              </div>
            </div>
            <div className="pb-0.5">
              <div
                className={`num text-[10px] sm:text-[11px] ${signedClass(quote?.changePct ?? 0)}`}
              >
                {quote ? fmtPct(quote.changePct) : "—"}
              </div>
            </div>
          </div>

          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <div className="hidden items-center gap-2 md:flex">
              <StatusPill
                tone={
                  !quote
                    ? "dead"
                    : stale || quote.source !== "live"
                      ? "warn"
                      : "live"
                }
              >
                {!quote
                  ? "Feed down"
                  : stale
                    ? `Feed stale ${Math.round((now - quote.updatedAt) / 1000)}s`
                    : quote.source === "live"
                      ? "Feed live"
                      : "Feed degraded"}
              </StatusPill>
              <span className="num text-[10px] text-[var(--muted-foreground)]">
                {quote ? `spread ${quote.spread.toFixed(2)}` : "spread —"}
              </span>
            </div>
            <div className="hidden text-right sm:block">
              <div className="label mb-1">UTC</div>
              <div className="num text-[12px] text-[var(--foreground)]">
                {fmtClockUtc(now)}
              </div>
            </div>
            <AuthControl />
            <div className="hidden lg:block">
              <NavTabs location={location} />
            </div>
          </div>
        </div>

        <div className="hidden sm:block">
          <TickerTape quote={quote} />
        </div>

        <div className="flex items-center gap-2 border-b border-[var(--hair)] px-3 py-1.5 lg:hidden">
          <NavTabs location={location} />
          <span
            className={`num ml-auto hidden text-[10px] sm:inline ${signedClass(quote?.change ?? 0)}`}
          >
            {quote
              ? `H ${fmtPrice(quote.high)} · L ${fmtPrice(quote.low)}`
              : "—"}
          </span>
        </div>
      </header>

      <main
        id="main"
        tabIndex={-1}
        className="flex-1 px-3 py-3 pb-24 sm:px-5 lg:pb-5"
      >
        {children}
      </main>

      <footer className="hidden items-center justify-between border-t border-[var(--hair)] px-5 py-2 lg:flex">
        <span className="num text-[10px] text-[var(--muted-foreground)]">
          Data: gold-api.com (spot) · Binance PAXG/USDT (tick &amp; candle,
          diskalakan ke spot) · akun simulasi
        </span>
        <span className="num text-[10px] text-[var(--muted-foreground)]">
          {quote ? `${quote.sources.spot} / ${quote.sources.ticks}` : "feed —"}{" "}
          · kontrak 100 oz · leverage 1:100
        </span>
      </footer>

      <nav
        aria-label="Navigasi utama"
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-[var(--hair)] bg-[rgba(8,9,10,0.96)] pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        {NAV.map(item => {
          const active =
            item.href === "/"
              ? location === "/"
              : location.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`relative flex flex-1 flex-col items-center gap-1 py-2.5 ${
                active
                  ? "text-[var(--amber)]"
                  : "text-[var(--muted-foreground)]"
              }`}
            >
              <span className="num text-[9px] opacity-60">{item.code}</span>
              <span
                className="label"
                style={{ color: active ? "var(--amber)" : undefined }}
              >
                {item.label}
              </span>
              {active && (
                <span className="absolute top-0 h-px w-10 bg-[var(--amber)]" />
              )}
            </Link>
          );
        })}
        <div className="flex flex-1 flex-col items-center justify-center gap-1 border-l border-[var(--hair)]">
          <span className="num text-[9px] text-[var(--muted-foreground)]">
            {fmtPrice(quote?.price)}
          </span>
          <span
            className={`num text-[10px] ${signedClass(quote?.changePct ?? 0)}`}
          >
            {fmtPct(quote?.changePct ?? 0)}
          </span>
        </div>
      </nav>
    </div>
  );
}
