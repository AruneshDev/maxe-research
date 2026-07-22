import { useMemo, useState } from 'react'
import { TradeRow } from '../api/client'

const DISPLAY_CAP = 1000

export default function TradeTape({ trades }: { trades: TradeRow[] }) {
  const [dirFilter, setDirFilter] = useState<'ALL' | 'BUY' | 'SELL'>('ALL')

  const rows = useMemo(() => {
    const filtered = dirFilter === 'ALL' ? trades : trades.filter((t) => t.direction === dirFilter)
    return filtered.slice(-DISPLAY_CAP).reverse() // most recent first
  }, [trades, dirFilter])

  const totalVolume = useMemo(() => trades.reduce((acc, t) => acc + t.volume, 0), [trades])

  return (
    <section className="panel">
      <h2>Trade tape</h2>
      <p className="subtitle">
        Every execution reported by the exchange — {trades.length.toLocaleString()} trades,{' '}
        {totalVolume.toLocaleString()} units traded.
        {rows.length < trades.length && ` Showing the most recent ${rows.length.toLocaleString()}.`}
      </p>
      <div className="controls-row" style={{ marginBottom: 10 }}>
        {(['ALL', 'BUY', 'SELL'] as const).map((d) => (
          <button
            key={d}
            className="ghost"
            style={
              dirFilter === d
                ? { borderColor: 'var(--accent)', color: 'var(--text-primary)', fontWeight: 600 }
                : undefined
            }
            onClick={() => setDirFilter(d)}
          >
            {d === 'ALL' ? 'All' : d === 'BUY' ? '▲ Buys' : '▼ Sells'}
          </button>
        ))}
      </div>
      <div className="tape-wrap">
        <table className="tape">
          <thead>
            <tr>
              <th>Direction</th>
              <th>Time</th>
              <th>Price</th>
              <th>Volume</th>
              <th>Aggressor order</th>
              <th>Resting order</th>
              <th>Trade #</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id}>
                <td className="dir" style={{ color: t.direction === 'BUY' ? 'var(--bid)' : 'var(--ask)' }}>
                  {t.direction === 'BUY' ? '▲ BUY' : '▼ SELL'}
                </td>
                <td>{t.t.toLocaleString()}</td>
                <td>{t.price.toFixed(2)}</td>
                <td>{t.volume}</td>
                <td>{t.aggressingOrderId}</td>
                <td>{t.restingOrderId}</td>
                <td>{t.id}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="empty-note">No trades in this run.</p>}
      </div>
    </section>
  )
}
