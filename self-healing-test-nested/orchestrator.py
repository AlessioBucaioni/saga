from typing import List, Dict, Any
from collections import defaultdict
from workflow import run_workflow_for_org


def orchestrate_daily_run(raw_payloads: List[Dict[str, Any]]) -> Dict[str, Any]:
    events_by_org: Dict[str, List[Dict[str, Any]]] = defaultdict(list)

    for ev in raw_payloads:
        org_id = str(ev.get("orgId", "unknown"))
        events_by_org[org_id].append(ev)

    final_report: Dict[str, Any] = {}

    for org_id, events in events_by_org.items():
        print(f"--- Running workflow for {org_id} with {len(events)} events ---")
        org_report = run_workflow_for_org(org_id, events)
        final_report[org_id] = org_report

    return final_report