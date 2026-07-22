import { useEffect, useMemo, useState } from 'react'
import { Scenario, fetchScenarios, useRun } from '../api/client'
import PriceSpreadChart from '../components/PriceSpreadChart'
import TradeTape from '../components/TradeTape'
import DepthPanel from '../components/DepthPanel'

export default function DashboardPage() {
  const [scenarios, setScenarios] = useState<Scenario[]>([])
  const [selectedId, setSelectedId] = useState<string>('')
  const [paramValues, setParamValues] = useState<Record<string, string>>({})
  const { run, data, launchError, launch } = useRun()

  useEffect(() => {
    fetchScenarios().then((list) => {
      setScenarios(list)
      if (list.length > 0) setSelectedId(list[0].id)
    })
  }, [])

  const scenario = useMemo(
    () => scenarios.find((s) => s.id === selectedId),
    [scenarios, selectedId],
  )

  useEffect(() => {
    setParamValues({})
  }, [selectedId])

  const editedParams = useMemo(() => {
    const out: Record<string, string> = {}
    for (const p of scenario?.params ?? []) {
      const v = paramValues[p.key]
      if (v !== undefined && v !== '' && v !== p.default) out[p.key] = v
    }
    return out
  }, [scenario, paramValues])

  return (
    <>
      <section className="panel">
        <h2>Run a simulation</h2>
        <p className="subtitle">
          Pick a scenario, tweak its parameters, and run the C++ simulator. Results stream into the
          charts below when the run finishes.
        </p>
        <div className="controls-row">
          <label className="field">
            <span>Scenario</span>
            <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
              {scenarios.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          </label>
          <button
            className="primary"
            disabled={!scenario || run?.status === 'running'}
            onClick={() => scenario && launch(scenario.id, editedParams)}
          >
            {run?.status === 'running' ? 'Running…' : 'Run simulation'}
          </button>
          {scenario?.description && (
            <span style={{ color: 'var(--text-muted)', fontSize: 12, alignSelf: 'center' }}>
              {scenario.description}
            </span>
          )}
        </div>

        {scenario && scenario.params.length > 0 && (
          <div className="param-grid">
            {scenario.params.map((p) => (
              <label className="field" key={p.key}>
                <span>{p.key}</span>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder={p.default}
                  value={paramValues[p.key] ?? ''}
                  onChange={(e) => setParamValues((v) => ({ ...v, [p.key]: e.target.value }))}
                />
              </label>
            ))}
          </div>
        )}

        {scenario?.warning && <p className="warning-note">{scenario.warning}</p>}

        {launchError && <div className="status-banner failed">Failed to launch: {launchError}</div>}
        {run?.status === 'running' && (
          <div className="status-banner running">
            <span className="spinner" /> Simulation running… (run {run.run_id})
          </div>
        )}
        {run?.status === 'failed' && (
          <div className="status-banner failed">
            <div>
              Run failed{run.exit_code != null ? ` (exit code ${run.exit_code})` : ''}.
              {run.error && <pre>{run.error}</pre>}
            </div>
          </div>
        )}
        {run?.status === 'done' && data && (
          <div className="status-banner done">
            Run {run.run_id} finished — {data.l1.length.toLocaleString()} quote samples,{' '}
            {data.trades.length.toLocaleString()} trades, {data.depth.length.toLocaleString()} book
            snapshots.
          </div>
        )}
      </section>

      {data ? (
        <div className="charts-grid">
          <PriceSpreadChart l1={data.l1} trades={data.trades} />
          <DepthPanel snapshots={data.depth} />
          <TradeTape trades={data.trades} />
        </div>
      ) : (
        run == null &&
        !launchError && (
          <p className="empty-note">
            No results yet — run a simulation above. Try <strong>MarketDynamics</strong> first: a
            market maker quoting around a random-walking mid-price plus a zero-intelligence noise
            trader.
          </p>
        )
      )}
    </>
  )
}
