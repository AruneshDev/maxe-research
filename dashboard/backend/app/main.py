from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from . import configs, parsers, runner
from .models import DepthSnapshot, L1Point, RunRequest, RunStatus, Scenario, TradeRow

app = FastAPI(title="MAXE Dashboard API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/configs", response_model=list[Scenario])
def get_configs():
    return configs.list_scenarios()


@app.post("/api/runs", response_model=RunStatus)
def create_run(request: RunRequest):
    try:
        return runner.start_run(request)
    except runner.RunError as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/api/runs", response_model=list[RunStatus])
def get_runs():
    return runner.list_runs()


def _get_run_or_404(run_id: str) -> RunStatus:
    run = runner.get_run(run_id)
    if run is None:
        raise HTTPException(status_code=404, detail=f"Unknown run: {run_id}")
    return run


@app.get("/api/runs/{run_id}", response_model=RunStatus)
def get_run(run_id: str):
    return _get_run_or_404(run_id)


@app.get("/api/runs/{run_id}/l1", response_model=list[L1Point])
def get_l1(run_id: str, maxPoints: int = 5000):
    _get_run_or_404(run_id)
    return parsers.parse_l1(runner.run_dir(run_id), maxPoints)


@app.get("/api/runs/{run_id}/trades", response_model=list[TradeRow])
def get_trades(run_id: str, maxRows: int = 10000):
    _get_run_or_404(run_id)
    return parsers.parse_trades(runner.run_dir(run_id), maxRows)


@app.get("/api/runs/{run_id}/depth", response_model=list[DepthSnapshot])
def get_depth(run_id: str, maxSnapshots: int = 300):
    _get_run_or_404(run_id)
    return parsers.parse_depth(runner.run_dir(run_id), maxSnapshots)
