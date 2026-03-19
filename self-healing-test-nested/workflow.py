from typing import List, Dict, Any
from ingestion import build_hourly_batches
from transforms import normalize_batch
from metrics import compute_kpis


def run_workflow_for_org(org_id: str, events: List[Dict[str, Any]]) -> Dict[str, Any]:
    batches = build_hourly_batches(events)
    all_normalized_events = []

    for window_key, batch in batches.items():
        print(f"[{org_id}] Processing window {window_key} with {len(batch)} events")
        normalized = normalize_batch(batch)
        all_normalized_events.extend(normalized)

    kpis = compute_kpis(all_normalized_events)

    return {
        "orgId": org_id,
        "eventCount": len(all_normalized_events),
        "kpis": kpis,
    }