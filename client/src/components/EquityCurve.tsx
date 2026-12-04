import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { fmtMoney, fmtTime } from "@/lib/format";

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
          <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
          <XAxis
            dataKey="t"
            tickFormatter={(v: number) =>
              times ? fmtTime(v, true) : String(v)
            }
            stroke="rgba(255,255,255,0.18)"
            tick={{ fill: "#8A8F94", fontSize: 9, fontFamily: "IBM Plex Mono" }}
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
            stroke="rgba(255,255,255,0.18)"
            tick={{ fill: "#8A8F94", fontSize: 9, fontFamily: "IBM Plex Mono" }}
            axisLine={false}
            tickLine={false}
          />
          <ReferenceLine
            y={initial}
            stroke="rgba(255,255,255,0.25)"
            strokeDasharray="3 3"
          />
          <Tooltip
            contentStyle={{
              background: "#0C0E0F",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 2,
              fontFamily: "IBM Plex Mono",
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
