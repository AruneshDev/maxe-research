"""Parsers for the simulator's output artifacts: l1.csv, depth.csv and the trade stdout log."""
import csv
import re
from pathlib import Path

from .models import DepthSnapshot, L1Point, TradeRow
from .runner import TRADE_LOGGER_NAME

TRADE_RE = re.compile(
    r"^(?P<logger>\S+): Trade (?P<id>\d+) occurred at time (?P<t>\d+), "
    r"matching order (?P<aggressing>\d+) vs\. (?P<resting>\d+) "
    r"\(written in the (?P<direction>BUY|SELL)\s*direction\) "
    r"with volume (?P<volume>\d+) and price (?P<price>-?[\d.]+)$"
)


def _downsample(items: list, max_items: int) -> list:
    if len(items) <= max_items:
        return items
    stride = len(items) / max_items
    picked = [items[int(i * stride)] for i in range(max_items)]
    if picked[-1] is not items[-1]:
        picked[-1] = items[-1]
    return picked


def parse_l1(run_dir: Path, max_points: int = 5000) -> list[L1Point]:
    path = run_dir / "l1.csv"
    if not path.exists():
        return []
    points: list[L1Point] = []
    with open(path, newline="") as f:
        for row in csv.reader(f):
            if len(row) != 3:
                continue
            t, bid_s, ask_s = row
            bid = float(bid_s) if float(bid_s) > 0 else None
            ask = float(ask_s) if float(ask_s) > 0 else None
            mid = round((bid + ask) / 2, 4) if bid is not None and ask is not None else None
            spread = round(ask - bid, 4) if bid is not None and ask is not None else None
            points.append(L1Point(t=int(t), bid=bid, ask=ask, mid=mid, spread=spread))
    return _downsample(points, max_points)


def parse_trades(run_dir: Path, max_rows: int = 10000) -> list[TradeRow]:
    path = run_dir / "stdout.log"
    if not path.exists():
        return []
    trades: list[TradeRow] = []
    with open(path, errors="replace") as f:
        for line in f:
            m = TRADE_RE.match(line.strip())
            if m is None or m["logger"].rstrip(":") != TRADE_LOGGER_NAME:
                continue
            trades.append(TradeRow(
                id=int(m["id"]), t=int(m["t"]), direction=m["direction"],
                aggressingOrderId=int(m["aggressing"]), restingOrderId=int(m["resting"]),
                volume=int(m["volume"]), price=float(m["price"]),
            ))
    return _downsample(trades, max_rows)


def parse_depth(run_dir: Path, max_snapshots: int = 300) -> list[DepthSnapshot]:
    path = run_dir / "depth.csv"
    if not path.exists():
        return []
    snapshots: dict[int, DepthSnapshot] = {}
    with open(path, newline="") as f:
        for row in csv.reader(f):
            if len(row) != 4:
                continue
            t_s, side, price_s, volume_s = row
            volume = int(volume_s)
            if volume <= 0:  # cancelled orders leave empty price levels in the book
                continue
            t = int(t_s)
            snap = snapshots.setdefault(t, DepthSnapshot(t=t, bids=[], asks=[]))
            level = (float(price_s), volume)
            (snap.bids if side == "BID" else snap.asks).append(level)
    ordered = [snapshots[t] for t in sorted(snapshots)]
    return _downsample(ordered, max_snapshots)
