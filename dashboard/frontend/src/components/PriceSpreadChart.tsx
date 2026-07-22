import { useMemo } from 'react'
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { L1Point, TradeRow } from '../api/client'

const fmtTime = (t: number) => (t >= 1_000_000 ? `${(t / 1_000_000).toFixed(1)}M` : t >= 1000 ? `${Math.round(t / 1000)}k` : `${t}`)

function TriangleDot(props: { cx?: number; cy?: number; fill?: string; up: boolean }) {
  const { cx, cy, fill, up } = props
  if (cx == null || cy == null) return null
  const s = 4
  const points = up
    ? `${cx},${cy - s} ${cx - s},${cy + s} ${cx + s},${cy + s}`
    : `${cx},${cy + s} ${cx - s},${cy - s} ${cx + s},${cy - s}`
  return <polygon points={points} fill={fill} stroke="var(--surface-1)" strokeWidth={1} />
}

export default function PriceSpreadChart({ l1, trades }: { l1: L1Point[]; trades: TradeRow[] }) {
  const priceData = useMemo(
    () =>
      l1.map((p) => ({
        ...p,
        band: p.bid != null && p.ask != null ? [p.bid, p.ask] : undefined,
      })),
    [l1],
  )
  // Cap overlay markers: thousands of SVG polygons make the page crawl, and the
  // full tape is in the table below anyway.
  const MAX_MARKERS = 400
  const downsample = (rows: TradeRow[]) => {
    if (rows.length <= MAX_MARKERS) return rows
    const stride = rows.length / MAX_MARKERS
    return Array.from({ length: MAX_MARKERS }, (_, i) => rows[Math.floor(i * stride)])
  }
  const buys = useMemo(() => downsample(trades.filter((t) => t.direction === 'BUY')), [trades])
  const sells = useMemo(() => downsample(trades.filter((t) => t.direction === 'SELL')), [trades])

  return (
    <section className="panel">
      <h2>Price &amp; spread</h2>
      <p className="subtitle">
        Best bid / best ask from the exchange's L1 feed, with executed trades overlaid. The lower
        chart shows the quoted spread on its own scale.
      </p>
      <div className="legend">
        <span className="item"><span className="swatch" style={{ background: 'var(--bid)' }} /> best bid</span>
        <span className="item"><span className="swatch" style={{ background: 'var(--ask)' }} /> best ask</span>
        <span className="item"><span className="swatch" style={{ background: 'var(--mid)' }} /> mid</span>
        <span className="item">▲ buy trade&ensp;▼ sell trade</span>
      </div>
      <ResponsiveContainer width="100%" height={320}>
        <ComposedChart data={priceData} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
          <CartesianGrid stroke="var(--grid)" vertical={false} />
          <XAxis
            dataKey="t"
            type="number"
            domain={['dataMin', 'dataMax']}
            tickFormatter={fmtTime}
            stroke="var(--baseline)"
            tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
          />
          <YAxis
            domain={['auto', 'auto']}
            stroke="var(--baseline)"
            tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
            tickFormatter={(v: number) => v.toFixed(2)}
            width={58}
          />
          <Tooltip
            isAnimationActive={false}
            contentStyle={{
              background: 'var(--surface-1)',
              border: '1px solid var(--border)',
              borderRadius: 8,
              fontSize: 12,
              color: 'var(--text-primary)',
            }}
            labelFormatter={(t) => `t = ${Number(t).toLocaleString()}`}
            formatter={(value: unknown, name: string) => {
              if (name === 'band' || value == null) return [null as unknown as string, null as unknown as string]
              return [Number(value).toFixed(2), name]
            }}
          />
          <Area dataKey="band" stroke="none" fill="var(--mid)" fillOpacity={0.08} isAnimationActive={false} connectNulls />
          <Line dataKey="bid" name="bid" stroke="var(--bid)" strokeWidth={1.6} dot={false} isAnimationActive={false} connectNulls />
          <Line dataKey="ask" name="ask" stroke="var(--ask)" strokeWidth={1.6} dot={false} isAnimationActive={false} connectNulls />
          <Line dataKey="mid" name="mid" stroke="var(--mid)" strokeWidth={1.2} strokeDasharray="5 4" dot={false} isAnimationActive={false} connectNulls />
          <Scatter data={buys} dataKey="price" name="buy trade" fill="var(--bid)" isAnimationActive={false} shape={(p: any) => <TriangleDot {...p} up />} />
          <Scatter data={sells} dataKey="price" name="sell trade" fill="var(--ask)" isAnimationActive={false} shape={(p: any) => <TriangleDot {...p} up={false} />} />
        </ComposedChart>
      </ResponsiveContainer>

      <ResponsiveContainer width="100%" height={110}>
        <ComposedChart data={priceData} margin={{ top: 4, right: 16, bottom: 4, left: 0 }}>
          <CartesianGrid stroke="var(--grid)" vertical={false} />
          <XAxis
            dataKey="t"
            type="number"
            domain={['dataMin', 'dataMax']}
            tickFormatter={fmtTime}
            stroke="var(--baseline)"
            tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
          />
          <YAxis
            stroke="var(--baseline)"
            tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
            tickFormatter={(v: number) => v.toFixed(2)}
            width={58}
          />
          <Tooltip
            isAnimationActive={false}
            contentStyle={{
              background: 'var(--surface-1)',
              border: '1px solid var(--border)',
              borderRadius: 8,
              fontSize: 12,
              color: 'var(--text-primary)',
            }}
            labelFormatter={(t) => `t = ${Number(t).toLocaleString()}`}
            formatter={(value: unknown) => [Number(value).toFixed(2), 'spread']}
          />
          <Area dataKey="spread" name="spread" stroke="var(--mid)" strokeWidth={1.4} fill="var(--mid)" fillOpacity={0.15} isAnimationActive={false} connectNulls />
        </ComposedChart>
      </ResponsiveContainer>
    </section>
  )
}
