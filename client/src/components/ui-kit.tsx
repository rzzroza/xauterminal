import type { ReactNode } from "react";

export function Panel({
  title,
  meta,
  action,
  children,
  className = "",
  bodyClassName = "",
  bracket = false,
}: {
  title?: string;
  meta?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  bracket?: boolean;
}) {
  return (
    <section
      className={`panel relative min-w-0 ${bracket ? "corner-bracket" : ""} ${className}`}
    >
      {title && (
        <header className="panel-head flex-wrap">
          <div className="flex min-w-0 items-baseline gap-2">
            <h2 className="label text-[var(--foreground)]">{title}</h2>
            {meta && (
              <span className="num truncate text-[10px] text-[var(--muted-foreground)]">
                {meta}
              </span>
            )}
          </div>
          {action}
        </header>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

export function StatCell({
  label,
  value,
  tone = "default",
  hint,
  className = "",
}: {
  label: string;
  value: ReactNode;
  tone?: "default" | "up" | "down" | "amber" | "muted";
  hint?: ReactNode;
  className?: string;
}) {
  const toneClass =
    tone === "up"
      ? "text-[var(--up)]"
      : tone === "down"
        ? "text-[var(--down)]"
        : tone === "amber"
          ? "text-[var(--amber)]"
          : tone === "muted"
            ? "text-[var(--muted-foreground)]"
            : "text-[var(--foreground)]";
  return (
    <div className={`min-w-0 px-3 py-2 ${className}`}>
      <div className="label mb-1.5 truncate">{label}</div>
      <div className={`num truncate text-[15px] leading-none ${toneClass}`}>
        {value}
      </div>
      {hint && (
        <div className="num mt-1 truncate text-[10px] text-[var(--muted-foreground)]">
          {hint}
        </div>
      )}
    </div>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  size = "sm",
  className = "",
}: {
  options: { value: T; label: string; hint?: string }[];
  value: T;
  onChange: (v: T) => void;
  size?: "sm" | "md";
  className?: string;
}) {
  return (
    <div
      className={`inline-flex flex-wrap items-stretch border border-[var(--hair)] ${className}`}
    >
      {options.map(o => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            aria-pressed={active}
            className={`num inline-flex min-w-11 items-center justify-center transition-colors ${size === "sm" ? "min-h-11 px-2.5 py-1 text-[11px]" : "min-h-11 px-3 py-1.5 text-[12px]"} ${
              active
                ? "bg-[var(--mustard)] font-semibold text-[var(--ink)]"
                : "text-[var(--muted-foreground)] hover:bg-[var(--panel-2)] hover:text-[var(--foreground)]"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="group inline-flex min-h-11 min-w-11 items-center gap-2"
    >
      <span
        className={`relative h-[14px] w-[26px] border transition-colors ${
          checked
            ? "border-[var(--amber)] bg-[var(--amber-soft)]"
            : "border-[var(--hair-strong)] bg-transparent"
        }`}
      >
        <span
          className={`absolute top-[2px] h-[8px] w-[8px] transition-all ${
            checked
              ? "left-[14px] bg-[var(--amber)]"
              : "left-[2px] bg-[var(--muted-foreground)]"
          }`}
        />
      </span>
      <span className={`label ${checked ? "text-[var(--foreground)]" : ""}`}>
        {label}
      </span>
    </button>
  );
}

export function StatusPill({
  tone,
  children,
}: {
  tone: "live" | "warn" | "dead";
  children: ReactNode;
}) {
  const color =
    tone === "live"
      ? "var(--up)"
      : tone === "warn"
        ? "var(--amber)"
        : "var(--down)";
  return (
    <span className="inline-flex items-center gap-1.5 border border-[var(--hair)] px-2 py-1">
      <span
        className={`h-1.5 w-1.5 rounded-full ${tone === "live" ? "live-dot" : ""}`}
        style={{ background: color }}
      />
      <span className="label" style={{ color }}>
        {children}
      </span>
    </span>
  );
}

export function EmptyRow({
  colSpan,
  children,
}: {
  colSpan: number;
  children: ReactNode;
}) {
  return (
    <tr>
      <td
        colSpan={colSpan}
        className="px-3 py-6 text-center text-[12px] text-[var(--muted-foreground)]"
      >
        {children}
      </td>
    </tr>
  );
}
