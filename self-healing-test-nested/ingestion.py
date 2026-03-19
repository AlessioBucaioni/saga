from typing import List, Dict, Any, DefaultDict
from collections import defaultdict


def _extract_hour_key(ts: str) -> str:
    parts = ts.split(":")
    if not parts:
        return "unknown"

    return parts[0]


def build_hourly_batches(events: List[Dict[str, Any]]) -> Dict[str, List[Dict[str, Any]]]:
    buckets: DefaultDict[str, List[Dict[str, Any]]] = defaultdict(list)

    for ev in events:
        ts = str(ev.get("timestamp", ""))
        hour_key = _extract_hour_key(ts)
        buckets[hour_key].append(ev)

    return dict(buckets)