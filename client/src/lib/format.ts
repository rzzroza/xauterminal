export const priceFmt = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const intFmt = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 0,
});

export function fmtPrice(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return priceFmt.format(n);
}

export function fmtSigned(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const s = n.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return n > 0 ? `+${s}` : s;
}

export function fmtMoney(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const sign = n < 0 ? "-" : "";
  return `${sign}$${Math.abs(n).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

export function fmtPct(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return `${n > 0 ? "+" : ""}${n.toFixed(digits)}%`;
}

export function fmtLots(n: number): string {
  return n.toFixed(2);
}

/** All terminal timestamps are UTC so the chart axis, logs and header clock agree. */
export function fmtTime(t: number, withDate = false): string {
  const d = new Date(t);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  const ss = String(d.getUTCSeconds()).padStart(2, "0");
  if (!withDate) return `${hh}:${mm}:${ss}`;
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")} ${hh}:${mm}`;
}

export function fmtClockUtc(t: number): string {
  const d = new Date(t);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}:${String(
    d.getUTCSeconds()
  ).padStart(2, "0")}`;
}

export function toneFor(n: number): "up" | "down" | "flat" {
  if (n > 0.0000001) return "up";
  if (n < -0.0000001) return "down";
  return "flat";
}

export function signedClass(n: number): string {
  const tone = toneFor(n);
  if (tone === "up") return "text-[var(--up)]";
  if (tone === "down") return "text-[var(--down)]";
  return "text-[var(--muted-foreground)]";
}
