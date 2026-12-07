import { useEffect, useMemo, useRef, useState } from "react";
import type { Candle } from "@/lib/engine";
import { ema } from "@/lib/engine";
import { fmtPrice, fmtTime } from "@/lib/format";

export type ChartMarker = {
  index: number;
  price: number;
  kind: "entry" | "exit";
  side: "buy" | "sell";
  label?: string;
};

export type ChartPosition = {
  side: "buy" | "sell";
  entry: number;
  sl: number | null;
  tp: number | null;
};

type Props = {
  candles: Candle[];
  showEma?: boolean;
  emaFast?: number;
  emaSlow?: number;
  showVolume?: boolean;
  markers?: ChartMarker[];
  position?: ChartPosition | null;
  lastPrice?: number | null;
  height?: number;
  emptyLabel?: string;
};

function niceStep(range: number, target: number) {
  const raw = range / Math.max(1, target);
  const mag = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const norm = raw / mag;
  const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  return step * mag;
}

export default function CandleChart({
  candles,
  showEma = true,
  emaFast = 9,
  emaSlow = 21,
  showVolume = true,
  markers = [],
  position = null,
  lastPrice = null,
  height = 420,
  emptyLabel = "Menunggu data feed…",
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: height });
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(entries => {
      const rect = entries[0].contentRect;
      setSize({ w: Math.floor(rect.width), h: Math.floor(rect.height) });
    });
    ro.observe(el);
    setSize({ w: Math.floor(el.clientWidth), h: Math.floor(el.clientHeight) });
    return () => ro.disconnect();
  }, []);

  const fastSeries = useMemo(
    () =>
      showEma
        ? ema(
            candles.map(c => c.c),
            emaFast
          )
        : [],
    [candles, showEma, emaFast]
  );
  const slowSeries = useMemo(
    () =>
      showEma
        ? ema(
            candles.map(c => c.c),
            emaSlow
          )
        : [],
    [candles, showEma, emaSlow]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || size.w === 0 || size.h === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size.w * dpr;
    canvas.height = size.h * dpr;
    canvas.style.width = `${size.w}px`;
    canvas.style.height = `${size.h}px`;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const styles = getComputedStyle(canvas);
    const token = (name: string, fallback: string) =>
      styles.getPropertyValue(name).trim() || fallback;
    const C = {
      bg: token("--chart-bg", "#fdfcf9"),
      grid: token("--chart-grid", "rgba(58,58,68,0.1)"),
      gridStrong: token("--chart-grid-strong", "rgba(58,58,68,0.24)"),
      up: token("--chart-up", "#246b42"),
      down: token("--chart-down", "#b3261e"),
      amber: token("--chart-amber", "#715012"),
      mustard: token("--chart-mustard", "#c9a86a"),
      ink: token("--chart-ink", "#3a3a44"),
      text: token("--chart-text", "#625e55"),
      textStrong: token("--foreground", "#3a3a44"),
      tagInk: token("--chart-tag-ink", "#fdfcf9"),
      emaFast: token("--chart-amber", "#715012"),
      emaSlow: token("--chart-5", "#3b627a"),
    };
    ctx.clearRect(0, 0, size.w, size.h);
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, size.w, size.h);

    const padRight = 62;
    const padBottom = 22;
    const padTop = 10;
    const volH = showVolume ? Math.max(46, size.h * 0.16) : 0;
    const plotW = Math.max(1, size.w - padRight);
    const priceH = Math.max(1, size.h - padBottom - padTop - volH);
    const n = candles.length;

    if (n === 0) {
      ctx.fillStyle = C.text;
      ctx.font = "12px 'Space Mono', monospace";
      ctx.textAlign = "center";
      ctx.fillText(emptyLabel, size.w / 2, size.h / 2);
      return;
    }

    let lo = Infinity;
    let hi = -Infinity;
    let maxVol = 0;
    for (const c of candles) {
      if (c.l < lo) lo = c.l;
      if (c.h > hi) hi = c.h;
      if (c.v > maxVol) maxVol = c.v;
    }
    if (lastPrice) {
      lo = Math.min(lo, lastPrice);
      hi = Math.max(hi, lastPrice);
    }
    const pad = (hi - lo) * 0.08 || 1;
    lo -= pad;
    hi += pad;
    const span = hi - lo || 1;
    const y = (p: number) => padTop + priceH - ((p - lo) / span) * priceH;
    const step = plotW / n;
    const bodyW = Math.max(1, Math.min(14, step * 0.62));
    const x = (i: number) => (i + 0.5) * step;

    // grid + price axis
    const gridStep = niceStep(span, 5);
    const start = Math.ceil(lo / gridStep) * gridStep;
    ctx.font = "10px 'Space Mono', monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    for (let p = start; p <= hi; p += gridStep) {
      const yy = Math.round(y(p)) + 0.5;
      ctx.strokeStyle = C.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, yy);
      ctx.lineTo(plotW, yy);
      ctx.stroke();
      ctx.fillStyle = C.text;
      ctx.fillText(fmtPrice(p), plotW + 6, yy);
    }

    // time axis
    const timeStepIdx = Math.max(1, Math.round(80 / Math.max(step, 1)));
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (let i = n - 1; i >= 0; i -= timeStepIdx) {
      const xx = Math.round(x(i)) + 0.5;
      ctx.strokeStyle = C.grid;
      ctx.beginPath();
      ctx.moveTo(xx, padTop);
      ctx.lineTo(xx, padTop + priceH);
      ctx.stroke();
      ctx.fillStyle = C.text;
      ctx.fillText(fmtTime(candles[i].t, true), xx, size.h - padBottom + 5);
    }

    // volume
    if (showVolume && maxVol > 0) {
      const volTop = padTop + priceH + 8;
      const volMaxH = volH - 12;
      for (let i = 0; i < n; i++) {
        const c = candles[i];
        const h = (c.v / maxVol) * volMaxH;
        ctx.fillStyle = c.c >= c.o ? C.up : C.down;
        ctx.fillRect(x(i) - bodyW / 2, volTop + volMaxH - h, bodyW, h);
      }
      ctx.fillStyle = C.text;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText("VOL", 4, volTop);
    }

    // candles
    for (let i = 0; i < n; i++) {
      const c = candles[i];
      const up = c.c >= c.o;
      ctx.strokeStyle = up ? C.up : C.down;
      ctx.fillStyle = up ? C.up : C.down;
      ctx.lineWidth = 1;
      const cx = Math.round(x(i)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(cx, y(c.h));
      ctx.lineTo(cx, y(c.l));
      ctx.stroke();
      const yo = y(c.o);
      const yc = y(c.c);
      const top = Math.min(yo, yc);
      const bh = Math.max(1, Math.abs(yc - yo));
      ctx.fillRect(
        Math.round(x(i) - bodyW / 2),
        Math.round(top),
        Math.max(1, Math.round(bodyW)),
        Math.round(bh)
      );
    }

    // EMA overlays
    const drawLine = (series: number[], color: string, width: number) => {
      if (!series.length) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < n; i++) {
        const v = series[i];
        if (!Number.isFinite(v)) continue;
        const px = x(i);
        const py = y(v);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else ctx.lineTo(px, py);
      }
      ctx.stroke();
    };
    if (showEma) {
      drawLine(fastSeries, C.emaFast, 1.2);
      drawLine(slowSeries, C.emaSlow, 1.2);
    }

    // SL / TP bands for the live position
    if (position) {
      const lines: { p: number; color: string; label: string }[] = [];
      if (position.sl)
        lines.push({ p: position.sl, color: C.down, label: "SL" });
      if (position.tp) lines.push({ p: position.tp, color: C.up, label: "TP" });
      lines.push({ p: position.entry, color: C.amber, label: "ENTRY" });
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      for (const line of lines) {
        const yy = Math.round(y(line.p)) + 0.5;
        if (yy < padTop || yy > padTop + priceH) continue;
        ctx.strokeStyle = line.color;
        ctx.beginPath();
        ctx.moveTo(0, yy);
        ctx.lineTo(plotW, yy);
        ctx.stroke();
        ctx.fillStyle = line.color;
        ctx.textAlign = "left";
        ctx.textBaseline = "bottom";
        ctx.font = "9px 'Space Mono', monospace";
        ctx.fillText(`${line.label} ${fmtPrice(line.p)}`, 6, yy - 3);
      }
      ctx.setLineDash([]);
    }

    // entry / exit markers
    for (const m of markers) {
      if (m.index < 0 || m.index >= n) continue;
      const cx = x(m.index);
      const cy = y(m.price);
      ctx.fillStyle =
        m.kind === "entry"
          ? m.side === "buy"
            ? C.up
            : C.down
          : C.textStrong;
      ctx.beginPath();
      if (m.kind === "entry") {
        if (m.side === "buy") {
          ctx.moveTo(cx, cy + 7);
          ctx.lineTo(cx - 4.5, cy + 15);
          ctx.lineTo(cx + 4.5, cy + 15);
        } else {
          ctx.moveTo(cx, cy - 7);
          ctx.lineTo(cx - 4.5, cy - 15);
          ctx.lineTo(cx + 4.5, cy - 15);
        }
      } else {
        ctx.arc(cx, cy, 2.6, 0, Math.PI * 2);
      }
      ctx.closePath();
      ctx.fill();
    }

    // live price tag
    const lp = lastPrice ?? candles[n - 1].c;
    const lastCandle = candles[n - 1];
    const up = lastCandle.c >= lastCandle.o;
    const lpY = Math.round(y(lp)) + 0.5;
    ctx.strokeStyle = up ? C.up : C.down;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(0, lpY);
    ctx.lineTo(plotW, lpY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = up ? C.up : C.down;
    ctx.fillRect(plotW + 1, lpY - 8, padRight - 2, 16);
    ctx.fillStyle = C.tagInk;
    ctx.font = "700 10px 'Space Mono', monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(fmtPrice(lp), plotW + 6, lpY);

    // crosshair
    if (hover !== null && hover >= 0 && hover < n) {
      const cx = Math.round(x(hover)) + 0.5;
      const cy = y(candles[hover].c);
      ctx.strokeStyle = C.amber;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, padTop);
      ctx.lineTo(cx, padTop + priceH);
      ctx.moveTo(0, cy);
      ctx.lineTo(plotW, cy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = C.mustard;
      ctx.fillRect(plotW + 1, cy - 8, padRight - 2, 16);
      ctx.fillStyle = C.ink;
      ctx.font = "700 10px 'Space Mono', monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(fmtPrice(candles[hover].c), plotW + 6, cy);
    }

    // frame
    ctx.strokeStyle = C.gridStrong;
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, plotW, padTop + priceH);
  }, [
    size,
    candles,
    showEma,
    showVolume,
    fastSeries,
    slowSeries,
    markers,
    position,
    lastPrice,
    hover,
    emptyLabel,
  ]);

  const hovered =
    hover !== null && hover >= 0 && hover < candles.length
      ? candles[hover]
      : candles[candles.length - 1];

  const onMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const plotW = rect.width - 62;
    const idx = Math.floor(((e.clientX - rect.left) / plotW) * candles.length);
    setHover(idx >= 0 && idx < candles.length ? idx : null);
  };

  return (
    <div ref={wrapRef} className="relative w-full" style={{ height }}>
      <canvas
        ref={canvasRef}
        className="block h-full w-full"
        role="img"
        aria-label={
          candles.length
            ? `Grafik candlestick XAU/USD, ${candles.length} bar, harga terakhir ${fmtPrice(
                lastPrice ?? candles[candles.length - 1].c
              )}`
            : emptyLabel
        }
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
      />
      {hovered && candles.length > 0 && (
        <div className="pointer-events-none absolute left-2 top-2 flex flex-wrap items-center gap-x-3 gap-y-1 border border-[var(--hair-strong)] bg-[var(--panel)] px-2 py-1">
          <span className="label">O</span>
          <span className="num text-[11px] text-[var(--foreground)]">
            {fmtPrice(hovered.o)}
          </span>
          <span className="label">H</span>
          <span className="num text-[11px] text-[var(--up)]">
            {fmtPrice(hovered.h)}
          </span>
          <span className="label">L</span>
          <span className="num text-[11px] text-[var(--down)]">
            {fmtPrice(hovered.l)}
          </span>
          <span className="label">C</span>
          <span className="num text-[11px] text-[var(--foreground)]">
            {fmtPrice(hovered.c)}
          </span>
          <span className="num text-[10px] text-[var(--muted-foreground)]">
            {fmtTime(hovered.t, true)}
          </span>
        </div>
      )}
    </div>
  );
}
