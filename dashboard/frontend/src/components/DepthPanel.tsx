import { useEffect, useMemo, useRef, useState } from 'react'
import { DepthSnapshot } from '../api/client'

const fmtTime = (t: number) => (t >= 1_000_000 ? `${(t / 1_000_000).toFixed(1)}M` : t >= 1000 ? `${Math.round(t / 1000)}k` : `${t}`)

function useCssVar(name: string): string {
  const [value, setValue] = useState('#888888')
  useEffect(() => {
    setValue(getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888888')
  }, [name])
  return value
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}

export default function DepthPanel({ snapshots }: { snapshots: DepthSnapshot[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const [selected, setSelected] = useState(0)
  const [hovered, setHovered] = useState<number | null>(null)
  const bidColor = useCssVar('--bid')
  const askColor = useCssVar('--ask')

  useEffect(() => {
    setSelected(Math.max(0, snapshots.length - 1))
  }, [snapshots])

  // Price range clipped to the 2nd–98th percentile so a single far-away limit order
  // doesn't flatten the interesting band around the mid.
  const priceRange = useMemo(() => {
    const prices: number[] = []
    for (const s of snapshots) {
      for (const [p] of s.bids) prices.push(p)
      for (const [p] of s.asks) prices.push(p)
    }
    if (prices.length === 0) return null
    prices.sort((a, b) => a - b)
    const lo = prices[Math.floor(prices.length * 0.02)]
    const hi = prices[Math.min(prices.length - 1, Math.floor(prices.length * 0.98))]
    return lo < hi ? ([lo, hi] as const) : ([lo - 0.5, hi + 0.5] as const)
  }, [snapshots])

  const maxVolume = useMemo(() => {
    let max = 1
    for (const s of snapshots) {
      for (const [, v] of s.bids) max = Math.max(max, v)
      for (const [, v] of s.asks) max = Math.max(max, v)
    }
    return max
  }, [snapshots])

  useEffect(() => {
    const canvas = canvasRef.current
    const wrap = wrapRef.current
    if (!canvas || !wrap || !priceRange || snapshots.length === 0) return

    const cssWidth = wrap.clientWidth
    const cssHeight = 260
    const dpr = window.devicePixelRatio || 1
    canvas.width = cssWidth * dpr
    canvas.height = cssHeight * dpr
    canvas.style.width = `${cssWidth}px`
    canvas.style.height = `${cssHeight}px`
    const ctx = canvas.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const [lo, hi] = priceRange
    const yOf = (price: number) => cssHeight - ((price - lo) / (hi - lo)) * cssHeight
    const colWidth = cssWidth / snapshots.length
    const cellHeight = Math.max(2, cssHeight / ((hi - lo) * 100 + 1)) // ~1 cell per cent

    ctx.clearRect(0, 0, cssWidth, cssHeight)
    const bid = hexToRgb(bidColor)
    const ask = hexToRgb(askColor)

    snapshots.forEach((snap, i) => {
      const x = i * colWidth
      const draw = (levels: [number, number][], rgb: [number, number, number]) => {
        for (const [price, volume] of levels) {
          if (price < lo || price > hi) continue
          const alpha = 0.25 + 0.75 * Math.sqrt(volume / maxVolume)
          ctx.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha.toFixed(3)})`
          ctx.fillRect(x, yOf(price) - cellHeight / 2, Math.ceil(colWidth), cellHeight)
        }
      }
      draw(snap.bids, bid)
      draw(snap.asks, ask)
    })

    // marker for the selected snapshot
    const markerX = (selected + 0.5) * colWidth
    ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--text-muted')
    ctx.setLineDash([4, 3])
    ctx.beginPath()
    ctx.moveTo(markerX, 0)
    ctx.lineTo(markerX, cssHeight)
    ctx.stroke()
    ctx.setLineDash([])
  }, [snapshots, priceRange, maxVolume, selected, bidColor, askColor])

  if (snapshots.length === 0) {
    return (
      <section className="panel">
        <h2>Order-book depth</h2>
        <p className="empty-note">No depth snapshots recorded in this run.</p>
      </section>
    )
  }

  const active = snapshots[hovered ?? selected]
  const [lo, hi] = priceRange ?? [0, 1]

  return (
    <section className="panel">
      <h2>Order-book depth</h2>
      <p className="subtitle">
        Liquidity heatmap over time (left, darker = more resting volume; price range clipped to the
        2nd–98th percentile) and the book ladder at one instant (right). Hover the heatmap or drag
        the scrubber to pick the instant.
      </p>
      <div className="legend">
        <span className="item"><span className="swatch" style={{ background: bidColor }} /> bid liquidity</span>
        <span className="item"><span className="swatch" style={{ background: askColor }} /> ask liquidity</span>
        <span className="item" style={{ color: 'var(--text-muted)' }}>
          price {lo.toFixed(2)}–{hi.toFixed(2)}
        </span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 300px', gap: 18 }}>
        <div ref={wrapRef}>
          <canvas
            ref={canvasRef}
            style={{ display: 'block', borderRadius: 6, cursor: 'crosshair' }}
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect()
              const i = Math.floor(((e.clientX - rect.left) / rect.width) * snapshots.length)
              setHovered(Math.min(snapshots.length - 1, Math.max(0, i)))
            }}
            onMouseLeave={() => setHovered(null)}
            onClick={() => hovered != null && setSelected(hovered)}
          />
          <div className="scrubber-row">
            <span>t = {fmtTime(active.t)}</span>
            <input
              type="range"
              min={0}
              max={snapshots.length - 1}
              value={hovered ?? selected}
              onChange={(e) => setSelected(Number(e.target.value))}
            />
            <span>
              {fmtTime(snapshots[0].t)} – {fmtTime(snapshots[snapshots.length - 1].t)}
            </span>
          </div>
        </div>
        <Ladder snapshot={active} />
      </div>
    </section>
  )
}

function Ladder({ snapshot }: { snapshot: DepthSnapshot }) {
  const levels = 8
  const asks = snapshot.asks.slice(0, levels).reverse() // worst ask on top, best nearest the middle
  const bids = snapshot.bids.slice(0, levels)
  const maxVolume = Math.max(1, ...asks.map(([, v]) => v), ...bids.map(([, v]) => v))

  return (
    <div>
      <div className="ladder">
        <span className="head" style={{ textAlign: 'right' }}>bid vol</span>
        <span className="head price">price</span>
        <span className="head">ask vol</span>
        {asks.map(([price, volume]) => (
          <FragmentRow key={`a${price}`} side="ask" price={price} volume={volume} maxVolume={maxVolume} />
        ))}
        {bids.map(([price, volume]) => (
          <FragmentRow key={`b${price}`} side="bid" price={price} volume={volume} maxVolume={maxVolume} />
        ))}
      </div>
      {asks.length === 0 && bids.length === 0 && <p className="empty-note">Book empty at this instant.</p>}
    </div>
  )
}

function FragmentRow({
  side, price, volume, maxVolume,
}: {
  side: 'bid' | 'ask'
  price: number
  volume: number
  maxVolume: number
}) {
  const width = `${Math.max(3, (volume / maxVolume) * 100)}%`
  return (
    <>
      <div className="bar-cell bid">
        {side === 'bid' && (
          <>
            <div className="bar bid" style={{ width }} />
            <span className="vol">{volume}</span>
          </>
        )}
      </div>
      <span className="price">{price.toFixed(2)}</span>
      <div className="bar-cell ask">
        {side === 'ask' && (
          <>
            <div className="bar ask" style={{ width }} />
            <span className="vol" style={{ left: 'auto', right: 4 }}>{volume}</span>
          </>
        )}
      </div>
    </>
  )
}
