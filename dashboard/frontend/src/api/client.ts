import { useCallback, useEffect, useRef, useState } from 'react'

export interface ScenarioParam {
  key: string
  agent: string
  attribute: string
  default: string
}
export interface ScenarioAgent {
  name: string
  kind: string
}
export interface Scenario {
  id: string
  title: string
  description: string
  path: string
  agents: ScenarioAgent[]
  params: ScenarioParam[]
  warning?: string | null
}
export interface RunStatus {
  run_id: string
  config_id: string
  status: 'running' | 'done' | 'failed'
  params: Record<string, string>
  exit_code?: number | null
  error?: string | null
}
export interface L1Point {
  t: number
  bid?: number | null
  ask?: number | null
  mid?: number | null
  spread?: number | null
}
export interface TradeRow {
  id: number
  t: number
  direction: 'BUY' | 'SELL'
  aggressingOrderId: number
  restingOrderId: number
  volume: number
  price: number
}
export interface DepthSnapshot {
  t: number
  bids: [number, number][]
  asks: [number, number][]
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  return res.json()
}

export const fetchScenarios = () => getJson<Scenario[]>('/api/configs')
export const fetchL1 = (runId: string) => getJson<L1Point[]>(`/api/runs/${runId}/l1?maxPoints=2500`)
export const fetchTrades = (runId: string) => getJson<TradeRow[]>(`/api/runs/${runId}/trades`)
export const fetchDepth = (runId: string) => getJson<DepthSnapshot[]>(`/api/runs/${runId}/depth`)

export async function startRun(configId: string, params: Record<string, string>): Promise<RunStatus> {
  const res = await fetch('/api/runs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ config_id: configId, params }),
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.detail ?? `HTTP ${res.status}`)
  }
  return res.json()
}

export interface RunData {
  l1: L1Point[]
  trades: TradeRow[]
  depth: DepthSnapshot[]
}

/** Launches runs, polls status at 1s while running, then fetches all datasets. */
export function useRun() {
  const [run, setRun] = useState<RunStatus | null>(null)
  const [data, setData] = useState<RunData | null>(null)
  const [launchError, setLaunchError] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>()

  const launch = useCallback(async (configId: string, params: Record<string, string>) => {
    clearTimeout(timer.current)
    setData(null)
    setLaunchError(null)
    setRun(null)
    try {
      setRun(await startRun(configId, params))
    } catch (e) {
      setLaunchError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  useEffect(() => {
    if (!run || run.status !== 'running') return
    timer.current = setTimeout(async () => {
      try {
        setRun(await getJson<RunStatus>(`/api/runs/${run.run_id}`))
      } catch {
        /* poll again on next effect run */
      }
    }, 1000)
    return () => clearTimeout(timer.current)
  }, [run])

  useEffect(() => {
    if (!run || run.status !== 'done') return
    let cancelled = false
    Promise.all([fetchL1(run.run_id), fetchTrades(run.run_id), fetchDepth(run.run_id)]).then(
      ([l1, trades, depth]) => {
        if (!cancelled) setData({ l1, trades, depth })
      },
    )
    return () => {
      cancelled = true
    }
  }, [run])

  return { run, data, launchError, launch }
}
