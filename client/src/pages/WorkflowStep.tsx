import { useEffect } from "react";
import { Link, useParams } from "wouter";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import TerminalShell from "@/components/TerminalShell";
import { Panel } from "@/components/ui-kit";
import {
  WORKFLOW_STEPS,
  workflowHref,
  workflowStepBySlug,
} from "@/lib/workflow";

export default function WorkflowStep() {
  const params = useParams<{ step?: string }>();
  const current = workflowStepBySlug(params.step);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [current?.step]);

  if (!current) {
    return (
      <TerminalShell>
        <div className="mx-auto w-full max-w-4xl">
          <Panel title="Langkah tidak ditemukan" meta="alur kerja trading">
            <div className="flex flex-col items-start gap-3 p-4">
              <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">
                Langkah alur kerja yang kamu buka tidak tersedia. Kembali ke
                dashboard untuk memilih langkah 01–05.
              </p>
              <Link
                href="/"
                className="btn-amber inline-flex min-h-11 items-center px-4"
              >
                Kembali ke dashboard
              </Link>
            </div>
          </Panel>
        </div>
      </TerminalShell>
    );
  }

  const index = WORKFLOW_STEPS.indexOf(current);
  const prev = index > 0 ? WORKFLOW_STEPS[index - 1] : null;
  const next =
    index < WORKFLOW_STEPS.length - 1 ? WORKFLOW_STEPS[index + 1] : null;

  const navCardClass =
    "group block min-w-0 border-2 border-[var(--hair-strong)] bg-[var(--panel)] p-3 transition-colors hover:bg-[var(--amber-soft)] focus-visible:bg-[var(--amber-soft)]";

  return (
    <TerminalShell>
      <div className="mx-auto w-full max-w-4xl">
        <Link
          href="/"
          className="label inline-flex min-h-11 items-center gap-1.5 text-[var(--amber)]"
        >
          <ArrowLeft aria-hidden="true" size={14} />
          Dashboard
        </Link>

        <div className="label mb-2 text-[var(--amber)]">
          ALUR KERJA TRADING · LANGKAH 0{current.step} DARI 05
        </div>
        <h1 className="display text-2xl leading-tight text-[var(--foreground)]">
          {current.step} · {current.title}
        </h1>
        <p className="mt-1.5 text-sm text-[var(--muted-foreground)]">
          {current.subtitle}
        </p>

        <nav
          aria-label="Langkah alur kerja trading"
          className="mt-4 grid grid-cols-5 gap-px border border-[var(--hair)] bg-[var(--hair)]"
        >
          {WORKFLOW_STEPS.map(s => {
            const active = s.slug === current.slug;
            return (
              <Link
                key={s.slug}
                href={workflowHref(s)}
                aria-current={active ? "step" : undefined}
                className={`num flex min-h-11 items-center justify-center px-1 text-center text-[10px] leading-tight transition-colors ${
                  active
                    ? "bg-[var(--amber)] font-bold text-[var(--panel)]"
                    : "bg-[var(--panel)] text-[var(--muted-foreground)] hover:bg-[var(--amber-soft)] hover:text-[var(--foreground)]"
                }`}
              >
                0{s.step} {s.shortLabel}
              </Link>
            );
          })}
        </nav>

        <Panel
          title={current.title}
          meta={`diagram langkah 0${current.step}`}
          className="mt-3"
        >
          <div className="p-2 sm:p-3">
            <img
              src={current.src}
              alt={current.alt}
              width="1280"
              height="720"
              className="h-auto w-full border border-[var(--hair)] bg-[var(--panel-3)]"
            />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-[var(--muted-foreground)]">
                Diagram alur langkah 0{current.step} dari 05.
              </span>
              <a
                href={current.src}
                target="_blank"
                rel="noreferrer"
                className="label inline-flex min-h-11 items-center text-[var(--amber)] underline-offset-2 hover:underline"
              >
                Buka ukuran penuh ↗
              </a>
            </div>
          </div>
        </Panel>

        <div className="mt-3 grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,320px)]">
          <Panel title="Penjelasan" meta="singkatnya">
            <div className="space-y-3 p-3 text-sm leading-relaxed text-[var(--foreground)] sm:p-4">
              {current.body.map((paragraph, i) => (
                <p key={i}>{paragraph}</p>
              ))}
            </div>
          </Panel>

          <Panel title="Yang perlu dicek" meta="checklist">
            <ul className="divide-y divide-[var(--hair)]">
              {current.checks.map(check => (
                <li
                  key={check}
                  className="flex items-start gap-2 px-3 py-2.5 text-xs leading-relaxed text-[var(--foreground)]"
                >
                  <Check
                    aria-hidden="true"
                    size={15}
                    className="mt-0.5 shrink-0 text-[var(--amber)]"
                  />
                  {check}
                </li>
              ))}
            </ul>
          </Panel>
        </div>

        <div className="mt-3">
          <Link
            href={current.cta.href}
            className="btn-amber inline-flex min-h-11 w-full items-center justify-center gap-2 px-4 sm:w-auto"
          >
            {current.cta.label}
            <ArrowRight aria-hidden="true" size={15} />
          </Link>
        </div>

        <nav
          aria-label="Navigasi antar langkah"
          className="mt-3 grid gap-3 sm:grid-cols-2"
        >
          {prev ? (
            <Link href={workflowHref(prev)} className={navCardClass}>
              <span className="label flex items-center gap-1.5 text-[var(--muted-foreground)]">
                <ArrowLeft aria-hidden="true" size={13} />
                Sebelumnya · 0{prev.step}
              </span>
              <span className="mt-1.5 block text-sm font-bold text-[var(--foreground)]">
                {prev.title}
              </span>
              <span className="mt-0.5 block truncate text-[11px] text-[var(--muted-foreground)]">
                {prev.subtitle}
              </span>
            </Link>
          ) : (
            <div className="min-w-0 border-2 border-[var(--hair)] bg-[var(--panel)] p-3 opacity-70">
              <span className="label text-[var(--muted-foreground)]">
                Langkah pertama · 01
              </span>
              <span className="mt-1.5 block text-sm font-bold text-[var(--foreground)]">
                {current.title}
              </span>
              <span className="mt-0.5 block truncate text-[11px] text-[var(--muted-foreground)]">
                {current.subtitle}
              </span>
            </div>
          )}

          {next ? (
            <Link
              href={workflowHref(next)}
              className={`${navCardClass} text-right`}
            >
              <span className="label flex items-center justify-end gap-1.5 text-[var(--muted-foreground)]">
                Berikutnya · 0{next.step}
                <ArrowRight aria-hidden="true" size={13} />
              </span>
              <span className="mt-1.5 block text-sm font-bold text-[var(--foreground)]">
                {next.title}
              </span>
              <span className="mt-0.5 block truncate text-[11px] text-[var(--muted-foreground)]">
                {next.subtitle}
              </span>
            </Link>
          ) : (
            <Link href="/" className={`${navCardClass} text-right`}>
              <span className="label flex items-center justify-end gap-1.5 text-[var(--muted-foreground)]">
                Selesai · ke dashboard
                <ArrowRight aria-hidden="true" size={13} />
              </span>
              <span className="mt-1.5 block text-sm font-bold text-[var(--foreground)]">
                Mulai dari market feed lagi
              </span>
              <span className="mt-0.5 block truncate text-[11px] text-[var(--muted-foreground)]">
                Kembali ke ringkasan dashboard
              </span>
            </Link>
          )}
        </nav>
      </div>
    </TerminalShell>
  );
}
