"""Run management: generate per-run XML configs, launch the simulator, track status."""
import json
import os
import shutil
import subprocess
import threading
import time
import uuid
import xml.etree.ElementTree as ET
from pathlib import Path

from .configs import KNOWN_AGENTS, REPO_ROOT, get_scenario
from .models import RunRequest, RunStatus

RUNS_DIR = Path(__file__).resolve().parents[1] / "runs"
MAXE_BIN = Path(os.environ.get(
    "MAXE_BIN",
    REPO_ROOT / "TheSimulator" / "build" / "TheSimulator" / "TheSimulator",
))

TRADE_LOGGER_NAME = "__DASH_TRADES"
L1_TARGET_POINTS = 5000
DEPTH_TARGET_SNAPSHOTS = 300

_processes: dict[str, subprocess.Popen] = {}
_lock = threading.Lock()


class RunError(Exception):
    pass


def _build_config(scenario_path: Path, params: dict[str, str], depth: int, run_dir: Path) -> None:
    tree = ET.parse(scenario_path)
    root = tree.getroot()

    for key, value in params.items():
        agent_name, _, attribute = key.partition(".")
        if not attribute:
            raise RunError(f"Bad parameter key: {key!r} (expected '<agent>.<attribute>')")
        if agent_name == "Simulation":
            if attribute not in ("start", "duration"):
                raise RunError(f"Simulation only accepts start/duration, got {attribute!r}")
            root.set(attribute, value)
            continue
        matched = False
        for el in root:
            if el.attrib.get("name", el.tag) == agent_name and attribute in el.attrib:
                el.set(attribute, value)
                matched = True
        if not matched:
            raise RunError(f"Parameter {key!r} does not match any agent attribute")

    exchange = next((el.attrib["name"] for el in root if el.tag == "ExchangeAgent"), None)
    if exchange is None:
        raise RunError("Scenario has no ExchangeAgent; nothing to record")

    duration = int(float(root.attrib.get("duration", "1000001")))
    l1_period = max(1, duration // L1_TARGET_POINTS)
    depth_period = max(1, duration // DEPTH_TARGET_SNAPSHOTS)

    ET.SubElement(root, "TradeLogAgent", {"name": TRADE_LOGGER_NAME, "exchange": exchange})
    ET.SubElement(root, "L1LogAgent", {
        "name": "__DASH_L1", "exchange": exchange,
        "outputFile": "l1.csv", "aggregationPeriod": str(l1_period),
    })
    ET.SubElement(root, "DepthLogAgent", {
        "name": "__DASH_DEPTH", "exchange": exchange,
        "outputFile": "depth.csv", "depth": str(depth),
        "aggregationPeriod": str(depth_period),
    })

    # Python agents resolve their .py files relative to the process CWD (the run dir).
    for el in root:
        if el.tag not in KNOWN_AGENTS:
            source = Path(el.attrib["file"]) if "file" in el.attrib else scenario_path.parent / f"{el.tag}.py"
            if not source.is_absolute():
                source = scenario_path.parent / source
            if source.exists():
                shutil.copy(source, run_dir / source.name)
                if "file" in el.attrib:
                    el.set("file", source.name)
            else:
                raise RunError(f"Python agent file not found: {source}")

    tree.write(run_dir / "config.xml")


def _watchdog(run_id: str, proc: subprocess.Popen, timeout: float) -> None:
    try:
        proc.wait(timeout=timeout)
    except subprocess.TimeoutExpired:
        proc.kill()
        _update_meta(run_id, error=f"Run exceeded {int(timeout)}s timeout and was killed "
                                   "(the simulation may have entered a zero-delay message loop)")


def _meta_path(run_id: str) -> Path:
    return RUNS_DIR / run_id / "meta.json"


def _update_meta(run_id: str, **fields) -> None:
    with _lock:
        meta = json.loads(_meta_path(run_id).read_text())
        meta.update(fields)
        _meta_path(run_id).write_text(json.dumps(meta))


def start_run(request: RunRequest) -> RunStatus:
    scenario = get_scenario(request.config_id)
    if scenario is None:
        raise RunError(f"Unknown config: {request.config_id!r}")
    if not MAXE_BIN.exists():
        raise RunError(f"Simulator binary not found at {MAXE_BIN}; build it or set MAXE_BIN")

    run_id = uuid.uuid4().hex[:12]
    run_dir = RUNS_DIR / run_id
    run_dir.mkdir(parents=True)

    try:
        _build_config(Path(scenario.path), request.params, request.depth, run_dir)
    except Exception:
        shutil.rmtree(run_dir, ignore_errors=True)
        raise

    with open(run_dir / "stdout.log", "wb") as out, open(run_dir / "stderr.log", "wb") as err:
        proc = subprocess.Popen(
            [str(MAXE_BIN), "-f", "config.xml", "-s"],
            cwd=run_dir, stdout=out, stderr=err,
        )

    meta = {
        "run_id": run_id, "config_id": request.config_id, "params": request.params,
        "status": "running", "started_at": time.time(),
    }
    _meta_path(run_id).write_text(json.dumps(meta))
    _processes[run_id] = proc
    threading.Thread(target=_watchdog, args=(run_id, proc, request.timeout_seconds), daemon=True).start()
    return get_run(run_id)


def get_run(run_id: str) -> RunStatus | None:
    meta_path = _meta_path(run_id)
    if not meta_path.exists():
        return None
    meta = json.loads(meta_path.read_text())

    proc = _processes.get(run_id)
    if meta["status"] == "running":
        if proc is None:
            # backend restarted mid-run; the child is orphaned, report failure
            meta.update(status="failed", error="Backend restarted while the run was in progress")
            meta_path.write_text(json.dumps(meta))
        elif proc.poll() is not None:
            meta = json.loads(meta_path.read_text())  # watchdog may have written an error
            stderr_tail = _tail(RUNS_DIR / run_id / "stderr.log")
            # The simulator exits 0 on configuration errors, printing the message to
            # stdout — so also require the L1 artifact to consider the run successful.
            produced_output = (RUNS_DIR / run_id / "l1.csv").exists() and \
                (RUNS_DIR / run_id / "l1.csv").stat().st_size > 0
            failed = proc.returncode != 0 or bool(meta.get("error")) or not produced_output
            meta.update(
                status="failed" if failed else "done",
                exit_code=proc.returncode,
                finished_at=time.time(),
                error=meta.get("error")
                or (None if not failed else stderr_tail or _tail(RUNS_DIR / run_id / "stdout.log", 500)),
            )
            meta_path.write_text(json.dumps(meta))
            _processes.pop(run_id, None)

    return RunStatus(**meta)


def list_runs() -> list[RunStatus]:
    if not RUNS_DIR.is_dir():
        return []
    runs = [get_run(p.name) for p in RUNS_DIR.iterdir() if (p / "meta.json").exists()]
    return sorted((r for r in runs if r), key=lambda r: r.started_at or 0, reverse=True)


def run_dir(run_id: str) -> Path:
    return RUNS_DIR / run_id


def _tail(path: Path, max_chars: int = 2000) -> str:
    if not path.exists():
        return ""
    text = path.read_text(errors="replace")
    return text[-max_chars:]
