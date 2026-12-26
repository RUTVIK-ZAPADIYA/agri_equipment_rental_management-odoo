import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { periodLabel } from '../../utils/period';
const tick = { fontSize: 12, fill: 'var(--muted)' };
function Tip({ active, payload, label, format }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tip">
      <strong>{periodLabel(label)}</strong>
      {payload
        .filter((p) => p.value || payload.length === 1)
        .map((p) => (
          <p key={p.dataKey}>
            <i style={{ background: p.color }} />
            {p.name}
            <b>{format(p.value)}</b>
          </p>
        ))}
    </div>
  );
}
/** Bars over time. More than one series is stacked and gets a legend. */
export function TimeBars({
  data,
  series,
  format,
  axis = format,
  height = 250,
}) {
  return (
    <div
      className="chart"
      role="img"
      aria-label={`${series.map((s) => s.label).join(', ')} by period. Use the table view for exact values.`}
    >
      {/* Wait for the sidebar to finish moving instead of redrawing each frame. */}
      <ResponsiveContainer width="100%" height={height} debounce={120}>
        <BarChart
          data={data}
          margin={{ left: 0, right: 8, top: 12, bottom: 0 }}
        >
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis
            dataKey="period"
            tickFormatter={periodLabel}
            axisLine={{ stroke: 'var(--line-strong)' }}
            tickLine={false}
            tick={tick}
            minTickGap={18}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={tick}
            tickFormatter={axis}
            width={58}
            allowDecimals={false}
          />
          <Tooltip
            cursor={{ fill: 'var(--chart-soft)' }}
            content={<Tip format={format} />}
          />
          {series.length > 1 && (
            <Legend
              iconType="circle"
              iconSize={8}
              wrapperStyle={{ fontSize: 13, color: 'var(--ink-2)' }}
            />
          )}
          {series.map((s, i) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={s.label}
              fill={s.color || `var(--chart-${i + 1})`}
              stackId={series.length > 1 ? 'all' : undefined}
              stroke={series.length > 1 ? 'var(--surface)' : undefined}
              strokeWidth={series.length > 1 ? 2 : 0}
              maxBarSize={34}
              radius={series.length > 1 ? 2 : [4, 4, 0, 0]}
              animationDuration={550}
              animationEasing="ease-out"
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
