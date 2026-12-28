import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { getCurrencySymbol } from "@/lib/currency";

interface PriceHistoryChartProps {
  data: ReadonlyArray<{ id: string; price: string; createdAt: string }>;
  currency?: string;
}

interface PricePoint {
  time: number;
  price: number;
}

const formatDay = (time: number, withYear = false) =>
  new Date(time).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: withYear ? "numeric" : undefined,
  });

export default function PriceHistoryChart({ data, currency = "INR" }: PriceHistoryChartProps) {
  const points: PricePoint[] = data
    .map((item) => ({ time: Date.parse(item.createdAt), price: Number.parseFloat(item.price) }))
    .filter((point) => Number.isFinite(point.time) && Number.isFinite(point.price))
    .sort((a, b) => a.time - b.time);

  if (points.length === 0) return null;

  const formatPrice = (value: number) =>
    `${getCurrencySymbol(currency)}${value.toLocaleString(currency === "INR" ? "en-IN" : "en-US", { maximumFractionDigits: 2 })}`;

  const prices = points.map((point) => point.price);
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const first = points[0];
  const last = points[points.length - 1];
  const pad = (high - low) * 0.15 || high * 0.1 || 1;
  const stats = [
    ["Latest", last.price],
    ["Lowest", low],
    ["Highest", high],
  ] as const;

  return (
    <div className="price-history">
      <dl className="price-stats">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{formatPrice(value)}</dd>
          </div>
        ))}
      </dl>

      {last.time > first.time ? (
        <>
          <div className="mt-5 h-52" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={points} accessibilityLayer={false} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis
                  dataKey="time"
                  type="number"
                  scale="time"
                  domain={["dataMin", "dataMax"]}
                  tickCount={4}
                  minTickGap={32}
                  tickFormatter={(time: number) => formatDay(time)}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                />
                <YAxis
                  domain={[Math.max(0, low - pad), high + pad]}
                  tickCount={4}
                  tickFormatter={(value: number) => formatPrice(Math.round(value))}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                  tickLine={false}
                  axisLine={false}
                  width={64}
                />
                <Tooltip
                  isAnimationActive={false}
                  cursor={{ stroke: "var(--muted-foreground)", strokeWidth: 1 }}
                  content={({ active, payload }) => {
                    const point = payload?.[0]?.payload as PricePoint | undefined;
                    if (!active || !point) return null;
                    return (
                      <div className="page-panel rounded-xl px-3 py-2">
                        <p className="text-sm font-semibold tabular-nums">{formatPrice(point.price)}</p>
                        <p className="text-xs text-muted-foreground">{formatDay(point.time, true)}</p>
                      </div>
                    );
                  }}
                />
                {/* A price holds until the next check, so the line steps. */}
                <Area
                  type="stepAfter"
                  dataKey="price"
                  baseValue="dataMin"
                  stroke="var(--chart-line)"
                  strokeWidth={2}
                  fill="var(--chart-line)"
                  fillOpacity={0.1}
                  dot={points.length <= 12 ? { r: 4, fill: "var(--chart-line)", fillOpacity: 1, stroke: "var(--card)", strokeWidth: 2 } : false}
                  activeDot={{ r: 5, fill: "var(--chart-line)", stroke: "var(--card)", strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <table className="sr-only">
            <caption>Price history</caption>
            <thead><tr><th scope="col">Date</th><th scope="col">Price</th></tr></thead>
            <tbody>
              {points.map((point) => (
                <tr key={point.time}><td>{formatDay(point.time, true)}</td><td>{formatPrice(point.price)}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}
    </div>
  );
}
