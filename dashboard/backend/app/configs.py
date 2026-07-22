"""Scenario discovery: scan XML simulation configs and derive editable parameter schemas."""
import xml.etree.ElementTree as ET
from pathlib import Path

from .models import Scenario, ScenarioAgent, ScenarioParam

REPO_ROOT = Path(__file__).resolve().parents[3]
DOC_DIR = REPO_ROOT / "doc"
SCENARIOS_DIR = Path(__file__).resolve().parents[1] / "scenarios"

# Element names handled natively by the C++ Simulation factory; anything else is a Python agent.
KNOWN_AGENTS = {
    "ExchangeAgent", "TradeLogAgent", "OrderLogAgent", "L1LogAgent", "DepthLogAgent",
    "BouchaudAgent", "ImpactAgent", "SetupAgent", "AdaptiveOfferingAgent",
    "RandomWalkMarketMakerAgent", "DoobAgent", "Generator",
}

DESCRIPTIONS = {
    "MarketDynamics": "Market maker + Bouchaud zero-intelligence order flow (recommended demo)",
    "SimulationExample": "MAXE docs example: market maker + Doob band trader",
    "SellerBuyerExample": "Deterministic Python agents: a seller posts limit orders, a buyer lifts them",
    "PrintingAgentExample": "Minimal Python agent that prints every message it receives",
}

WARNINGS = {
    "SimulationExample": (
        "The DoobAgent in this example can self-trade in an infinite loop when one side "
        "of the book empties (it treats bestAsk=0.00 as a low price). Runs may hit the "
        "timeout and be killed; prefer MarketDynamics."
    ),
}


def _is_number(value: str) -> bool:
    try:
        float(value)
        return True
    except ValueError:
        return False


def _parse_scenario(path: Path) -> Scenario | None:
    try:
        root = ET.parse(path).getroot()
    except ET.ParseError:
        return None
    if root.tag != "Simulation":
        return None

    params: list[ScenarioParam] = []
    agents: list[ScenarioAgent] = []

    for attr in ("start", "duration"):
        if attr in root.attrib:
            params.append(ScenarioParam(
                key=f"Simulation.{attr}", agent="Simulation", attribute=attr,
                default=root.attrib[attr],
            ))

    for el in root:
        agent_name = el.attrib.get("name", el.tag)
        agents.append(ScenarioAgent(name=agent_name, kind=el.tag))
        for attr, value in el.attrib.items():
            if attr in ("name", "file", "exchange", "algorithm", "outputFile"):
                continue
            if _is_number(value):
                params.append(ScenarioParam(
                    key=f"{agent_name}.{attr}", agent=agent_name, attribute=attr,
                    default=value,
                ))

    sid = path.stem
    return Scenario(
        id=sid,
        title=sid,
        description=DESCRIPTIONS.get(sid, ""),
        path=str(path),
        agents=agents,
        params=params,
        warning=WARNINGS.get(sid),
    )


def list_scenarios() -> list[Scenario]:
    scenarios: dict[str, Scenario] = {}
    for directory in (SCENARIOS_DIR, DOC_DIR):
        if not directory.is_dir():
            continue
        for path in sorted(directory.glob("*.xml")):
            scenario = _parse_scenario(path)
            if scenario is not None and scenario.id not in scenarios:
                scenarios[scenario.id] = scenario
    # curated scenarios first
    return sorted(scenarios.values(), key=lambda s: (not s.path.startswith(str(SCENARIOS_DIR)), s.id))


def get_scenario(config_id: str) -> Scenario | None:
    for scenario in list_scenarios():
        if scenario.id == config_id:
            return scenario
    return None
