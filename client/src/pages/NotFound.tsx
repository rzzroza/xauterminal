import { useEffect } from "react";
import { Link } from "wouter";
import { AlertCircle } from "lucide-react";
import TerminalShell from "@/components/TerminalShell";

const NOT_FOUND_PATH = "/404";

export default function NotFound() {
  useEffect(() => {
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex";
    document.head.appendChild(robots);

    // Full-page navigation: a client-side route change sends no request, so no 404 status.
    if (window.location.pathname.replace(/\/$/, "") !== NOT_FOUND_PATH) {
      window.location.replace(NOT_FOUND_PATH);
    }

    return () => robots.remove();
  }, []);

  return (
    <TerminalShell>
      <div className="flex min-h-[60vh] items-center justify-center px-2">
        <div className="w-full max-w-md border border-[var(--hair)] bg-[var(--panel)] p-8 text-center">
          <AlertCircle
            aria-hidden="true"
            className="mx-auto mb-4 text-[var(--down)]"
            size={32}
          />
          <div className="num text-[40px] leading-none text-[var(--foreground)]">
            404
          </div>
          <h1 className="label mt-3 text-[var(--foreground)]">
            Halaman tidak ditemukan
          </h1>
          <p className="mt-3 text-[12px] leading-relaxed text-[var(--muted-foreground)]">
            Halaman ini tidak ada atau sudah dipindahkan. Kembali ke dashboard
            untuk memantau feed dan modul trading.
          </p>
          <Link
            href="/"
            className="btn-amber mt-6 inline-flex w-full items-center justify-center py-2.5"
          >
            Kembali ke dashboard
          </Link>
        </div>
      </div>
    </TerminalShell>
  );
}
