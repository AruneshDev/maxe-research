import { ReactNode, useState } from 'react'

type NodeId =
  | 'config'
  | 'engine'
  | 'traders'
  | 'python'
  | 'exchange'
  | 'book'
  | 'loggers'

interface NodeInfo {
  title: string
  body: ReactNode
}

const NODE_INFO: Record<NodeId, NodeInfo> = {
  config: {
    title: 'XML configuration',
    body: (
      <>
        <p>
          A simulation is one XML file: <code>&lt;Simulation start=".." duration=".."&gt;</code>{' '}
          with one child element per agent. The element name picks the C++ agent class;{' '}
          <code>&lt;Generator count="N"&gt;</code> clones a group of agents N times, and{' '}
          <code>name=value</code> CLI parameters substitute into <code>${'{...}'}</code>{' '}
          placeholders in attribute values.
        </p>
        <p>
          Any element name the engine doesn't recognize is loaded as a <strong>Python agent</strong>{' '}
          from <code>&lt;Name&gt;.py</code> — that's how you add your own strategies without
          recompiling.
        </p>
      </>
    ),
  },
  engine: {
    title: 'Simulation engine (discrete-event core)',
    body: (
      <>
        <p>
          The engine owns a <strong>priority queue of messages</strong> ordered by arrival time and
          a <strong>virtual integer clock</strong>. There are no fixed time steps: the engine pops
          the earliest message, jumps the clock to its arrival time, and delivers it. Agents react
          by dispatching more messages with a delay — that's the only way time moves.
        </p>
        <p>
          Targets can be a single agent name, a <code>prefix*</code> pattern, or <code>*</code>{' '}
          (broadcast). The run starts with <code>EVENT_SIMULATION_START</code> to everyone and ends
          at <code>start + duration</code> with <code>EVENT_SIMULATION_STOP</code>.
        </p>
        <p>
          Because delays of 0 are allowed, two agents can ping-pong messages without the clock ever
          advancing — the <em>SimulationExample</em> scenario can livelock exactly this way.
        </p>
      </>
    ),
  },
  traders: {
    title: 'Built-in trading agents',
    body: (
      <table>
        <tbody>
          <tr><th>RandomWalkMarketMaker</th><td>quotes bid/ask around a mid-price that follows a bounded random walk; cancels &amp; re-quotes every timeStep</td></tr>
          <tr><th>BouchaudAgent</th><td>zero-intelligence order flow: Poisson arrivals, power-law limit-price placement, random cancellations, a fraction of market orders</td></tr>
          <tr><th>ImpactAgent</th><td>fires a large market order at a chosen time to study price impact</td></tr>
          <tr><th>DoobAgent</th><td>buys below band a, sells above band b, counting upcrossings</td></tr>
          <tr><th>AdaptiveOfferingAgent</th><td>liquidity provider that adapts its offering to recent flow</td></tr>
          <tr><th>SetupAgent</th><td>seeds the book once with an initial bid and ask</td></tr>
        </tbody>
      </table>
    ),
  },
  python: {
    title: 'Python agents (pybind11)',
    body: (
      <>
        <p>
          The binary embeds a Python interpreter. A Python agent is a class with{' '}
          <code>configure(params)</code> and <code>receiveMessage(simulation, type, payload)</code>;
          it can dispatch any message the C++ agents can (place orders, subscribe to events, set
          wake-ups) via the <code>thesimulator</code> module.
        </p>
        <p>
          Caveat found while building this dashboard: the bridge currently passes an{' '}
          <em>empty payload dict</em> to Python, so Python agents can react to message{' '}
          <em>types</em> but cannot read message <em>contents</em> — which is why the depth
          recorder for this dashboard was written in C++.
        </p>
      </>
    ),
  },
  exchange: {
    title: 'ExchangeAgent (the venue)',
    body: (
      <>
        <p>
          The exchange is itself just an agent: it owns the order book, matches incoming orders, and
          answers queries. Requests get a <code>RESPONSE_*</code> reply; events fan out to
          subscribers.
        </p>
        <table>
          <tbody>
            <tr><th>PLACE_ORDER_LIMIT / _MARKET</th><td>submit an order, matched immediately</td></tr>
            <tr><th>CANCEL_ORDERS</th><td>cancel resting volume</td></tr>
            <tr><th>RETRIEVE_L1</th><td>best bid/ask price, volume, totals</td></tr>
            <tr><th>RETRIEVE_BOOK_BID / _ASK</th><td>top-N price levels with volumes</td></tr>
            <tr><th>SUBSCRIBE_EVENT_*</th><td>push EVENT_ORDER_LIMIT / _MARKET / EVENT_TRADE to me</td></tr>
          </tbody>
        </table>
      </>
    ),
  },
  book: {
    title: 'Limit order book & matching',
    body: (
      <>
        <p>
          The book is two queues of price levels (bid side and ask side); each level holds resting
          limit orders. When an incoming order crosses the spread, the matching algorithm decides
          which resting orders trade:
        </p>
        <table>
          <tbody>
            <tr><th>PriceTime</th><td>best price first, then first-come-first-served (most real equity venues)</td></tr>
            <tr><th>PureProRata</th><td>volume split proportionally to resting size</td></tr>
            <tr><th>PriorityProRata</th><td>the first order at a level gets priority, the rest pro-rata</td></tr>
            <tr><th>TimeProRata</th><td>pro-rata weighted by arrival time</td></tr>
          </tbody>
        </table>
        <p>Every match produces a <code>Trade</code> and an <code>EVENT_TRADE</code> notification.</p>
      </>
    ),
  },
  loggers: {
    title: 'Logging agents → this dashboard',
    body: (
      <>
        <p>Observers are agents too — they subscribe to events and query the exchange:</p>
        <table>
          <tbody>
            <tr><th>L1LogAgent</th><td>samples best bid/ask to CSV → <strong>Price &amp; spread chart</strong></td></tr>
            <tr><th>TradeLogAgent</th><td>prints each trade to stdout → <strong>Trade tape</strong></td></tr>
            <tr><th>DepthLogAgent</th><td>added for this dashboard: periodic top-10 book snapshots to CSV → <strong>Depth heatmap &amp; ladder</strong></td></tr>
          </tbody>
        </table>
        <p>
          The dashboard backend injects these three loggers into whichever scenario you run, then
          parses their output into the charts.
        </p>
      </>
    ),
  },
}

