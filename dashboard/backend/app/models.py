from typing import Optional

from pydantic import BaseModel


class ScenarioParam(BaseModel):
    key: str  # "<agentName>.<attribute>" or "Simulation.start" / "Simulation.duration"
    agent: str
    attribute: str
    default: str


class ScenarioAgent(BaseModel):
    name: str
    kind: str  # XML element name, e.g. "BouchaudAgent"


class Scenario(BaseModel):
    id: str
    title: str
    description: str
    path: str
    agents: list[ScenarioAgent]
    params: list[ScenarioParam]
    warning: Optional[str] = None


class RunRequest(BaseModel):
    config_id: str
    params: dict[str, str] = {}
    depth: int = 10
    timeout_seconds: int = 120


class RunStatus(BaseModel):
    run_id: str
    config_id: str
    status: str  # "running" | "done" | "failed"
    params: dict[str, str] = {}
    exit_code: Optional[int] = None
    error: Optional[str] = None
    started_at: Optional[float] = None
    finished_at: Optional[float] = None


class L1Point(BaseModel):
    t: int
    bid: Optional[float] = None
    ask: Optional[float] = None
    mid: Optional[float] = None
    spread: Optional[float] = None


class TradeRow(BaseModel):
    id: int
    t: int
    direction: str  # "BUY" | "SELL"
    aggressingOrderId: int
    restingOrderId: int
    volume: int
    price: float


class DepthSnapshot(BaseModel):
    t: int
    bids: list[tuple[float, int]]  # best-first (price, volume)
    asks: list[tuple[float, int]]
