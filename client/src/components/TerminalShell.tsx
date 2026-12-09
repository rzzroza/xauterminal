import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useQuote } from "@/hooks/useMarket";
import {
  fmtClockUtc,
  fmtPct,
  fmtPrice,
  fmtSigned,
  signedClass,
} from "@/lib/format";
import { StatusPill } from "./ui-kit";
import { useAuth } from "@/_core/hooks/useAuth";
import { useTheme } from "@/contexts/ThemeContext";

function Wordmark() {
  return (
    <Link href="/" className="group flex items-center gap-3">
      <span className="relative flex h-11 w-11 items-center justify-center bg-[var(--mustard)]">
        <span className="num text-[18px] font-semibold text-[var(--ink)]">
          X
        </span>
      </span>
      <span className="wordmark-display text-[var(--foreground)]">
        XAU<span className="text-[var(--amber)]">//</span>TERM
      </span>
    </Link>
  );
}

function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  return (
    <button
      type="button"
      className="h-10 w-10 rounded-full flex items-center justify-center bg-[var(--panel)] border-2 border-[var(--hair-strong)] transition-colors hover:bg-[var(--panel-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--amber)]"
      onClick={toggleTheme}
      aria-label="Toggle theme"
      title="Toggle mode gelap/terang"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        className="h-5 w-5"
        viewBox="0 0 24 24"
        fill="currentColor"
        stroke="none"
      >
        <path
          d="M20 21l-4-4a5 5 0 0 0-7.07-7.07L12 14.93l-4.55-4.55a5 5 0 0 0-7.07 7.07l4.29 4.29-4.29 4.29a5 5 0 1 0 7.07 7.07l4.55-4.55L20 21zM5 17h14v2H5v-2zm3-5h6v2H8v-2zm3-5h2v2h-2v-2z"
        />
      </svg>
    </button>
  );
}

const NAV = [
  { href: "/", label: "Overview" },
  { href: "/live", label: "Auto-trade" },
  { href: "/backtest", label: "Backtest" },
];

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
  const strip = items;
  return (
    <div
      role="region"
      aria-label="Data pasar XAU/USD"
      tabIndex={0}
      className="marquee-wrap relative overflow-x-auto border-y border-[var(--hair)] bg-[var(--panel)]"
    >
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
  const { user, isAuthenticated, loading, logout, refresh } = useAuth();
  const { quote } = useQuote();
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Force auth state sync on mount to avoid stale state after window refresh
  useEffect(() => {
    void refresh?.();
  }, []);

  const stale = quote ? now - quote.updatedAt > 15_000 : false;

  return (
    <div className="flex min-h-full flex-col">
      <a href="#main" className="skip-link">
        Lewati ke konten
      </a>
      <header className="sticky top-0 z-30 border-b border-[var(--hair)] bg-[var(--panel)]">
        <div className="flex items-center gap-3 px-3 py-2 sm:gap-x-4 sm:px-5">
          <div className="flex shrink-0 items-center gap-3">
            <Wordmark />
            <span className="hidden h-4 w-px bg-[var(--hair-strong)] sm:block" />
            <span className="hidden text-[10px] text-[var(--muted-foreground)] sm:block">
              XAU/USD · emas spot · kontrak 100 oz
            </span>
          </div>
          <ThemeToggle />

          <div className="flex min-w-0 items-end gap-2 sm:gap-3">
            <div>
              <div className="label mb-1 hidden sm:block">XAU/USD</div>
              <div className="num text-[17px] font-medium leading-none tracking-tight sm:text-[26px]">
                {quote ? fmtPrice(quote.price) : "-"}
              </div>
            </div>
            <div className="pb-0.5">
              <div
                className={`num text-[10px] sm:text-[11px] ${signedClass(quote?.changePct ?? 0)}`}
              >
                {quote ? fmtPct(quote.changePct) : "-"}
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
                  ? "Feed mati"
                  : stale
                    ? `Feed usang ${Math.round((now - quote.updatedAt) / 1000)} yang lalu`
                    : quote.source === "live"
                      ? "Feed aktif"
                      : "Feed tidak stabil"}
              </StatusPill>
              <span className="num text-[10px] text-[var(--muted-foreground)]">
                {quote ? `spread ${quote.spread.toFixed(2)}` : "spread -"}
              </span>
            </div>
            <div className="hidden text-right sm:block">
              <div className="label mb-1">UTC</div>
              <div className="num text-[12px] text-[var(--foreground)]">
                {fmtClockUtc(now)}
              </div>
            </div>
            {loading ? (
              <span
                className="hidden text-[10px] text-[var(--muted-foreground)] sm:block"
                aria-live="polite"
              >
                Memeriksa akun…
              </span>
            ) : isAuthenticated ? (
              <button
                type="button"
                onClick={() => void logout()}
                className="btn-ghost min-h-11 px-2.5 text-[10px] sm:px-3"
                aria-label={`Keluar dari akun ${user?.username ?? user?.name ?? "pengguna"}`}
              >
                Keluar
              </button>
            ) : (
              <Link
                href="/login"
                className="btn-ghost flex min-h-11 items-center px-2.5 text-[10px] sm:px-3"
              >
                Masuk
              </Link>
            )}
          </div>
        </div>

        <div className="hidden sm:block">
          <TickerTape quote={quote} />
        </div>
      </header>

      <main
        id="main"
        tabIndex={-1}
        className="flex-1 px-3 py-3 pb-24 sm:px-5 sm:pb-24"
      >
        {children}
      </main>

      <footer className="hidden items-center justify-between border-t border-[var(--hair)] px-5 py-2 lg:flex">
        <span className="num text-[10px] text-[var(--muted-foreground)]">
          Market feed · harga referensi XAU/USD · mode aman
        </span>
        <span className="num text-[10px] text-[var(--muted-foreground)]">
          {quote ? "feed aktif" : "feed -"} · kontrak 100 oz · leverage 1:100
        </span>
      </footer>

      <nav
        aria-label="Navigasi utama"
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-[var(--hair)] bg-[var(--panel)] pb-[env(safe-area-inset-bottom)]"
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
              className={`relative flex min-h-12 flex-1 flex-col items-center justify-center gap-1 py-2.5 ${
                active
                  ? "text-[var(--amber)]"
                  : "text-[var(--muted-foreground)]"
              }`}
            >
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
      </nav>
    </div>
  );
}