// Message-lifecycle animation: dot positions in SVG coordinates + captions.
const LIFECYCLE: { x: number; y: number; caption: string }[] = [
  { x: 150, y: 205, caption: 'A trading agent decides to act and dispatches PLACE_ORDER_LIMIT with a delivery delay.' },
  { x: 420, y: 205, caption: 'The message sits in the priority queue; the engine pops it and jumps the virtual clock to its arrival time.' },
  { x: 680, y: 205, caption: 'The ExchangeAgent receives the order and hands it to the book.' },
  { x: 680, y: 330, caption: 'The matching algorithm crosses it against resting orders — a Trade is born.' },
  { x: 680, y: 445, caption: 'EVENT_TRADE fans out to subscribers; loggers record it. The response returns to the trader, which may react — and the loop continues.' },
]

export default function ArchitecturePage() {
  const [selectedNode, setSelectedNode] = useState<NodeId>('engine')
  const [step, setStep] = useState<number | null>(null)

  const info = NODE_INFO[selectedNode]
  const dot = step != null ? LIFECYCLE[step] : null

  const advance = () => setStep((s) => (s == null || s >= LIFECYCLE.length - 1 ? 0 : s + 1))

  return (
    <>
      <section className="panel">
        <h2>How the simulator works</h2>
        <p className="subtitle">
          MAXE is a message-driven, discrete-event market simulator. Click any block for details, or
          step through the life of one order.
        </p>
        <div className="arch-layout">
          <div className="arch-svg-wrap">
            <svg viewBox="0 0 860 520" width="100%" style={{ minWidth: 640 }}>
              <defs>
                <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--text-muted)" />
                </marker>
              </defs>

              {/* edges */}
              <g stroke="var(--text-muted)" strokeWidth={1.4} fill="none" markerEnd="url(#arrow)">
                <path d="M 150 96 V 156" />
                <path d="M 232 205 H 300" />
                <path d="M 540 205 H 600" />
                <path d="M 680 250 V 292" />
                <path d="M 680 368 V 407" />
                <path d="M 592 445 C 480 445 420 320 420 262" />
                <path d="M 300 240 C 260 300 260 380 260 420" opacity={0.5} />
              </g>
              <text x="365" y="192" fill="var(--text-muted)" fontSize="11">messages</text>
              <text x="546" y="192" fill="var(--text-muted)" fontSize="11">deliver</text>
              <text x="688" y="276" fill="var(--text-muted)" fontSize="11">match</text>
              <text x="688" y="392" fill="var(--text-muted)" fontSize="11">EVENT_TRADE</text>
              <text x="410" y="352" fill="var(--text-muted)" fontSize="11" transform="rotate(58 410 352)">events / responses</text>

              <ArchNode id="config" x={68} y={40} w={164} h={56} selected={selectedNode} onSelect={setSelectedNode}
                title="XML config" subtitle="Simulation.xml" color="var(--text-muted)" />
              <ArchNode id="traders" x={40} y={156} w={192} h={98} selected={selectedNode} onSelect={setSelectedNode}
                title="Trading agents" subtitle="market maker · Bouchaud · impact · Doob…" color="var(--bid)" />
              <ArchNode id="python" x={40} y={420} w={220} h={60} selected={selectedNode} onSelect={setSelectedNode}
                title="Python agents" subtitle="your strategies, via pybind11" color="var(--bid)" />
              <ArchNode id="engine" x={300} y={148} w={240} h={114} selected={selectedNode} onSelect={setSelectedNode}
                title="Simulation engine" subtitle="priority queue · virtual clock · discrete events" color="var(--mid)" />
              <ArchNode id="exchange" x={600} y={160} w={160} h={90} selected={selectedNode} onSelect={setSelectedNode}
                title="ExchangeAgent" subtitle="orders in, events out" color="var(--ask)" />
              <ArchNode id="book" x={600} y={292} w={160} h={76} selected={selectedNode} onSelect={setSelectedNode}
                title="Limit order book" subtitle="PriceTime · ProRata ×3" color="var(--ask)" />
              <ArchNode id="loggers" x={592} y={407} w={176} h={76} selected={selectedNode} onSelect={setSelectedNode}
                title="Logging agents" subtitle="L1 · trades · depth → dashboard" color="var(--mid)" />

              {dot && (
                <circle className="msg-dot" cx={dot.x} cy={dot.y} r={7} fill="var(--mid)" stroke="var(--surface-1)" strokeWidth={2} />
              )}
            </svg>
          </div>

          <aside className="side-panel panel" style={{ margin: 0 }}>
            <h3>{info.title}</h3>
            {info.body}
            <hr style={{ border: 'none', borderTop: `1px solid var(--grid)`, margin: '14px 0' }} />
            <button className="primary" onClick={advance}>
              {step == null ? '▶ Follow one order' : step >= LIFECYCLE.length - 1 ? '↻ Restart' : `Next step (${step + 1}/${LIFECYCLE.length})`}
            </button>
            {dot && <p style={{ marginTop: 10 }}>{dot.caption}</p>}
          </aside>
        </div>
      </section>
    </>
  )
}

function ArchNode({
  id, x, y, w, h, title, subtitle, color, selected, onSelect,
}: {
  id: NodeId
  x: number; y: number; w: number; h: number
  title: string; subtitle: string; color: string
  selected: NodeId
  onSelect: (id: NodeId) => void
}) {
  return (
    <g
      className={`arch-node${selected === id ? ' selected' : ''}`}
      onClick={() => onSelect(id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && onSelect(id)}
    >
      <rect x={x} y={y} width={w} height={h} rx={10} fill="var(--surface-1)" stroke={color} strokeWidth={1.6} />
      <text x={x + w / 2} y={y + h / 2 - 6} textAnchor="middle" fontSize="14" fontWeight={600} fill="var(--text-primary)">
        {title}
      </text>
      <foreignObject x={x + 8} y={y + h / 2} width={w - 16} height={h / 2 - 4}>
        <div style={{ fontSize: 10.5, color: 'var(--text-muted)', textAlign: 'center', lineHeight: 1.25 }}>{subtitle}</div>
      </foreignObject>
    </g>
  )
}
