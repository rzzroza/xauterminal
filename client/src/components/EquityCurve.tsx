import {
  Area as RechartsArea,
  AreaChart,
  CartesianGrid,
  ReferenceLine as RechartsReferenceLine,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis as RechartsXAxis,
  YAxis as RechartsYAxis,
} from "recharts";
import type { ComponentType } from "react";
import { fmtMoney, fmtTime } from "@/lib/format";

// recharts v2's typings for these four components predate the React 19 JSX
// types and fail `tsc` (TS2786) even though the components render correctly.
// Alias them as plain components locally; runtime behavior is unchanged.
type RechartsComponent = ComponentType<any>;
const Area = RechartsArea as unknown as RechartsComponent;
const ReferenceLine = RechartsReferenceLine as unknown as RechartsComponent;
const Tooltip = RechartsTooltip as unknown as RechartsComponent;
const XAxis = RechartsXAxis as unknown as RechartsComponent;
const YAxis = RechartsYAxis as unknown as RechartsComponent;

type Point = { i: number; t: number; eq: number };

export default function EquityCurve({
  equity,
  initial,
  times,
  height = 168,
}: {
  equity: number[];
  initial: number;
  times?: number[];
  height?: number;
}) {
  const step = Math.max(1, Math.floor(equity.length / 220));
  const data: Point[] = [];
  for (let i = 0; i < equity.length; i += step) {
    data.push({ i, t: times?.[i] ?? i, eq: equity[i] });
  }
  if (equity.length && data[data.length - 1]?.i !== equity.length - 1) {
    const last = equity.length - 1;
    data.push({ i: last, t: times?.[last] ?? last, eq: equity[last] });
  }
  const up = equity.length ? equity[equity.length - 1] >= initial : true;
  const color = up ? "var(--up)" : "var(--down)";

  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
        >
          <defs>
            <linearGradient id="eqFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.28} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
          <XAxis
            dataKey="t"
            tickFormatter={(v: number) =>
              times ? fmtTime(v, true) : String(v)
            }
            stroke="var(--chart-grid-strong)"
            tick={{ fill: "var(--chart-text)", fontSize: 9, fontFamily: "Space Mono" }}
            minTickGap={48}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            domain={["auto", "auto"]}
            width={56}
            tickFormatter={(v: number) =>
              `$${Math.round(v).toLocaleString("en-US")}`
            }
            stroke="var(--chart-grid-strong)"
            tick={{ fill: "var(--chart-text)", fontSize: 9, fontFamily: "Space Mono" }}
            axisLine={false}
            tickLine={false}
          />
          <ReferenceLine
            y={initial}
            stroke="var(--chart-grid-strong)"
            strokeDasharray="3 3"
          />
          <Tooltip
            contentStyle={{
              background: "var(--panel)",
              border: "1px solid var(--hair-strong)",
              borderRadius: 0,
              color: "var(--foreground)",
              fontFamily: "var(--font-mono)",
              fontSize: 11,
            }}
            labelFormatter={(v: number) =>
              times ? fmtTime(v, true) : `bar ${v}`
            }
            formatter={(v: number) => [fmtMoney(v), "Equity"]}
          />
          <Area
            type="monotone"
            dataKey="eq"
            stroke={color}
            strokeWidth={1.4}
            fill="url(#eqFill)"
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
