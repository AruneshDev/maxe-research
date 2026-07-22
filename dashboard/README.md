# MAXE Dashboard

A web UI for the MAXE market simulator: run simulations from the browser and visualize the
results — price & spread, executed trades, and order-book depth over time — plus an interactive
"how it works" page explaining the simulator's architecture.

## Architecture

```
React (Vite, :5173)  ──/api proxy──▶  FastAPI (:8000)  ──subprocess──▶  TheSimulator binary
                                          │
                                          ├─ generates per-run XML config (injects logging agents)
                                          ├─ runs/<run_id>/  l1.csv · depth.csv · stdout.log
                                          └─ parses artifacts → JSON for the charts
```

Per run, the backend injects three observers into the chosen scenario XML:

| Agent | Output | Feeds |
|---|---|---|
| `L1LogAgent` | `l1.csv` (`time,bestBid,bestAsk`) | price & spread chart |
| `TradeLogAgent` | trade lines on stdout | trade tape + chart markers |
| `DepthLogAgent` | `depth.csv` (`time,side,price,volume`) | depth heatmap & ladder |

`DepthLogAgent` is a small C++ agent added for this dashboard
(`TheSimulator/TheSimulator/DepthLogAgent.{h,cpp}`) — it periodically queries
`RETRIEVE_BOOK_BID/ASK` and writes the top-N price levels. (A pure-Python recorder wasn't
possible: `PythonAgent.cpp` passes an empty payload dict to Python agents, so they can't read
message contents.)

## Prerequisites

- The simulator built at `TheSimulator/build/TheSimulator/TheSimulator`
  (see the root README; override the location with the `MAXE_BIN` env var)
- Python 3.11+, Node 18+

## Run it

```bash
# 1. backend
cd dashboard/backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt   # first time
.venv/bin/uvicorn app.main:app --port 8000

# 2. frontend (second terminal)
cd dashboard/frontend
npm install                                                          # first time
npm run dev

# 3. open http://localhost:5173
```

Pick a scenario (start with **MarketDynamics** — a random-walk market maker plus Bouchaud
zero-intelligence order flow), optionally tweak parameters, and hit *Run simulation*.

## Scenarios

Scenarios are discovered from `dashboard/backend/scenarios/*.xml` (curated) and `doc/*.xml`
(the upstream examples). Every numeric agent attribute plus `Simulation.start/duration` is
editable in the UI. Note: the upstream `SimulationExample` can livelock (its DoobAgent
self-trades in a zero-delay loop when one book side empties); the backend's watchdog kills
runs after 120 s.

## API

- `GET  /api/configs` — scenarios + editable parameter schema
- `POST /api/runs` — `{config_id, params}` → `{run_id}`
- `GET  /api/runs/{id}` — status (`running | done | failed`)
- `GET  /api/runs/{id}/l1|trades|depth` — parsed, downsampled datasets
